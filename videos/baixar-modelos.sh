#!/usr/bin/env bash
# Baixa (uma vez) a voz Kokoro em português e o Whisper, e instala as bibliotecas Python.
# Hosts usados: huggingface.co e us.aws.cdn.hf.co.
set -euo pipefail
cd "$(dirname "$0")"
D="${MODELOS_DIR:-.modelos}"
mkdir -p "$D"
pip3 install -q -r requirements.txt
H=https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main
[ -s "$D/kokoro.onnx" ] || curl -fSL -o "$D/kokoro.onnx" "$H/onnx/model_quantized.onnx"
for v in pf_dora pm_alex pm_santa; do [ -s "$D/$v.bin" ] || curl -fsSL -o "$D/$v.bin" "$H/voices/$v.bin"; done
python3 - "$D" <<'PY'
import sys, numpy as np
d = sys.argv[1]
np.savez(f"{d}/vozes.npz", **{v: np.fromfile(f"{d}/{v}.bin", dtype=np.float32).reshape(-1, 1, 256) for v in ["pf_dora", "pm_alex", "pm_santa"]})
PY
HF_HUB_DISABLE_XET=1 python3 -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8', download_root='$D/whisper')"
echo "Modelos prontos em $D"
