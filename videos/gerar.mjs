#!/usr/bin/env node
// Gera vídeos verticais (1080x1920, 30 fps) a partir dos roteiros em roteiros/*.json.
// Uso: node gerar.mjs [roteiros/arquivo.json ...] [--previa] [--quadros 1.2,8,25]
//   --previa   renderiza em 15 fps (mais rápido) para conferir o ritmo
//   --quadros  só salva imagens desses instantes (segundos), sem montar o vídeo
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, createReadStream, statSync } from "node:fs";
import { dirname, join, resolve, extname, basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = resolve(AQUI, "..");
const MODELOS = process.env.MODELOS_DIR || join(AQUI, ".modelos");
const SAIDA = join(AQUI, "saida");
const LARG = 1080, ALT = 1920;

const args = process.argv.slice(2);
const previa = args.includes("--previa");
const iq = args.indexOf("--quadros");
const soQuadros = iq >= 0 ? args[iq + 1].split(",").map(Number) : null;
const arquivos = args.filter((a, i) => a.endsWith(".json") && (iq < 0 || i !== iq + 1));
const roteiros = arquivos.length ? arquivos : readdirSync(join(AQUI, "roteiros")).filter((f) => f.endsWith(".json")).sort().map((f) => join(AQUI, "roteiros", f));
const FPS = previa ? 15 : 30;

const log = (...m) => console.log(...m);
const roda = (cmd, argv, opts = {}) => execFileSync(cmd, argv, { stdio: ["ignore", "inherit", "inherit"], ...opts });

if (!existsSync(join(MODELOS, "kokoro.onnx"))) {
  console.error(`Modelos de voz não encontrados em ${MODELOS}. Rode antes: bash baixar-modelos.sh`);
  process.exit(1);
}

// servidor estático do site, para capturar as demos como aparecem no celular
const TIPOS = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".json": "application/json" };
const servidor = createServer((req, res) => {
  let p = join(RAIZ, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, "index.html");
  if (!p.startsWith(RAIZ) || !existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": TIPOS[extname(p)] || "application/octet-stream" });
  createReadStream(p).pipe(res);
});
await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
const BASE = `http://127.0.0.1:${servidor.address().port}`;

const navegador = await chromium.launch();

async function capturar(caminho, destino, rolarAte = 0) {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const pg = await ctx.newPage();
  await pg.goto(BASE + "/" + caminho.replace(/^\//, ""), { waitUntil: "networkidle" });
  await pg.evaluate(() => document.fonts.ready);
  if (rolarAte) await pg.evaluate((y) => window.scrollTo(0, y), rolarAte);
  await pg.screenshot({ path: destino, fullPage: true, type: "jpeg", quality: 90 });
  await ctx.close();
}

function voz(rot, pasta, velocidade) {
  const entrada = join(pasta, "voz-entrada.json"), saida = join(pasta, "voz.json");
  writeFileSync(entrada, JSON.stringify({ modelos: MODELOS, pasta, voz: rot.voz || "pf_dora", velocidade, cenas: rot.cenas.map((c) => c.fala) }));
  roda("python3", [join(AQUI, "src", "voz.py"), entrada, saida]);
  return JSON.parse(readFileSync(saida, "utf8")).cenas;
}

const ENTRA = 0.22, RESPIRO = 0.28, FINAL = 1.6;

for (const arq of roteiros) {
  const rot = JSON.parse(readFileSync(arq, "utf8"));
  const id = rot.id || basename(arq, ".json");
  const pasta = join(SAIDA, id);
  mkdirSync(pasta, { recursive: true });
  log(`\n▶ ${id} — ${rot.titulo || ""}`);

  // 1) narração (ajusta a velocidade para caber no tempo alvo)
  const alvo = rot.alvo || 30;
  let velocidade = rot.velocidade || 1.1;
  let falas = voz(rot, pasta, velocidade);
  const total = (f) => f.reduce((s, x) => s + ENTRA + x.duracao + RESPIRO, 0) + FINAL;
  if (total(falas) > alvo + 0.5 && velocidade < 1.35) {
    velocidade = Math.min(1.35, velocidade * (total(falas) - rot.cenas.length * (ENTRA + RESPIRO) - FINAL) / (alvo - rot.cenas.length * (ENTRA + RESPIRO) - FINAL));
    log(`  narração longa (${total(falas).toFixed(1)}s): refazendo com velocidade ${velocidade.toFixed(2)}`);
    falas = voz(rot, pasta, velocidade);
  }
  falas.forEach((f, i) => { if (f.fidelidade < 0.85) log(`  ⚠ cena ${i + 1}: a voz pode ter pronunciado errado. Ouvido: "${f.transcricao}"`); });

  // 2) linha do tempo
  let t = 0;
  const legendas = [];
  const cenas = rot.cenas.map((c, i) => {
    const dur = ENTRA + falas[i].duracao + RESPIRO + (i === rot.cenas.length - 1 ? FINAL : 0) + (c.extra || 0);
    falas[i].palavras.forEach((w) => legendas.push({ p: w.p, ini: +(t + ENTRA + w.ini).toFixed(3), fim: +(t + ENTRA + w.fim).toFixed(3) }));
    const cena = { fundo: i % 2 ? "claro" : "escuro", ...c, ini: +t.toFixed(3), dur: +dur.toFixed(3), falaEm: +(t + ENTRA).toFixed(3) };
    t += dur;
    return cena;
  });
  const duracao = +t.toFixed(3);
  log(`  duração: ${duracao.toFixed(1)}s, ${cenas.length} cenas`);

  // 3) imagens: capturas das demos e fotos do site
  for (const [i, c] of cenas.entries()) {
    if (c.captura) {
      const destino = join(pasta, `captura-${i + 1}.jpg`);
      await capturar(c.captura, destino, c.capturaRolagem || 0);
      c.imagem = pathToFileURL(destino).href;
    } else if (c.imagem && !/^(file|https?):/.test(c.imagem)) {
      c.imagem = pathToFileURL(join(RAIZ, c.imagem)).href;
    }
  }

  // 4) quadros
  const ctx = await navegador.newContext({ viewport: { width: LARG, height: ALT }, deviceScaleFactor: 1 });
  const pg = await ctx.newPage();
  pg.on("pageerror", (e) => console.error("  erro na página:", e.message));
  await pg.goto(pathToFileURL(join(AQUI, "src", "modelo.html")).href);
  const eventos = await pg.evaluate((d) => window.montar(d), { cenas, legendas, duracao });
  await pg.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((im) => im.complete ? 0 : new Promise((ok) => { im.onload = im.onerror = ok; })));
  });

  if (soQuadros) {
    for (const q of soQuadros) {
      await pg.evaluate((x) => window.quadro(x), q);
      await pg.screenshot({ path: join(pasta, `quadro-${q.toFixed(1)}s.jpg`), type: "jpeg", quality: 85 });
    }
    log(`  quadros salvos em ${pasta}`);
    await ctx.close();
    continue;
  }

  const videoMudo = join(pasta, "video-mudo.mp4");
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-preset", previa ? "veryfast" : "medium", "-crf", previa ? "26" : "17", "-pix_fmt", "yuv420p", "-r", String(FPS), videoMudo],
    { stdio: ["pipe", "inherit", "inherit"] });
  const nq = Math.round(duracao * FPS);
  const t0 = Date.now();
  for (let q = 0; q < nq; q++) {
    await pg.evaluate((x) => window.quadro(x), q / FPS);
    const buf = await pg.screenshot({ type: "jpeg", quality: 93 });
    if (!ff.stdin.write(buf)) await new Promise((ok) => ff.stdin.once("drain", ok));
    if (q % (FPS * 5) === 0) process.stdout.write(`  quadros ${q}/${nq}\r`);
  }
  ff.stdin.end();
  await new Promise((ok, erro) => ff.on("close", (c) => (c ? erro(new Error("ffmpeg falhou")) : ok())));
  log(`  ${nq} quadros em ${((Date.now() - t0) / 1000).toFixed(0)}s`);

  // capa (quadro forte do gancho)
  await pg.evaluate((x) => window.quadro(x), Math.min(cenas[0].dur - 0.1, 1.6));
  await pg.screenshot({ path: join(SAIDA, `${id}-capa.jpg`), type: "jpeg", quality: 90 });
  await ctx.close();

  // 5) trilha e efeitos
  const musica = join(pasta, "musica.wav"), efeitos = join(pasta, "efeitos.wav");
  const cfgTrilha = join(pasta, "trilha.json");
  writeFileSync(cfgTrilha, JSON.stringify({ duracao, bpm: rot.musica?.bpm || 118, estilo: rot.musica?.estilo || "pop", musica, efeitos, eventos }));
  roda("python3", [join(AQUI, "src", "trilha.py"), cfgTrilha]);

  // 6) mixagem: voz na frente, música abaixa quando ela fala (sidechain), volume padrão de redes (-14 LUFS)
  const entradas = [], filtros = [];
  cenas.forEach((c, i) => {
    entradas.push("-i", falas[i].arquivo);
    const ms = Math.round(c.falaEm * 1000);
    filtros.push(`[${i}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[v${i}]`);
  });
  const n = cenas.length;
  entradas.push("-i", musica, "-i", efeitos, "-i", videoMudo);
  filtros.push(
    `${cenas.map((_, i) => `[v${i}]`).join("")}amix=inputs=${n}:normalize=0,highpass=f=80,equalizer=f=3500:t=q:w=1.2:g=3,acompressor=threshold=0.12:ratio=3:attack=5:release=120:makeup=1.6,apad,atrim=0:${duracao},asplit=2[voz][chave]`,
    `[${n}:a]volume=${rot.musica?.volume ?? 0.42}[mus]`,
    `[mus][chave]sidechaincompress=threshold=0.04:ratio=6:attack=20:release=350[musduck]`,
    `[${n + 1}:a]volume=0.9[fx]`,
    `[voz][musduck][fx]amix=inputs=3:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]`,
  );
  const final = join(SAIDA, `${id}.mp4`);
  roda("ffmpeg", ["-y", "-loglevel", "error", ...entradas, "-filter_complex", filtros.join(";"),
    "-map", `${n + 2}:v`, "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", "-shortest", final]);

  // 7) legenda .srt (para quem quiser subir junto) e texto de publicação
  const srt = (s) => new Date(s * 1000).toISOString().slice(11, 23).replace(".", ",");
  const blocos = [];
  for (let i = 0; i < legendas.length; i += 4) {
    const g = legendas.slice(i, i + 4);
    blocos.push(`${blocos.length + 1}\n${srt(g[0].ini)} --> ${srt(g[g.length - 1].fim)}\n${g.map((w) => w.p).join(" ")}\n`);
  }
  writeFileSync(join(SAIDA, `${id}.srt`), blocos.join("\n"));
  if (rot.publicacao) writeFileSync(join(SAIDA, `${id}-legenda-post.txt`), rot.publicacao + "\n");
  log(`  ✔ ${final}`);
}

await navegador.close();
servidor.close();
