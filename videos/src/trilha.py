"""Trilha musical e efeitos sonoros sintetizados (100% originais, sem direitos autorais).

Uso: python3 trilha.py entrada.json
entrada: {"duracao": 30.0, "bpm": 118, "estilo": "pop" | "lofi",
          "musica": "musica.wav", "efeitos": "efeitos.wav",
          "eventos": [{"t": 1.2, "tipo": "whoosh"|"pop"|"check"|"ding"|"riser"|"impacto"|"bolha"}]}
"""
import json
import sys

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

SR = 48000
rng = np.random.default_rng(7)


def t_(dur):
    return np.arange(int(dur * SR)) / SR


def env(dur, ataque=0.003, queda=0.2):
    t = t_(dur)
    return np.minimum(t / ataque, 1.0) * np.exp(-t / queda)


def lp(x, fc, ordem=2):
    return sosfilt(butter(ordem, min(fc, SR / 2 - 100), "low", fs=SR, output="sos"), x)


def hp(x, fc, ordem=2):
    return sosfilt(butter(ordem, fc, "high", fs=SR, output="sos"), x)


def bp(x, f1, f2, ordem=2):
    return sosfilt(butter(ordem, [f1, f2], "band", fs=SR, output="sos"), x)


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def saw(f, dur, detune=0.0):
    t = t_(dur)
    out = 2 * ((t * f) % 1.0) - 1
    if detune:
        out = 0.5 * out + 0.5 * (2 * ((t * f * (1 + detune)) % 1.0) - 1)
    return out


def soma(buf, som, ini, ganho=1.0, pan=0.0):
    i = int(ini * SR)
    if i >= buf.shape[0] or i + len(som) <= 0:
        return
    if i < 0:
        som, i = som[-i:], 0
    som = som[: buf.shape[0] - i]
    esq, dir_ = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    buf[i:i + len(som), 0] += som * ganho * esq * 1.414
    buf[i:i + len(som), 1] += som * ganho * dir_ * 1.414


# ---------- instrumentos ----------

def kick():
    t = t_(0.45)
    f = 45 + 110 * np.exp(-t / 0.035)
    fase = 2 * np.pi * np.cumsum(f) / SR
    corpo = np.sin(fase) * np.exp(-t / 0.22)
    clique = hp(rng.standard_normal(len(t)), 3000) * np.exp(-t / 0.004) * 0.3
    return np.tanh(1.6 * (corpo + clique))


def clap():
    n = rng.standard_normal(int(0.3 * SR))
    e = np.zeros(len(n))
    for k, d in enumerate([0, 0.011, 0.022]):
        i = int(d * SR)
        e[i:] += np.exp(-np.arange(len(n) - i) / SR / (0.008 if k < 2 else 0.12))
    return bp(n * e, 900, 4200) * 1.4


def hat(aberto=False):
    dur = 0.25 if aberto else 0.06
    return hp(rng.standard_normal(int(dur * SR)), 7500) * env(dur, 0.001, 0.08 if aberto else 0.018)


def pluck(midi, dur=0.32, brilho=3200):
    s = saw(hz(midi), dur, detune=0.004) * 0.6 + np.sign(np.sin(2 * np.pi * hz(midi + 12) * t_(dur))) * 0.15
    return lp(s, brilho) * env(dur, 0.002, 0.11)


def baixo(midi, dur):
    s = saw(hz(midi), dur) * 0.7 + np.sin(2 * np.pi * hz(midi) * t_(dur)) * 0.8
    return np.tanh(1.3 * lp(s, 520)) * env(dur, 0.004, dur * 0.7)


def pad(notas, dur):
    s = sum(saw(hz(m), dur, detune=0.006) for m in notas) / len(notas)
    t = t_(dur)
    vol = np.minimum(t / 0.25, 1) * np.minimum((dur - t) / 0.3, 1)
    return lp(s, 1400) * vol


def keys(notas, dur):
    t = t_(dur)
    s = sum(np.sin(2 * np.pi * hz(m) * t) + 0.25 * np.sin(4 * np.pi * hz(m) * t) for m in notas) / len(notas)
    return s * env(dur, 0.005, 0.6)


# ---------- efeitos ----------

def whoosh(dur=0.45):
    n = rng.standard_normal(int(dur * SR))
    bloco = int(0.01 * SR)
    out = np.zeros_like(n)
    for i in range(0, len(n), bloco):
        p = i / len(n)
        fc = 400 + 5000 * np.sin(np.pi * p) ** 2
        out[i:i + bloco] = bp(n[i:i + bloco + 2000], fc * 0.6, fc * 1.4)[:len(out[i:i + bloco])]
    return out * np.sin(np.pi * np.linspace(0, 1, len(n))) ** 1.5 * 1.6


def pop():
    t = t_(0.12)
    f = 260 + 900 * np.exp(-t / 0.018)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(0.12, 0.001, 0.035)


def check():
    t = t_(0.35)
    return (np.sin(2 * np.pi * 1568 * t) + 0.5 * np.sin(2 * np.pi * 2349 * t)) * env(0.35, 0.001, 0.07) * 0.7


def bolha():
    t = t_(0.18)
    f = np.where(t < 0.07, 700, 1050)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(0.18, 0.002, 0.05)


def ding():
    t = t_(1.6)
    s = sum(a * np.sin(2 * np.pi * 1046.5 * r * t) * np.exp(-t / d)
            for r, a, d in [(1, 1, 0.9), (2.76, 0.45, 0.35), (5.4, 0.25, 0.15), (2, 0.3, 0.6)])
    return s * 0.5


def riser(dur=1.2):
    t = t_(dur)
    f = 200 * (8 ** (t / dur))
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.3 + hp(rng.standard_normal(len(t)), 2000) * 0.25
    return s * (t / dur) ** 2


def impacto():
    t = t_(1.2)
    f = 38 + 60 * np.exp(-t / 0.05)
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.45)
    ruido = lp(rng.standard_normal(len(t)), 2500) * np.exp(-t / 0.12) * 0.5
    return np.tanh(1.5 * (boom + ruido))


EFEITOS = {"whoosh": (whoosh, 0.22, -0.2), "pop": (pop, 0.35, 0.15), "check": (check, 0.28, 0.1),
           "bolha": (bolha, 0.3, -0.1), "ding": (ding, 0.35, 0.0), "riser": (riser, 0.3, 0.0),
           "impacto": (impacto, 0.5, 0.0)}
ADIANTA = {"riser": 1.2, "whoosh": 0.12}  # efeitos que precisam começar antes do momento marcado

# ---------- música ----------

PROGRESSOES = {
    # acordes (graus em midi) e tônica do baixo — C G Am F, alegre e "chiclete"
    "pop": [([60, 64, 67, 72], 36), ([59, 62, 67, 71], 43), ([60, 64, 69, 72], 45), ([60, 65, 69, 72], 41)],
    # Fmaj7 Em7 Dm7 Cmaj7, mais suave
    "lofi": [([57, 60, 64, 65], 41), ([55, 59, 62, 64], 40), ([57, 60, 62, 65], 38), ([55, 59, 60, 64], 36)],
}


def musica(duracao, bpm, estilo, corte=None):
    batida = 60 / bpm
    compasso = 4 * batida
    buf = np.zeros((int((duracao + 2) * SR), 2))
    duck = np.ones(buf.shape[0])  # "pump" do sidechain do bumbo
    prog = PROGRESSOES[estilo]
    k, cl, h, ho = kick(), clap(), hat(), hat(True)
    n_compassos = int(np.ceil(duracao / compasso)) + 1
    for c in range(n_compassos):
        t0 = c * compasso
        notas, raiz = prog[c % len(prog)]
        intro = c == 0
        # pausa antes da chamada final (o riser preenche)
        silencio = corte is not None and t0 <= corte < t0 + compasso
        for b in range(4):
            tb = t0 + b * batida
            if corte is not None and corte - batida <= tb < corte:
                continue
            if not intro:
                soma(buf, k, tb, 0.9)
                i = int(tb * SR)
                L = min(int(0.22 * SR), buf.shape[0] - i)
                if L > 0:
                    duck[i:i + L] = np.minimum(duck[i:i + L], 0.35 + 0.65 * np.linspace(0, 1, L) ** 0.6)
                if b in (1, 3):
                    soma(buf, cl, tb, 0.42, 0.05)
            for o in (0, 0.5):
                soma(buf, h if o == 0 else ho, tb + o * batida + 0.012 * (o > 0), 0.13 if o == 0 else 0.09, 0.35)
            # baixo em colcheias com oitava
            for o in (0, 0.5):
                soma(buf, baixo(raiz + (12 if o else 0), batida * 0.45), tb + o * batida, 0.42 if not intro else 0.25)
        if not silencio:
            soma(buf, pad(notas, compasso), t0, 0.14, 0)
            soma(buf, keys([n + 12 for n in notas[:3]], batida * 1.5), t0, 0.12)
        # arpejo em semicolcheias com eco
        arpejo = [notas[i % 4] + 12 for i in (0, 1, 2, 3, 2, 1, 2, 3)]
        for s in range(16):
            ts = t0 + s * batida / 4
            if corte is not None and corte - batida <= ts < corte:
                continue
            if s % 2 == 0 or estilo == "pop":
                nota = arpejo[s % 8]
                pl = pluck(nota, brilho=1800 if intro else 3400)
                pan = 0.35 if s % 2 else -0.35
                soma(buf, pl, ts, 0.16, pan)
                soma(buf, pl, ts + batida * 0.75, 0.06, -pan)  # eco pontuado
    # aplica o sidechain nos elementos (exceto bateria, que já define o pulso)
    buf *= duck[:, None] ** 0.5
    buf = buf[: int(duracao * SR)]
    # fade de saída
    fade = int(0.8 * SR)
    buf[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 2
    return buf


def main():
    cfg = json.load(open(sys.argv[1], encoding="utf-8"))
    dur = cfg["duracao"]
    corte = next((e["t"] for e in cfg["eventos"] if e["tipo"] == "riser"), None)
    m = musica(dur, cfg.get("bpm", 118), cfg.get("estilo", "pop"), corte)
    m = m / (np.max(np.abs(m)) + 1e-9) * 0.9
    sf.write(cfg["musica"], m.astype(np.float32), SR)

    fx = np.zeros((int((dur + 2) * SR), 2))
    for e in cfg["eventos"]:
        fn, ganho, pan = EFEITOS[e["tipo"]]
        soma(fx, fn(), e["t"] - ADIANTA.get(e["tipo"], 0), ganho * e.get("ganho", 1), e.get("pan", pan))
    fx = fx[: int(dur * SR)]
    pico = np.max(np.abs(fx))
    if pico > 0.95:
        fx *= 0.95 / pico
    sf.write(cfg["efeitos"], fx.astype(np.float32), SR)


if __name__ == "__main__":
    main()
