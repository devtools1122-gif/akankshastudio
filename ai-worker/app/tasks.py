from __future__ import annotations

import asyncio
import json
import os
import uuid

import asyncpg
import boto3
import numpy as np
from celery import Celery
from sklearn.cluster import DBSCAN

from app.raw_processor import process_image

REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/1")
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://atelier:atelier@localhost:5432/atelier")
worker = Celery("atelier_ai", broker=REDIS_URL, backend=REDIS_URL)
worker.conf.update(task_serializer="json", accept_content=["json"], result_serializer="json", task_track_started=True)


async def _connect():
    async def initialize(connection: asyncpg.Connection) -> None:
        await connection.set_type_codec(
            "vector",
            schema="public",
            encoder=lambda value: value if isinstance(value, str) else "[" + ",".join(map(str, value)) + "]",
            decoder=lambda value: value,
            format="text",
        )

    return await asyncpg.create_pool(DATABASE_URL, min_size=1, max_size=5, init=initialize)


def _vector_text(values: list[float] | np.ndarray) -> str:
    return "[" + ",".join(f"{float(value):.8f}" for value in values) + "]"


@worker.task(name="atelier.process_media")
def process_media_task(path: str, event_id: str) -> dict:
    return asyncio.run(_process_media(path, event_id))


async def _process_media(path: str, event_id: str) -> dict:
    pool = await _connect()
    try:
        async with pool.acquire() as connection:
            event = await connection.fetchrow('SELECT "googleDriveFolderId" FROM "WeddingEvent" WHERE id = $1', event_id)
            if event is None:
                raise ValueError("Event does not exist.")
            processed = await asyncio.to_thread(process_image, path, event_id, event["googleDriveFolderId"])
            asset_id = str(uuid.uuid4())
            async with connection.transaction():
                await connection.execute(
                    """
                    INSERT INTO "MediaAsset"
                      (id, "eventId", "originalFilename", "s3Url", "thumbnailUrl", "mediaType",
                       category, "rawConverted", "fileSizeBytes", "processingStatus", "driveUrl")
                    VALUES ($1, $2, $3, $4, $5, 'IMAGE', 'WEDDING', $6, $7, 'READY', $8)
                    """,
                    asset_id,
                    event_id,
                    processed["original_filename"],
                    processed["s3_url"],
                    processed["thumbnail_url"],
                    processed["raw_converted"],
                    processed["file_size_bytes"],
                    processed["drive_link"],
                )
                for face_index, face in enumerate(processed["faces"]):
                    await connection.execute(
                        """
                        INSERT INTO "FaceObservation"
                          (id, "mediaAssetId", "faceIndex", embedding, "confidenceScore", "boundingBoxJson")
                        VALUES ($1, $2, $3, $4::vector, $5, $6::jsonb)
                        """,
                        str(uuid.uuid4()),
                        asset_id,
                        face_index,
                        _vector_text(face["embedding"]),
                        face["confidence"],
                        json.dumps(face["bounding_box"]),
                    )
        if processed["faces"]:
            cluster_event_task.delay(event_id)
        return {"asset_id": asset_id, "faces_detected": len(processed["faces"]), "s3_url": processed["s3_url"]}
    finally:
        await pool.close()


@worker.task(name="atelier.process_s3_upload")
def process_s3_upload_task(asset_id: str, event_id: str, key: str, filename: str) -> dict:
    return asyncio.run(_process_s3_upload(asset_id, event_id, key, filename))


async def _process_s3_upload(asset_id: str, event_id: str, key: str, filename: str) -> dict:
    pool = await _connect()
    safe_name = f"{asset_id}_{os.path.basename(filename)}"
    local_path = os.path.join("/tmp", safe_name)
    s3_options = {"region_name": os.getenv("S3_REGION", "us-east-1")}
    if os.getenv("S3_ENDPOINT"):
        s3_options["endpoint_url"] = os.environ["S3_ENDPOINT"]
    if os.getenv("S3_ACCESS_KEY_ID") and os.getenv("S3_SECRET_ACCESS_KEY"):
        s3_options["aws_access_key_id"] = os.environ["S3_ACCESS_KEY_ID"]
        s3_options["aws_secret_access_key"] = os.environ["S3_SECRET_ACCESS_KEY"]
    client = boto3.client("s3", **s3_options)
    try:
        async with pool.acquire() as connection:
            asset = await connection.fetchrow(
                'SELECT "googleDriveFolderId" FROM "WeddingEvent" WHERE id = $1',
                event_id,
            )
            if asset is None:
                raise ValueError("Event does not exist.")
            await connection.execute('UPDATE "MediaAsset" SET "processingStatus" = $1 WHERE id = $2', "PROCESSING", asset_id)
        await asyncio.to_thread(client.download_file, os.environ["S3_BUCKET"], key, local_path)
        processed = await asyncio.to_thread(process_image, local_path, event_id, asset["googleDriveFolderId"])
        async with pool.acquire() as connection:
            async with connection.transaction():
                await connection.execute(
                    """
                    UPDATE "MediaAsset"
                    SET "s3Url" = $1, "thumbnailUrl" = $2, "rawConverted" = $3,
                        "fileSizeBytes" = $4, "driveUrl" = $5, "processingStatus" = 'READY'
                    WHERE id = $6 AND "eventId" = $7
                    """,
                    processed["s3_url"],
                    processed["thumbnail_url"],
                    processed["raw_converted"],
                    processed["file_size_bytes"],
                    processed["drive_link"],
                    asset_id,
                    event_id,
                )
                for face_index, face in enumerate(processed["faces"]):
                    await connection.execute(
                        """
                        INSERT INTO "FaceObservation"
                          (id, "mediaAssetId", "faceIndex", embedding, "confidenceScore", "boundingBoxJson")
                        VALUES ($1, $2, $3, $4::vector, $5, $6::jsonb)
                        ON CONFLICT ("mediaAssetId", "faceIndex")
                        DO UPDATE SET embedding = EXCLUDED.embedding,
                                      "confidenceScore" = EXCLUDED."confidenceScore",
                                      "boundingBoxJson" = EXCLUDED."boundingBoxJson"
                        """,
                        str(uuid.uuid4()),
                        asset_id,
                        face_index,
                        _vector_text(face["embedding"]),
                        face["confidence"],
                        json.dumps(face["bounding_box"]),
                    )
        if processed["faces"]:
            cluster_event_task.delay(event_id)
        return {"asset_id": asset_id, "faces_detected": len(processed["faces"]), "raw_converted": processed["raw_converted"]}
    except Exception:
        async with pool.acquire() as connection:
            await connection.execute('UPDATE "MediaAsset" SET "processingStatus" = $1 WHERE id = $2', "FAILED", asset_id)
        raise
    finally:
        if os.path.exists(local_path):
            os.unlink(local_path)
        await pool.close()


@worker.task(name="atelier.cluster_event")
def cluster_event_task(event_id: str) -> dict:
    return asyncio.run(_cluster_event(event_id))


async def _cluster_event(event_id: str) -> dict:
    pool = await _connect()
    try:
        async with pool.acquire() as connection:
            async with connection.transaction():
                await connection.execute("SELECT pg_advisory_xact_lock(hashtext($1))", event_id)
                records = await connection.fetch(
                    """
                    SELECT observation.id, observation."mediaAssetId", observation."faceIndex",
                           observation.embedding::text AS embedding, observation."confidenceScore",
                           observation."boundingBoxJson"::text AS bounding_box
                    FROM "FaceObservation" observation
                    JOIN "MediaAsset" asset ON asset.id = observation."mediaAssetId"
                    WHERE asset."eventId" = $1
                    ORDER BY observation.id
                    """,
                    event_id,
                )
                if not records:
                    return {"event_id": event_id, "clusters": 0}
                embeddings = np.asarray(
                    [[float(value) for value in row["embedding"].strip("[]").split(",")] for row in records],
                    dtype=np.float32,
                )
                labels = DBSCAN(eps=0.42, min_samples=1, metric="cosine", n_jobs=-1).fit_predict(embeddings)
                groups: dict[int, list[int]] = {}
                for index, label in enumerate(labels):
                    groups.setdefault(int(label), []).append(index)

                await connection.execute(
                    """
                    DELETE FROM "MediaFaceMapping" mapping
                    USING "MediaAsset" asset
                    WHERE mapping."mediaAssetId" = asset.id AND asset."eventId" = $1
                    """,
                    event_id,
                )
                await connection.execute('DELETE FROM "FaceCluster" WHERE "eventId" = $1', event_id)
                for cluster_number, indexes in enumerate(sorted(groups.values(), key=lambda values: min(values)), start=1):
                    cluster_id = str(uuid.uuid4())
                    centroid = embeddings[indexes].mean(axis=0)
                    norm = np.linalg.norm(centroid)
                    if norm == 0 or not np.isfinite(centroid).all():
                        continue
                    centroid /= norm
                    await connection.execute(
                        """
                        INSERT INTO "FaceCluster" (id, "eventId", label, embedding)
                        VALUES ($1, $2, $3, $4::vector)
                        """,
                        cluster_id,
                        event_id,
                        f"Person {cluster_number:02d}",
                        _vector_text(centroid),
                    )
                    for index in indexes:
                        record = records[index]
                        await connection.execute('UPDATE "FaceObservation" SET "clusterId" = $1 WHERE id = $2', cluster_id, record["id"])
                        await connection.execute(
                            """
                            INSERT INTO "MediaFaceMapping"
                              (id, "mediaAssetId", "faceClusterId", "confidenceScore", "boundingBoxJson")
                            VALUES ($1, $2, $3, $4, $5::jsonb)
                            ON CONFLICT ("mediaAssetId", "faceClusterId")
                            DO UPDATE SET "confidenceScore" = GREATEST("MediaFaceMapping"."confidenceScore", EXCLUDED."confidenceScore")
                            """,
                            str(uuid.uuid4()),
                            record["mediaAssetId"],
                            cluster_id,
                            record["confidenceScore"],
                            record["bounding_box"],
                        )
                return {"event_id": event_id, "clusters": len(groups)}
    finally:
        await pool.close()


@worker.task(name="atelier.process_watch_folder")
def process_watch_folder_task(event_id: str, folder: str) -> dict:
    from pathlib import Path

    root = Path(folder).resolve()
    if not root.is_dir():
        raise ValueError("Watch folder does not exist.")
    accepted = {".cr2", ".nef", ".arw", ".jpg", ".jpeg", ".png", ".webp"}
    queued = []
    for path in root.rglob("*"):
        if path.is_file() and path.suffix.lower() in accepted:
            queued.append(process_media_task.delay(str(path.resolve()), event_id).id)
    return {"event_id": event_id, "queued": len(queued), "task_ids": queued}


@worker.task(name="atelier.deliver_whatsapp")
def deliver_whatsapp_task(enrollment_id: str) -> dict:
    from app.whatsapp_worker import deliver_enrollment

    return asyncio.run(deliver_enrollment(enrollment_id))