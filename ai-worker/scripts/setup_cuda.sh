#!/bin/sh
set -eu

if ! command -v nvidia-smi >/dev/null 2>&1; then
  echo "NVIDIA driver tooling (nvidia-smi) was not found. Install a supported host driver and CUDA runtime first." >&2
  exit 1
fi

nvidia-smi
python -m pip install --upgrade onnxruntime-gpu
python - <<'PY'
import onnxruntime as ort
providers = ort.get_available_providers()
if "CUDAExecutionProvider" not in providers:
    raise SystemExit("CUDAExecutionProvider is unavailable. Check that the CUDA/cuDNN versions match ONNX Runtime.")
print("CUDAExecutionProvider is available.")
PY
