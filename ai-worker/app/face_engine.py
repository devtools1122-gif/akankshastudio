from __future__ import annotations

import threading
from dataclasses import dataclass

import cv2
import numpy as np
from insightface.app import FaceAnalysis


@dataclass(frozen=True)
class DetectedFace:
    embedding: np.ndarray
    confidence: float
    bounding_box: list[float]


class FaceEngine:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._model: FaceAnalysis | None = None
        self.providers = self._available_providers()

    @staticmethod
    def _available_providers() -> list[str]:
        try:
            import onnxruntime as ort

            available = ort.get_available_providers()
        except ImportError:
            available = []
        providers = [provider for provider in ("CUDAExecutionProvider", "CPUExecutionProvider") if provider in available]
        return providers or ["CPUExecutionProvider"]

    def load(self) -> None:
        if self._model is not None:
            return
        with self._lock:
            if self._model is not None:
                return
            try:
                model = FaceAnalysis(name="buffalo_l", providers=self.providers)
                model.prepare(ctx_id=0 if self.providers[0] == "CUDAExecutionProvider" else -1, det_size=(640, 640))
            except Exception:
                if self.providers == ["CPUExecutionProvider"]:
                    raise
                self.providers = ["CPUExecutionProvider"]
                model = FaceAnalysis(name="buffalo_l", providers=self.providers)
                model.prepare(ctx_id=-1, det_size=(640, 640))
            self._model = model

    def extract(self, image_bytes: bytes) -> list[DetectedFace]:
        self.load()
        image_array = np.frombuffer(image_bytes, dtype=np.uint8)
        image = cv2.imdecode(image_array, cv2.IMREAD_COLOR)
        if image is None:
            raise ValueError("Uploaded content is not a readable image.")
        if image.shape[0] * image.shape[1] > 30_000_000:
            raise ValueError("Image exceeds the maximum supported dimensions.")
        assert self._model is not None
        faces = self._model.get(image)
        results: list[DetectedFace] = []
        for face in faces:
            embedding = np.asarray(face.normed_embedding, dtype=np.float32)
            norm = np.linalg.norm(embedding)
            if embedding.shape != (512,) or not np.isfinite(embedding).all() or norm == 0:
                continue
            results.append(
                DetectedFace(
                    embedding=embedding / norm,
                    confidence=float(face.det_score),
                    bounding_box=[float(value) for value in face.bbox.tolist()],
                )
            )
        return results


face_engine = FaceEngine()