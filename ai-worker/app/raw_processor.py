from __future__ import annotations

import io
import os
import uuid
from pathlib import Path
from typing import Any

import boto3
import numpy as np
import rawpy
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload
from PIL import Image, ImageOps

from app.face_engine import face_engine

RAW_SUFFIXES = {".cr2", ".nef", ".arw"}


def _image_from_file(path: Path) -> tuple[Image.Image, bool]:
    if path.suffix.lower() in RAW_SUFFIXES:
        with rawpy.imread(str(path)) as raw:
            pixels = raw.postprocess(
                use_camera_wb=True,
                no_auto_bright=True,
                output_bps=8,
                output_color=rawpy.ColorSpace.sRGB,
            )
        return Image.fromarray(pixels), True
    with Image.open(path) as source:
        return ImageOps.exif_transpose(source).convert("RGB"), False


def _drive_service() -> Any | None:
    values = {
        "client_id": os.getenv("GOOGLE_CLIENT_ID"),
        "client_secret": os.getenv("GOOGLE_CLIENT_SECRET"),
        "refresh_token": os.getenv("GOOGLE_REFRESH_TOKEN"),
        "token_uri": "https://oauth2.googleapis.com/token",
    }
    if not all(values.values()):
        return None
    credentials = Credentials(**values, scopes=["https://www.googleapis.com/auth/drive.file"])
    return build("drive", "v3", credentials=credentials, cache_discovery=False)


def _upload_drive(service: Any, file_path: Path, folder_id: str) -> str:
    media = MediaFileUpload(str(file_path), mimetype="image/jpeg", chunksize=5 * 1024 * 1024, resumable=True)
    result = service.files().create(
        body={"name": file_path.name, "parents": [folder_id]},
        media_body=media,
        fields="id,webViewLink",
    ).execute()
    if not result.get("id"):
        raise RuntimeError("Google Drive did not return an uploaded file ID.")
    if os.getenv("GOOGLE_DRIVE_LINK_VISIBILITY", "restricted").lower() == "public":
        service.permissions().create(
            fileId=result["id"],
            body={"type": "anyone", "role": "reader"},
            fields="id",
        ).execute()
    return result.get("webViewLink", "")


def process_image(path: str, event_id: str, drive_folder_id: str | None = None) -> dict[str, Any]:
    source = Path(path)
    if not source.is_file():
        raise FileNotFoundError(f"Media file does not exist: {source}")

    image, is_raw = _image_from_file(source)
    image.thumbnail((6000, 6000), Image.Resampling.LANCZOS)
    if image.mode != "RGB":
        image = image.convert("RGB")

    full_buffer = io.BytesIO()
    image.save(full_buffer, format="JPEG", quality=94, optimize=True, progressive=True)
    full_bytes = full_buffer.getvalue()
    thumbnail = image.copy()
    thumbnail.thumbnail((640, 640), Image.Resampling.LANCZOS)
    thumb_buffer = io.BytesIO()
    thumbnail.save(thumb_buffer, format="JPEG", quality=82, optimize=True)
    thumb_bytes = thumb_buffer.getvalue()

    bucket = os.environ["S3_BUCKET"]
    region = os.getenv("S3_REGION", "us-east-1")
    client_options: dict[str, Any] = {"region_name": region}
    if os.getenv("S3_ENDPOINT"):
        client_options["endpoint_url"] = os.environ["S3_ENDPOINT"]
    if os.getenv("S3_ACCESS_KEY_ID") and os.getenv("S3_SECRET_ACCESS_KEY"):
        client_options["aws_access_key_id"] = os.environ["S3_ACCESS_KEY_ID"]
        client_options["aws_secret_access_key"] = os.environ["S3_SECRET_ACCESS_KEY"]
    s3 = boto3.client("s3", **client_options)
    stem = Path(source.name).stem.replace("/", "_")[:120]
    unique_stem = f"{uuid.uuid4().hex}-{stem}"
    original_key = f"events/{event_id}/{unique_stem}.jpg"
    thumbnail_key = f"events/{event_id}/thumbnails/{unique_stem}.jpg"
    s3.put_object(Bucket=bucket, Key=original_key, Body=full_bytes, ContentType="image/jpeg")
    s3.put_object(Bucket=bucket, Key=thumbnail_key, Body=thumb_bytes, ContentType="image/jpeg")

    cdn = os.getenv("CDN_BASE_URL", "").rstrip("/")
    if cdn:
        original_url = f"{cdn}/{original_key}"
        thumbnail_url = f"{cdn}/{thumbnail_key}"
    else:
        original_url = f"https://{bucket}.s3.{region}.amazonaws.com/{original_key}"
        thumbnail_url = f"https://{bucket}.s3.{region}.amazonaws.com/{thumbnail_key}"

    faces = face_engine.extract(full_bytes)
    drive_link = None
    if drive_folder_id:
        service = _drive_service()
        if service:
            temp_path = Path("/tmp") / f"{unique_stem}-{os.getpid()}.jpg"
            temp_path.write_bytes(full_bytes)
            try:
                drive_link = _upload_drive(service, temp_path, drive_folder_id)
            finally:
                temp_path.unlink(missing_ok=True)

    return {
        "original_filename": source.name,
        "s3_url": original_url,
        "thumbnail_url": thumbnail_url,
        "raw_converted": is_raw,
        "file_size_bytes": len(full_bytes),
        "faces": [
            {
                "embedding": face.embedding.astype(np.float32).tolist(),
                "confidence": face.confidence,
                "bounding_box": face.bounding_box,
            }
            for face in faces
        ],
        "drive_link": drive_link,
    }