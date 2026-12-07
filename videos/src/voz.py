"""Narração das cenas (Kokoro) + tempo de cada palavra e conferência (Whisper).

Uso: python3 voz.py entrada.json saida.json
entrada: {"modelos": dir, "pasta": dir, "voz": "pf_dora", "velocidade": 1.1,
          "cenas": ["texto falado da cena 1", ...]}
saida:   {"cenas": [{"arquivo", "duracao", "palavras": [{"p","ini","fim"}],
                     "transcricao", "fidelidade"}]}
"""
import difflib
import json
import os
import re
import sys
import unicodedata

import numpy as np
import soundfile as sf

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")

SR_SAIDA = 48000
PAUSA_FRASE = 0.18  # segundos entre frases da mesma cena


def normaliza(txt):
    txt = unicodedata.normalize("NFD", txt.lower())
    txt = "".join(c for c in txt if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9 ]+", " ", txt).split()


def reamostra(a, de, para):
    n = int(round(len(a) * para / de))
    return np.interp(np.linspace(0, len(a) - 1, n), np.arange(len(a)), a).astype(np.float32)


def main():
    cfg = json.load(open(sys.argv[1], encoding="utf-8"))
    modelos, pasta = cfg["modelos"], cfg["pasta"]
    os.makedirs(pasta, exist_ok=True)

    from kokoro_onnx import Kokoro
    from faster_whisper import WhisperModel

    vozes = os.path.join(modelos, "vozes.npz")
    kokoro = Kokoro(os.path.join(modelos, "kokoro.onnx"), vozes)
    whisper = WhisperModel("small", device="cpu", compute_type="int8",
                           download_root=os.path.join(modelos, "whisper"))

    saida = []
    for i, texto in enumerate(cfg["cenas"]):
        frases = [f.strip() for f in re.split(r"(?<=[.!?…])\s+", texto.strip()) if f.strip()]
        partes = []
        for j, frase in enumerate(frases):
            amostras, sr = kokoro.create(frase, voice=cfg["voz"], speed=cfg["velocidade"], lang="pt-br")
            amostras = reamostra(np.asarray(amostras, dtype=np.float32), sr, SR_SAIDA)
            # corta silêncio das pontas para o ritmo ficar ágil
            vivo = np.where(np.abs(amostras) > 0.01)[0]
            if len(vivo):
                amostras = amostras[max(0, vivo[0] - 480): vivo[-1] + 2400]
            partes.append(amostras)
            if j < len(frases) - 1:
                partes.append(np.zeros(int(PAUSA_FRASE * SR_SAIDA), np.float32))
        audio = np.concatenate(partes)
        arquivo = os.path.join(pasta, f"narracao-{i + 1:02d}.wav")
        sf.write(arquivo, audio, SR_SAIDA)

        segs, _ = whisper.transcribe(reamostra(audio, SR_SAIDA, 16000), language="pt",
                                     word_timestamps=True, initial_prompt=texto)
        palavras, transcricao = [], []
        for s in segs:
            transcricao.append(s.text.strip())
            for w in s.words or []:
                palavras.append({"p": w.word.strip(), "ini": round(w.start, 3), "fim": round(w.end, 3)})
        transcricao = " ".join(transcricao)

        # Legenda usa as palavras do roteiro (grafia certa) com os tempos do Whisper.
        roteiro = re.findall(r"\S+", texto)
        if palavras and len(normaliza(" ".join(p["p"] for p in palavras))) == len(normaliza(texto)) == len(roteiro):
            for p, r in zip(palavras, roteiro):
                p["p"] = r
        fidelidade = difflib.SequenceMatcher(None, normaliza(texto), normaliza(transcricao)).ratio()
        saida.append({"arquivo": arquivo, "duracao": round(len(audio) / SR_SAIDA, 3),
                      "palavras": palavras, "transcricao": transcricao,
                      "fidelidade": round(fidelidade, 3)})
        print(f"  cena {i + 1}: {saida[-1]['duracao']:.2f}s · fidelidade {fidelidade:.0%}", flush=True)

    json.dump({"cenas": saida}, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
