from __future__ import annotations

import base64
import binascii
import hmac
import os
import re
import subprocess
from contextlib import asynccontextmanager
import tempfile
from pathlib import Path, PurePosixPath
from typing import Annotated, Any

import asyncpg
from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.responses import FileResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from app.face_engine import face_engine
from app.tasks import (
    cluster_event_task,
    deliver_whatsapp_task,
    process_media_task,
    process_s3_upload_task,
    process_watch_folder_task,
)

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://atelier:atelier@localhost:5432/atelier")
WORKER_API_KEY = os.getenv("AI_WORKER_API_KEY", "")
WATCH_ROOT = Path(os.getenv("MEDIA_WATCH_DIR", "/data/uploads")).resolve()
bearer = HTTPBearer(auto_error=False)
UUID_PATTERN = re.compile(r"^[0-9a-fA-F-]{36}$")


async def require_service_token(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> None:
    if not WORKER_API_KEY or credentials is None or not hmac.compare_digest(credentials.credentials, WORKER_API_KEY):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid service credentials.")


async def initialize_vector_codec(connection: asyncpg.Connection) -> None:
    await connection.set_type_codec(
        "vector",
        schema="public",
        encoder=lambda value: value if isinstance(value, str) else "[" + ",".join(map(str, value)) + "]",
        decoder=lambda value: value,
        format="text",
    )


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.db = await asyncpg.create_pool(DATABASE_URL, min_size=1, max_size=8, init=initialize_vector_codec)
    yield
    await app.state.db.close()


app = FastAPI(title="Akanksha Studio AI Worker", version="1.0.0", lifespan=lifespan)
ServiceAuth = Annotated[None, Depends(require_service_token)]


class SelfieRequest(BaseModel):
    eventId: str = Field(pattern=r"^[0-9a-fA-F-]{36}$")
    imageBase64: str = Field(min_length=100, max_length=8_000_000)


class FileProcessRequest(BaseModel):
    eventId: str = Field(pattern=r"^[0-9a-fA-F-]{36}$")
    path: str = Field(min_length=1, max_length=1000)


class EventRequest(BaseModel):
    eventId: str = Field(pattern=r"^[0-9a-fA-F-]{36}$")


class EnrollmentRequest(BaseModel):
    enrollmentId: str = Field(pattern=r"^[0-9a-fA-F-]{36}$")


class DownloadRequest(BaseModel):
    eventId: str = Field(pattern=r"^[0-9a-fA-F-]{36}$")
    clusterId: str = Field(pattern=r"^[0-9a-fA-F-]{36}$")


class UploadProcessRequest(BaseModel):
    eventId: str = Field(pattern=r"^[0-9a-fA-F-]{36}$")
    assetId: str = Field(pattern=r"^[0-9a-fA-F-]{36}$")
    key: str = Field(min_length=1, max_length=500)
    filename: str = Field(min_length=1, max_length=240)


def _decode_image(encoded: str) -> bytes:
    if encoded.startswith("data:"):
        _, separator, encoded = encoded.partition(",")
        if not separator:
            raise HTTPException(status_code=400, detail="Invalid image data URL.")
    try:
        image_bytes = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as error:
        raise HTTPException(status_code=400, detail="Image must be valid base64.") from error
    if not image_bytes or len(image_bytes) > 6_000_000:
        raise HTTPException(status_code=413, detail="Selfie is empty or exceeds 6 MB.")
    return image_bytes


def _vector_text(values: list[float]) -> str:
    return "[" + ",".join(f"{float(value):.8f}" for value in values) + "]"


def _gpu_generation(name: str) -> str:
    normalized = name.lower()
    for generation, markers in {
        "Blackwell": ("rtx 50", "b100", "b200"),
        "Ada Lovelace": ("4090", "4080", "4070", "l40", "6000 ada"),
        "Ampere": ("3090", "3080", "3070", "a100", "a6000"),
        "Hopper": ("h100", "h200", "gh200"),
        "Turing": ("2080", "2070", "2060", "t4", "quadro rtx"),
    }.items():
        if any(marker in normalized for marker in markers):
            return generation
    if "rtx" in normalized:
        return "NVIDIA RTX (generation not identified)"
    return "NVIDIA GPU (generation not identified)"


def _detect_hardware() -> dict[str, Any]:
    try:
        completed = subprocess.run(
            [
                "nvidia-smi",
                "--query-gpu=name,memory.total,memory.used,utilization.gpu,driver_version",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            check=True,
            text=True,
            timeout=3,
        )
        devices = []
        for row in completed.stdout.strip().splitlines():
            columns = [column.strip() for column in row.split(",")]
            if len(columns) != 5:
                continue
            name, total, used, utilization, driver = columns
            devices.append(
                {
                    "name": name,
                    "generation": _gpu_generation(name),
                    "memoryTotalMiB": int(total),
                    "memoryUsedMiB": int(used),
                    "utilizationPercent": int(utilization),
                    "driverVersion": driver,
                }
            )
        if devices:
            return {"status": "gpu", "provider": "CUDAExecutionProvider", "devices": devices}
    except (FileNotFoundError, subprocess.SubprocessError, ValueError):
        pass
    try:
        import torch

        if torch.cuda.is_available():
            device = torch.cuda.get_device_properties(0)
            return {
                "status": "gpu",
                "provider": "CUDAExecutionProvider",
                "devices": [{"name": device.name, "generation": _gpu_generation(device.name)}],
            }
    except ImportError:
        pass
    return {"status": "cpu", "provider": "CPUExecutionProvider", "devices": []}


def _safe_watch_path(event_id: str) -> Path:
    if not UUID_PATTERN.fullmatch(event_id):
        raise HTTPException(status_code=400, detail="Invalid event ID.")
    root = WATCH_ROOT.resolve()
    folder = (root / event_id).resolve()
    if folder != root and root not in folder.parents:
        raise HTTPException(status_code=400, detail="Watch folder is outside the configured media root.")
    folder.mkdir(parents=True, exist_ok=True)
    return folder


@app.get("/healthz")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/hardware", dependencies=[Depends(require_service_token)])
async def hardware() -> dict[str, Any]:
    telemetry = await run_in_threadpool(_detect_hardware)
    return {
        **telemetry,
        "faceProviders": face_engine.providers,
        "cudaSetupAvailable": telemetry["status"] == "cpu",
        "setupCommand": "Run ai-worker/scripts/setup_cuda.sh inside a compatible NVIDIA CUDA container.",
    }


@app.post("/match-selfie", dependencies=[Depends(require_service_token)])
async def match_selfie(payload: SelfieRequest, request: Request) -> dict[str, Any]:
    image_bytes = _decode_image(payload.imageBase64)
    try:
        faces = await run_in_threadpool(face_engine.extract, image_bytes)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    if not faces:
        raise HTTPException(status_code=422, detail="No face was detected. Use a clear, front-facing selfie.")
    query_vector = _vector_text(faces[0].embedding.tolist())
    pool: asyncpg.Pool = request.app.state.db
    async with pool.acquire() as connection:
        nearest = await connection.fetchrow(
            """
            SELECT cluster.id, cluster.label,
                   1 - (cluster.embedding <=> $1::vector) AS similarity
            FROM "FaceCluster" cluster
            WHERE cluster."eventId" = $2
            ORDER BY cluster.embedding <=> $1::vector
            LIMIT 1
            """,
            query_vector,
            payload.eventId,
        )
        if nearest is None:
            return {"matched": False, "matches": [], "reason": "No faces have been processed for this event."}
        similarity = float(nearest["similarity"])
        if similarity < 0.55:
            return {"matched": False, "matches": [], "similarity": similarity}
        matches = await connection.fetch(
            """
            SELECT DISTINCT asset.id, asset."originalFilename", asset."s3Url", asset."thumbnailUrl",
                   asset."mediaType", asset.category
            FROM "MediaFaceMapping" mapping
            JOIN "MediaAsset" asset ON asset.id = mapping."mediaAssetId"
            WHERE mapping."faceClusterId" = $1
            ORDER BY asset.id
            """,
            nearest["id"],
        )
    return {
        "matched": True,
        "clusterId": nearest["id"],
        "label": nearest["label"],
        "similarity": similarity,
        "matches": [dict(row) for row in matches],
    }


@app.post("/process-file", dependencies=[Depends(require_service_token)])
async def process_file(payload: FileProcessRequest) -> dict[str, str]:
    path = Path(payload.path).resolve()
    root = WATCH_ROOT.resolve()
    if root not in path.parents or path.suffix.lower() not in {".cr2", ".nef", ".arw", ".jpg", ".jpeg", ".png", ".webp"}:
        raise HTTPException(status_code=400, detail="Media file must be inside the configured upload folder and have a supported extension.")
    task = process_media_task.delay(str(path), payload.eventId)
    return {"taskId": task.id, "status": "QUEUED"}


@app.post("/process-upload", dependencies=[Depends(require_service_token)])
async def process_upload(payload: UploadProcessRequest) -> dict[str, str]:
    if not payload.key.startswith(f"events/{payload.eventId}/"):
        raise HTTPException(status_code=400, detail="Upload key does not belong to this event.")
    task = process_s3_upload_task.delay(payload.assetId, payload.eventId, payload.key, payload.filename)
    return {"taskId": task.id, "status": "QUEUED"}


@app.post("/sync-folder", dependencies=[Depends(require_service_token)])
async def sync_folder(payload: EventRequest) -> dict[str, Any]:
    folder = _safe_watch_path(payload.eventId)
    task = process_watch_folder_task.delay(payload.eventId, str(folder))
    return {"taskId": task.id, "status": "QUEUED"}


@app.post("/cluster-event", dependencies=[Depends(require_service_token)])
async def cluster_event(payload: EventRequest) -> dict[str, str]:
    task = cluster_event_task.delay(payload.eventId)
    return {"taskId": task.id, "status": "QUEUED"}


@app.post("/deliver-whatsapp", dependencies=[Depends(require_service_token)])
async def deliver_whatsapp(payload: EnrollmentRequest) -> dict[str, str]:
    task = deliver_whatsapp_task.delay(payload.enrollmentId)
    return {"taskId": task.id, "status": "QUEUED"}


@app.post("/download-zip", dependencies=[Depends(require_service_token)])
async def download_zip(payload: DownloadRequest, request: Request):
    import boto3
    import zipfile
    from starlette.background import BackgroundTask

    pool: asyncpg.Pool = request.app.state.db
    async with pool.acquire() as connection:
        rows = await connection.fetch(
            """
            SELECT DISTINCT asset.id, asset."originalFilename", asset."s3Url"
            FROM "MediaFaceMapping" mapping
            JOIN "MediaAsset" asset ON asset.id = mapping."mediaAssetId"
            JOIN "FaceCluster" cluster ON cluster.id = mapping."faceClusterId"
            WHERE asset."eventId" = $1 AND cluster.id = $2
            ORDER BY asset."originalFilename"
            """,
            payload.eventId,
            payload.clusterId,
        )
    if not rows:
        raise HTTPException(status_code=404, detail="No matched photographs are available.")

    bucket = os.environ["S3_BUCKET"]
    s3_options: dict[str, Any] = {"region_name": os.getenv("S3_REGION", "us-east-1")}
    if os.getenv("S3_ENDPOINT"):
        s3_options["endpoint_url"] = os.environ["S3_ENDPOINT"]
    if os.getenv("S3_ACCESS_KEY_ID") and os.getenv("S3_SECRET_ACCESS_KEY"):
        s3_options["aws_access_key_id"] = os.environ["S3_ACCESS_KEY_ID"]
        s3_options["aws_secret_access_key"] = os.environ["S3_SECRET_ACCESS_KEY"]
    client = boto3.client("s3", **s3_options)
    temporary = tempfile.NamedTemporaryFile(prefix="atelier-gallery-", suffix=".zip", delete=False)
    zip_path = temporary.name
    temporary.close()
    try:
        used_names: set[str] = set()
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_STORED, allowZip64=True) as archive:
            for row in rows:
                key = Path(row["s3Url"].split("?", 1)[0].split("/", 3)[-1]).as_posix()
                if key.startswith(f"{bucket}/"):
                    key = key[len(bucket) + 1 :]
                filename = PurePosixPath(str(row["originalFilename"]).replace("\\", "/")).name
                filename = filename or f"photo-{row['id'][:8]}"
                if filename.casefold() in used_names:
                    source = Path(filename)
                    filename = f"{source.stem}-{row['id'][:8]}{source.suffix}"
                used_names.add(filename.casefold())
                with archive.open(filename, "w", force_zip64=True) as output:
                    body = client.get_object(Bucket=bucket, Key=key)["Body"]
                    try:
                        while chunk := body.read(1024 * 1024):
                            output.write(chunk)
                    finally:
                        body.close()
    except Exception:
        Path(zip_path).unlink(missing_ok=True)
        raise
    return FileResponse(
        zip_path,
        media_type="application/zip",
        filename=f"atelier-event-{payload.eventId}.zip",
        background=BackgroundTask(lambda: Path(zip_path).unlink(missing_ok=True)),
    )


@app.get("/tasks/{task_id}", dependencies=[Depends(require_service_token)])
async def task_status(task_id: str) -> dict[str, Any]:
    if not re.fullmatch(r"[a-f0-9-]{36}", task_id):
        raise HTTPException(status_code=400, detail="Invalid task ID.")
    from app.tasks import worker

    result = worker.AsyncResult(task_id)
    return {"taskId": task_id, "status": result.status, "result": result.result if result.successful() else None}