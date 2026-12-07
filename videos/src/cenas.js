/* Motor de animação determinístico: tudo é função do tempo t (em segundos).
   O gerador chama window.montar(dados) uma vez e window.quadro(t) para cada quadro. */
(() => {
  "use strict";

  // ---------- utilidades ----------
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const easeOut = (k) => 1 - Math.pow(1 - clamp(k), 3);
  const easeInOut = (k) => { k = clamp(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
  // mola: 0 -> 1 com leve "passada" (overshoot)
  const mola = (u, freq = 9, amort = 7) => (u <= 0 ? 0 : 1 - Math.exp(-amort * u) * Math.cos(freq * u));
  const tremor = (u, dur = 0.35) => (u <= 0 || u > dur ? 0 : Math.exp(-u / 0.08) * Math.sin(u * 90));
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // Texto com marcações: *destaque* e _itálico elegante_; "\n" quebra linha.
  function textoAnimado(pai, texto) {
    const palavras = [];
    texto.split("\n").forEach((linha, li) => {
      if (li) pai.appendChild(el("br"));
      const re = /\*([^*]+)\*|_([^_]+)_|(\S+)/g;
      let m;
      while ((m = re.exec(linha))) {
        const grupo = m[1] || m[2] || m[3];
        grupo.split(/\s+/).forEach((p) => {
          const span = el("span", "palavra" + (m[1] ? " hl" : "") + (m[2] ? " serif" : ""), esc(p));
          pai.appendChild(span);
          palavras.push(span);
        });
      }
    });
    return palavras;
  }

  function animaPalavras(palavras, u, ini = 0.1, passo = 0.09) {
    palavras.forEach((p, i) => {
      const k = u - ini - i * passo;
      const s = mola(k, 11, 8);
      p.style.opacity = k > 0 ? 1 : 0;
      p.style.transform = `translateY(${(1 - s) * 60}px) scale(${0.4 + 0.6 * s}) rotate(${(1 - s) * (i % 2 ? 6 : -6)}deg)`;
      if (p.classList.contains("hl")) p.style.setProperty("--m", easeOut((k - 0.15) / 0.3));
    });
  }

  const SVG_BRILHO = '<svg viewBox="0 0 34 34"><path d="M17 0c1.5 9 7 15.5 17 17-10 1.5-15.5 8-17 17-1.5-9-7-15.5-17-17C10 15.5 15.5 9 17 0z"/></svg>';

  // ---------- tipos de cena ----------
  const TIPOS = {
    gancho(c) {
      const raiz = el("div");
      const emoji = el("div", "emoji", esc(c.emoji || "✨"));
      Object.assign(emoji.style, { top: "330px", fontSize: "240px", width: "300px", marginLeft: "-150px" });
      const tit = el("div", "titulo");
      tit.style.top = c.emoji === "" ? "520px" : "650px";
      tit.style.fontSize = (c.tamanho || 118) + "px";
      const pals = textoAnimado(tit, c.texto);
      raiz.append(emoji, tit);
      const eventos = [{ t: 0.05, tipo: "pop", ganho: 1.2 }];
      pals.slice(0, 6).forEach((_, i) => i && eventos.push({ t: 0.25 + i * 0.09, tipo: "pop", ganho: 0.5, pan: i % 2 ? 0.3 : -0.3 }));
      return {
        raiz, eventos,
        quadro(u) {
          const s = mola(u - 0.02, 10, 6);
          emoji.style.transform = `translateY(${Math.sin(u * 5) * 14}px) scale(${s}) rotate(${Math.sin(u * 3.2) * 9}deg)`;
          animaPalavras(pals, u, 0.25, 0.09);
        },
      };
    },

    chat(c) {
      const raiz = el("div");
      const tit = el("div", "titulo"); tit.style.top = "215px"; tit.style.fontSize = "80px";
      const pals = textoAnimado(tit, c.titulo || "");
      const chat = el("div", "chat");
      chat.innerHTML = `<div class="chat__topo"><div class="chat__avatar">${esc(c.avatar || "💅")}</div><div><div class="chat__nome">${esc(c.contato || "Cliente")}</div><div class="chat__status">online</div></div></div>`;
      const lista = el("div", "chat__msgs");
      chat.appendChild(lista);
      const n = c.mensagens.length;
      const msgs = c.mensagens.map((m, i) => {
        const b = el("div", `msg msg--${m.de === "voce" ? "voce" : "cliente"}`, `${esc(m.texto)}<small>${esc(m.hora || "")}</small>`);
        lista.appendChild(b);
        return { b, em: m.em ?? 0.35 + i * ((c.dur * 0.62) / n) };
      });
      const selo = c.selo ? el("div", "selo", esc(c.selo)) : null;
      raiz.append(tit, chat);
      if (selo) raiz.appendChild(selo);
      const emSelo = c.seloEm ?? c.dur * 0.75;
      const eventos = msgs.map((m) => ({ t: m.em, tipo: "bolha" }));
      if (selo) eventos.push({ t: emSelo, tipo: "impacto", ganho: 0.8 });
      const status = chat.querySelector(".chat__status");
      return {
        raiz, eventos,
        quadro(u) {
          animaPalavras(pals, u, 0.05, 0.07);
          const e = mola(u, 8, 7);
          chat.style.transform = `translateY(${(1 - e) * 500}px) rotate(${(1 - e) * -6}deg)`;
          msgs.forEach(({ b, em }) => {
            const k = u - em;
            const s = mola(k, 14, 9);
            b.style.display = k > 0 ? "block" : "none";
            b.style.transform = `scale(${s})`;
          });
          status.textContent = u > (c.vistoEm ?? emSelo - 0.6) ? (c.status || "visto por último há 3 horas") : "online";
          if (selo) {
            const k = u - emSelo;
            const s = mola(k, 12, 6);
            selo.style.opacity = k > 0 ? 1 : 0;
            selo.style.transform = `translateX(-50%) scale(${lerp(2.4, 1, s)}) rotate(${lerp(-18, -5, s)}deg)`;
          }
        },
      };
    },

    celular(c) {
      const raiz = el("div");
      const tit = el("div", "titulo"); tit.style.top = "215px"; tit.style.fontSize = "80px";
      const pals = textoAnimado(tit, c.titulo || "");
      const cel = el("div", "celular");
      Object.assign(cel.style, { width: "500px", height: "990px", marginLeft: "-250px", top: "430px" });
      const tela = el("div", "celular__tela");
      const img = el("img"); img.src = c.imagem;
      tela.append(el("div", "celular__ilha"), img);
      cel.appendChild(tela);
      raiz.append(tit, cel);
      const pos = [[40, 640, -1], [600, 860, 1], [30, 1090, -1], [620, 1260, 1]];
      const selos = (c.selos || []).map((s, i) => {
        const x = el("div", "selinho", `<b>✓</b>${esc(s)}`);
        const [l, t] = pos[i % pos.length];
        Object.assign(x.style, { left: l + "px", top: t + "px" });
        raiz.appendChild(x);
        return { x, em: 0.9 + i * ((c.dur - 1.6) / Math.max(1, c.selos.length)), lado: pos[i % pos.length][2] };
      });
      const eventos = selos.map((s, i) => ({ t: s.em, tipo: "pop", pan: s.lado * 0.4 }));
      return {
        raiz, eventos,
        quadro(u) {
          animaPalavras(pals, u, 0.05, 0.07);
          const e = mola(u, 7, 6);
          cel.style.transform = `translateY(${(1 - e) * 900 + Math.sin(u * 2) * 8}px) rotate(${(1 - e) * 12 + Math.sin(u * 1.6) * 1.5}deg)`;
          const alturaTela = 946, alt = img.naturalHeight ? img.naturalHeight * (456 / img.naturalWidth) : alturaTela;
          const maximo = Math.max(0, Math.min(alt - alturaTela, c.rolagem ?? 2600));
          img.style.transform = `translateY(${-easeInOut((u - 0.7) / (c.dur - 1.0)) * maximo}px)`;
          selos.forEach(({ x, em, lado }) => {
            const s = mola(u - em, 12, 7);
            x.style.opacity = u > em ? 1 : 0;
            x.style.transform = `translateX(${(1 - s) * lado * 200}px) scale(${s}) rotate(${lado * -3}deg)`;
          });
        },
      };
    },

    lista(c) {
      const raiz = el("div");
      const tit = el("div", "titulo"); tit.style.top = "230px"; tit.style.fontSize = "84px";
      const pals = textoAnimado(tit, c.titulo || "");
      raiz.appendChild(tit);
      const n = c.itens.length;
      const topo = n > 3 ? 500 : 560, passo = n > 3 ? 205 : 250;
      const itens = c.itens.map((it, i) => {
        const x = el("div", "item", `<div class="item__icone">${esc(it.icone || "✨")}</div><div class="item__texto">${esc(it.texto)}</div><div class="item__ok">✓</div>`);
        x.style.top = topo + i * passo + "px";
        if (n <= 3) { x.style.height = "200px"; }
        raiz.appendChild(x);
        return { x, ok: x.querySelector(".item__ok"), em: it.em ?? 0.45 + i * ((c.dur - 1.0) / n) };
      });
      const eventos = [];
      itens.forEach((it) => eventos.push({ t: it.em, tipo: "whoosh", ganho: 0.5 }, { t: it.em + 0.28, tipo: "check" }));
      return {
        raiz, eventos,
        quadro(u) {
          animaPalavras(pals, u, 0.05, 0.07);
          itens.forEach(({ x, ok, em }, i) => {
            const s = mola(u - em, 9, 7);
            x.style.opacity = u > em ? 1 : 0;
            x.style.transform = `translateX(${(1 - s) * (i % 2 ? -1100 : 1100)}px) rotate(${(1 - s) * 8}deg)`;
            const k = mola(u - em - 0.28, 14, 7);
            ok.style.transform = `scale(${k}) rotate(${(1 - k) * -90}deg)`;
          });
        },
      };
    },

    numero(c) {
      const raiz = el("div");
      const antes = el("div", "numero__rot"); antes.style.top = "360px";
      const pa = textoAnimado(antes, c.antes || "");
      const num = el("div", "numero");
      const depois = el("div", "numero__rot"); depois.style.top = "1040px";
      const pd = textoAnimado(depois, c.depois || "");
      raiz.append(antes, num, depois);
      const contaAte = 0.25 + 0.9;
      return {
        raiz,
        eventos: [{ t: contaAte, tipo: "impacto", ganho: 0.7 }],
        quadro(u) {
          animaPalavras(pa, u, 0.05, 0.08);
          const v = Math.round(easeOut((u - 0.25) / 0.9) * c.valor);
          num.textContent = (c.prefixo || "") + v + (c.sufixo || "");
          const s = u < contaAte ? 0.8 + 0.2 * easeOut((u - 0.25) / 0.9) : 1 + 0.12 * Math.exp(-(u - contaAte) / 0.12) * Math.cos((u - contaAte) * 30);
          num.style.transform = `scale(${s})`;
          num.style.opacity = u > 0.2 ? 1 : 0;
          animaPalavras(pd, u, contaAte + 0.1, 0.08);
        },
      };
    },

    foto(c) {
      const raiz = el("div");
      const tit = el("div", "titulo"); tit.style.top = "200px"; tit.style.fontSize = "80px";
      const pals = textoAnimado(tit, c.titulo || "");
      const f = el("div", "foto");
      const img = el("img"); img.src = c.imagem;
      f.appendChild(img);
      raiz.append(tit, f);
      return {
        raiz, eventos: [],
        quadro(u) {
          animaPalavras(pals, u, 0.05, 0.07);
          const e = mola(u, 7, 7);
          f.style.transform = `translateY(${(1 - e) * 300}px) scale(${0.9 + 0.1 * e}) rotate(${(1 - e) * -4}deg)`;
          const k = u / c.dur;
          img.style.transform = `scale(${1.18 - 0.12 * k}) translate(${lerp(-2, 2, k)}%, ${lerp(2, -2, k)}%)`;
        },
      };
    },

    chamada(c) {
      const raiz = el("div");
      const logo = el("div", "logo", '<img src="../../assets/img/favicon.svg" alt="">');
      const nome = el("div", "nome", "Beleza<em>Pronta</em>");
      const preco = el("div", "preco", `<small>${esc(c.precoRotulo || "a partir de")}</small><strong>${esc(c.preco || "R$ 197")}</strong>`);
      const rodape = el("div", "numero__rot", esc(c.rodape || ""));
      Object.assign(rodape.style, { top: "1092px", fontSize: "40px", fontWeight: 700 });
      const botao = el("div", "botao", esc(c.botao || "Link na bio"));
      const dedo = el("div", "dedo", "👆");
      raiz.append(logo, nome, preco, rodape, botao, dedo);
      return {
        raiz,
        eventos: [{ t: 0.02, tipo: "impacto" }, { t: 0.1, tipo: "ding" }, { t: 0.75, tipo: "pop" }, { t: 1.15, tipo: "pop", ganho: 1.2 }],
        quadro(u) {
          const s = mola(u - 0.05, 8, 5);
          logo.style.transform = `scale(${s}) rotate(${(1 - s) * -200 + Math.sin(u * 2.5) * 3}deg)`;
          const n = mola(u - 0.4, 9, 7);
          nome.style.opacity = u > 0.4 ? 1 : 0;
          nome.style.transform = `translateY(${(1 - n) * 80}px)`;
          const p = mola(u - 0.75, 12, 6);
          preco.style.opacity = u > 0.75 ? 1 : 0;
          preco.style.transform = `translateX(-50%) scale(${p}) rotate(${-4 + Math.sin(u * 3) * 1.5}deg)`;
          rodape.style.opacity = clamp((u - 1.0) / 0.3);
          const b = mola(u - 1.15, 12, 6);
          botao.style.opacity = u > 1.15 ? 1 : 0;
          botao.style.transform = `translateX(-50%) scale(${b * (1 + 0.05 * Math.max(0, Math.sin((u - 1.15) * 7)))})`;
          dedo.style.opacity = u > 1.5 ? 1 : 0;
          dedo.style.transform = `translate(-10%, ${Math.abs(Math.sin((u - 1.5) * 6)) * -40}px)`;
        },
      };
    },
  };

  // ---------- montagem ----------
  let D, cenas, legendaGrupos, choques = [];
  const fundoClaro = el("div", "fundo fundo--claro");
  const bolhas = [], brilhos = [];

  window.montar = (dados) => {
    D = dados;
    document.getElementById("fundo").after(fundoClaro);
    const cores = ["#ff5c9a", "#ffd36e", "#e9c9c3", "#b07bff"];
    const caixa = document.getElementById("bolhas");
    cores.forEach((cor, i) => {
      const b = el("div", "bolha-fundo");
      Object.assign(b.style, { width: "900px", height: "900px", background: `radial-gradient(circle, ${cor} 0%, ${cor}99 25%, ${cor}00 68%)` });
      caixa.appendChild(b);
      bolhas.push({ b, f: 0.25 + i * 0.07, fase: i * 1.7 });
    });
    for (let i = 0; i < 12; i++) {
      const s = el("div", "brilho", SVG_BRILHO);
      Object.assign(s.style, { left: ((i * 397) % 1000) + 20 + "px", top: ((i * 613) % 1700) + 120 + "px" });
      caixa.appendChild(s);
      brilhos.push({ s, fase: i * 0.9, f: 1.2 + (i % 4) * 0.35 });
    }

    const caixaCenas = document.getElementById("cenas");
    const eventos = [];
    cenas = D.cenas.map((c, i) => {
      const obj = TIPOS[c.tipo](c);
      obj.raiz.className = "cena" + (c.fundo === "claro" ? " claro" : "");
      caixaCenas.appendChild(obj.raiz);
      if (i > 0) eventos.push({ t: c.ini, tipo: c.tipo === "chamada" ? "riser" : "whoosh" });
      obj.eventos.forEach((e) => eventos.push({ ...e, t: c.ini + e.t }));
      return { ...obj, c, i };
    });
    choques = eventos.filter((e) => e.tipo === "impacto").map((e) => e.t);

    // legendas: grupos curtos (até 3 palavras / 16 letras), quebrando no fim de frase
    legendaGrupos = [];
    let atual = [];
    const fecha = () => { if (atual.length) legendaGrupos.push(atual); atual = []; };
    D.legendas.forEach((w, i) => {
      const letras = atual.reduce((n, x) => n + x.p.length + 1, 0) + w.p.length;
      const pausa = atual.length && w.ini - atual[atual.length - 1].fim > 0.35;
      if (atual.length >= 3 || letras > 16 || pausa) fecha();
      atual.push(w);
      if (/[.!?…,:]$/.test(w.p)) fecha();
    });
    fecha();
    return eventos.sort((a, b) => a.t - b.t);
  };

  const legenda = () => document.getElementById("legenda");

  window.quadro = (t) => {
    // fundo
    const cenaAtual = cenas.find((x) => t >= x.c.ini && t < x.c.ini + x.c.dur) || cenas[cenas.length - 1];
    const claroAlvo = cenas.map((x) => (x.c.fundo === "claro" ? 1 : 0));
    let claro = claroAlvo[cenaAtual.i];
    const anterior = cenaAtual.i > 0 ? claroAlvo[cenaAtual.i - 1] : claro;
    claro = lerp(anterior, claro, easeOut((t - cenaAtual.c.ini) / 0.3));
    fundoClaro.style.opacity = claro;
    document.body.classList.toggle("claro", claro > 0.5);
    bolhas.forEach(({ b, f, fase }, i) => {
      b.style.transform = `translate(${90 + Math.sin(t * f + fase) * 420 + (i % 2) * 200}px, ${110 + Math.cos(t * f * 0.8 + fase) * 600 + i * 300}px)`;
      b.style.opacity = lerp(0.55, 0.35, claro);
    });
    brilhos.forEach(({ s, fase, f }) => {
      const k = Math.max(0, Math.sin(t * f + fase));
      s.style.transform = `scale(${k * 1.2}) rotate(${t * 40}deg)`;
      s.style.opacity = k * lerp(0.9, 0.6, claro);
    });

    // cenas + transição
    cenas.forEach((x) => {
      const u = t - x.c.ini;
      const ativa = x === cenaAtual;
      x.raiz.style.display = ativa ? "block" : "none";
      if (!ativa) return;
      x.quadro(u);
      const k = easeOut(u / 0.32);
      if (x.i === 0) x.raiz.style.transform = "none";
      else if (x.i % 2) x.raiz.style.transform = `translateX(${(1 - k) * 1080}px) skewX(${(1 - k) * -12}deg)`;
      else x.raiz.style.transform = `scale(${lerp(1.35, 1, k)})`;
      x.raiz.style.filter = k < 1 ? `blur(${(1 - k) * 14}px)` : "none";
      x.raiz.style.opacity = clamp(u / 0.12);
    });

    // tremor de câmera nos impactos
    let sx = 0, sy = 0;
    choques.forEach((ti) => { const v = tremor(t - ti); sx += v * 18; sy += v * 12; });
    document.getElementById("cenas").style.transform = `translate(${sx}px, ${sy}px)`;

    // legenda karaokê
    const L = legenda();
    const ocultar = cenaAtual.c.legenda === false;
    const g = legendaGrupos.findLast((grupo) => grupo[0].ini - 0.05 <= t);
    const fimGrupo = g ? g[g.length - 1].fim + 0.5 : 0;
    if (!g || ocultar || t > fimGrupo) { L.innerHTML = ""; L._g = null; }
    else {
      if (L._g !== g) {
        L.innerHTML = g.map((w) => `<span class="w">${esc(w.p.replace(/[.,!?…:;]+$/, ""))}</span>`).join(" ");
        L._g = g;
      }
      const spans = L.querySelectorAll(".w");
      g.forEach((w, i) => {
        const on = t >= w.ini - 0.03 && (i === g.length - 1 || t < g[i + 1].ini - 0.03);
        spans[i].classList.toggle("on", on);
        const k = t - w.ini;
        const s = k < 0 ? 1 : 1 + 0.18 * Math.exp(-k / 0.09) * Math.cos(k * 25);
        spans[i].style.transform = `scale(${on ? s * 1.06 : 1}) rotate(${on ? -2 : 0}deg)`;
      });
      const entrada = mola(t - g[0].ini + 0.05, 14, 8);
      L.style.transform = `scale(${0.7 + 0.3 * entrada})`;
    }

    document.getElementById("progresso").style.width = (t / D.duracao) * 100 + "%";
  };
})();
