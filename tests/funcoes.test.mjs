// Testes das funções do Cloudflare (backend) com D1/Asaas/RDAP/Resend simulados.
// Uso: node --test tests/funcoes.test.mjs   (ou npm run test:api)

import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { criarD1, ambienteCompleto, instalarFetchFalso, contexto, ORIGEM } from "./simuladores.mjs";
import catalogo, { totalDoPedido, chaveDoPedido } from "../assets/data/catalogo.js";
import * as pedidos from "../functions/api/pedidos/index.js";
import * as pedidoGet from "../functions/api/pedidos/[id]/index.js";
import * as previaApi from "../functions/api/pedidos/[id]/previa.js";
import * as aprovarApi from "../functions/api/pedidos/[id]/aprovar.js";
import * as conviteGet from "../functions/api/convites/[codigo]/index.js";
import * as resgatar from "../functions/api/convites/[codigo]/resgatar.js";
import * as adminConvites from "../functions/api/admin/convites.js";
import * as adminPedidos from "../functions/api/admin/pedidos/index.js";
import * as adminPublicar from "../functions/api/admin/pedidos/[id]/publicar.js";
import * as webhook from "../functions/api/asaas/webhook.js";
import * as dominio from "../functions/api/dominio.js";
import * as status from "../functions/api/status.js";
import * as material from "../functions/api/material.js";
import { lerFoto } from "../functions/_lib/material.js";
import * as publicarAlteracoesApi from "../functions/api/pedidos/[id]/publicar-alteracoes.js";
import * as edicaoApi from "../functions/api/admin/pedidos/[id]/edicao.js";
import * as siteApi from "../functions/api/sites/[slug]/index.js";
import * as siteFoto from "../functions/api/sites/[slug]/foto.js";
import * as novoLinkApi from "../functions/api/admin/pedidos/[id]/novo-link.js";
import * as entrarApi from "../functions/api/entrar.js";
import * as marcarPago from "../functions/api/admin/pedidos/[id]/pago.js";
import * as foto from "../functions/api/material/foto.js";

const novoToken = () => Buffer.from(webcrypto.getRandomValues(new Uint8Array(24))).toString("hex");

function corpoPedido(extra = {}) {
  return {
    token: novoToken(),
    nome: "Ana Teste",
    negocio: "Manicure / nail designer",
    whatsapp: "(85) 99999-1234",
    email: "ana@example.com",
    instagram: "@ana",
    extensao: null,
    dominio: "",
    manutencao: false,
    aceite: true,
    ...extra
  };
}

async function criarPedido(env, corpo, headers = { Origin: ORIGEM, "Content-Type": "application/json" }) {
  const { ctx, terminar } = contexto(env, { url: "/api/pedidos", method: "POST", body: JSON.stringify(corpo), headers });
  const r = await pedidos.onRequestPost(ctx);
  await terminar();
  return { status: r.status, dados: await r.json() };
}

async function enviarWebhook(env, evento, token = env.ASAAS_WEBHOOK_TOKEN) {
  const { ctx, terminar } = contexto(env, {
    url: "/api/asaas/webhook", method: "POST", body: JSON.stringify(evento),
    headers: { "asaas-access-token": token, "Content-Type": "application/json" }
  });
  const r = await webhook.onRequestPost(ctx);
  await terminar();
  return { status: r.status, dados: await r.json() };
}

async function lerPedido(env, id, token) {
  const { ctx } = contexto(env, { url: `/api/pedidos/${id}?t=${token}`, params: { id } });
  const r = await pedidoGet.onRequestGet(ctx);
  return { status: r.status, dados: await r.json() };
}

// ---------- Catálogo ----------

test("catálogo: cada combinação tem link com o mesmo valor do total", () => {
  for (const ext of [null, ".com.br", ".com", "ambos"]) {
    const link = catalogo.links[chaveDoPedido(ext)];
    assert.ok(link && /^https:\/\/www\.asaas\.com\//.test(link.url), "link ausente para " + ext);
    assert.equal(link.valor, totalDoPedido(catalogo, ext), "valor do link diferente do total para " + ext);
  }
  assert.deepEqual(
    [null, ".com.br", ".com", "ambos"].map((e) => totalDoPedido(catalogo, e)),
    [197, 347, 347, 447]
  );
  assert.equal(catalogo.links.manutencao.valor, catalogo.manutencao.preco);
});

// ---------- Pedido antes do pagamento ----------

test("pedido com API do Asaas: grava antes, cria checkout ligado ao pedido e devolve o link", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const { status, dados } = await criarPedido(env, corpoPedido({ extensao: ".com.br", dominio: "Studio Âna" }));
    assert.equal(status, 201);
    assert.match(dados.pedido.id, /^BP-[A-Z0-9]{8}$/);
    assert.equal(dados.pedido.total, 347);
    assert.equal(dados.pedido.status, "aguardando_pagamento");
    assert.equal(dados.pedido.dominio, "studioana");
    assert.equal(dados.pedido.modoPagamento, "api");
    assert.match(dados.pagarUrl, /checkoutSession/);

    const [checkout] = fake.checkouts();
    assert.equal(checkout.json.externalReference, dados.pedido.id);
    assert.deepEqual(checkout.json.billingTypes, catalogo.formasPagamento);
    assert.equal(checkout.json.items.reduce((s, i) => s + i.value * i.quantity, 0), 347);
    assert.ok(checkout.json.callback.successUrl.startsWith(ORIGEM + "/pedido/?id=" + dados.pedido.id));
    assert.equal(checkout.init.headers.access_token, "chave-teste");
    assert.deepEqual(checkout.json.customerData, { name: "Ana Teste", email: "ana@example.com", phone: "85999991234" });

    const linha = await env.DB.prepare("SELECT * FROM pedidos WHERE id = ?").bind(dados.pedido.id).first();
    assert.equal(linha.asaas_checkout_id, "chk-1");
    assert.equal(linha.whatsapp, "85999991234");
    assert.notEqual(linha.token_hash, dados.token, "o token não pode ser gravado puro");

    const [email] = fake.emails();
    assert.match(email.subject, new RegExp(dados.pedido.id));
    assert.match(email.text, /studioana\.com\.br/);
  } finally { fake.restaurar(); }
});

test("pedido repetido (clique duplo) devolve o mesmo pedido, sem novo checkout", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const corpo = corpoPedido();
    const a = await criarPedido(env, corpo);
    const b = await criarPedido(env, corpo);
    assert.equal(a.dados.pedido.id, b.dados.pedido.id);
    assert.equal(b.dados.repetido, true);
    assert.equal(fake.checkouts().length, 1);
  } finally { fake.restaurar(); }
});

test("sem API ou webhook do Asaas: pedido registrado sem cobrança genérica", async () => {
  const fake = instalarFetchFalso();
  try {
    for (const missing of ["ASAAS_API_KEY", "ASAAS_WEBHOOK_TOKEN"]) {
      const env = ambienteCompleto({ [missing]: undefined });
      for (const [ext, total] of [[null, 197], [".com.br", 347], [".com", 347], ["ambos", 447]]) {
        const { status, dados } = await criarPedido(env, corpoPedido({ extensao: ext, dominio: ext ? "anateste" : "" }));
        assert.equal(status, 201, JSON.stringify(dados));
        assert.equal(dados.pedido.modoPagamento, "link");
        assert.equal(dados.pedido.total, total);
        assert.equal(dados.pagarUrl, null);
      }
    }
    assert.equal(fake.checkouts().length, 0);
    assert.match(fake.emails()[0].text, /cobrança no Asaas/);
  } finally { fake.restaurar(); }
});

test("checkout do Asaas falhou: mantém o pedido sem exibir um link genérico", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso({ asaasFalha: true });
  try {
    const { status, dados } = await criarPedido(env, corpoPedido());
    assert.equal(status, 201);
    assert.equal(dados.pedido.modoPagamento, "link");
    assert.equal(dados.pagarUrl, null);
  } finally { fake.restaurar(); }
});

test("domínio já registrado: recusa com mensagem; não cria pedido", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso({ rdap: { "ocupado.com.br": 200 } });
  try {
    const { status, dados } = await criarPedido(env, corpoPedido({ extensao: "ambos", dominio: "ocupado" }));
    assert.equal(status, 409);
    assert.match(dados.campos.dominio, /ocupado\.com\.br/);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM pedidos").first();
    assert.equal(n.n, 0);
  } finally { fake.restaurar(); }
});

test("domínio sem verificação: pedido só do plano, domínio fica para depois", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso({ rdap: { "duvida.com.br": "erro" } });
  try {
    const { status, dados } = await criarPedido(env, corpoPedido({ extensao: ".com.br", dominio: "duvida" }));
    assert.equal(status, 201);
    assert.equal(dados.pedido.total, 197);
    assert.equal(dados.pedido.dominioStatus, "verificacao_solicitada");
    assert.equal(fake.checkouts()[0].json.items.length, 1);
    assert.match(fake.emails()[0].text, /NÃO foi possível verificar/);
  } finally { fake.restaurar(); }
});

test("validações: origem, campos, WhatsApp, aceite e sem banco", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const outraOrigem = await criarPedido(env, corpoPedido(), { Origin: "https://golpe.example", "Content-Type": "application/json" });
    assert.equal(outraOrigem.status, 403);
    const ruim = await criarPedido(env, corpoPedido({ nome: "", whatsapp: "123", aceite: false, email: "x@" }));
    assert.equal(ruim.status, 400);
    assert.deepEqual(Object.keys(ruim.dados.campos).sort(), ["aceite", "email", "nome", "whatsapp"]);
    const semEmail = await criarPedido(env, corpoPedido({ email: "" }));
    assert.match(semEmail.dados.campos.email, /Informe seu e-mail/);
    const semToken = await criarPedido(env, corpoPedido({ token: "abc" }));
    assert.equal(semToken.status, 400);
    const semBanco = await criarPedido({}, corpoPedido());
    assert.equal(semBanco.status, 503);
    assert.equal(semBanco.dados.fallback, true);
  } finally { fake.restaurar(); }
});

// ---------- Webhook ----------

async function pedidoPago(env, fake) {
  const { dados } = await criarPedido(env, corpoPedido({ extensao: ".com", dominio: "anapago" }));
  return dados;
}

test("webhook: token errado ou ausente é recusado; sem token configurado recusa tudo", async () => {
  const env = ambienteCompleto();
  assert.equal((await enviarWebhook(env, { id: "evt_1", event: "CHECKOUT_PAID" }, "errado".repeat(8))).status, 401);
  assert.equal((await enviarWebhook(env, { id: "evt_1", event: "CHECKOUT_PAID" }, "")).status, 401);
  const semToken = ambienteCompleto({ ASAAS_WEBHOOK_TOKEN: undefined });
  assert.equal((await enviarWebhook(semToken, { id: "evt_1", event: "CHECKOUT_PAID" }, "")).status, 503);
});

test("webhook: CHECKOUT_PAID confirma uma vez; reenvio não confirma de novo nem manda outro e-mail", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const dados = await pedidoPago(env, fake);
    const antes = await lerPedido(env, dados.pedido.id, dados.token);
    assert.equal(antes.dados.pedido.status, "aguardando_pagamento");

    const evento = { id: "evt_abc&1", event: "CHECKOUT_PAID", checkout: { id: "chk-1", status: "PAID", externalReference: dados.pedido.id } };
    const emailsAntes = fake.emails().length;
    const r1 = await enviarWebhook(env, evento);
    assert.equal(r1.status, 200);
    assert.equal(r1.dados.resultado, "pago");
    const r2 = await enviarWebhook(env, evento);
    assert.equal(r2.dados.duplicado, true);
    // Outro evento do mesmo pagamento (PAYMENT_RECEIVED) também não repete o aviso
    await enviarWebhook(env, { id: "evt_xyz", event: "PAYMENT_RECEIVED", payment: { id: "pay_1", value: 347, externalReference: dados.pedido.id } });

    const depois = await lerPedido(env, dados.pedido.id, dados.token);
    assert.equal(depois.dados.pedido.status, "pago");
    assert.ok(depois.dados.pedido.pagoEm);
    assert.equal(depois.dados.pedido.linkPagamento, null);
    const confirmacoes = fake.emails().slice(emailsAntes).filter((e) => /Pagamento confirmado/.test(e.subject));
    assert.equal(confirmacoes.length, 1);
    const eventos = await env.DB.prepare("SELECT COUNT(*) AS n FROM webhook_eventos").first();
    assert.equal(eventos.n, 2);
  } finally { fake.restaurar(); }
});

test("webhook: valor diferente ou checkout de outro pedido não confirma e avisa", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const dados = await pedidoPago(env, fake);
    const valor = await enviarWebhook(env, { id: "evt_v", event: "PAYMENT_RECEIVED", payment: { id: "p", value: 1, externalReference: dados.pedido.id } });
    assert.equal(valor.dados.resultado, "valor_divergente");
    const chk = await enviarWebhook(env, { id: "evt_c", event: "CHECKOUT_PAID", checkout: { id: "chk-999", externalReference: dados.pedido.id } });
    assert.equal(chk.dados.resultado, "checkout_divergente");
    assert.equal((await lerPedido(env, dados.pedido.id, dados.token)).dados.pedido.status, "aguardando_pagamento");
    assert.ok(fake.emails().some((e) => /Atenção/.test(e.subject)));
  } finally { fake.restaurar(); }
});

test("webhook: pagamento sem pedido ligado (link fixo) fica registrado e gera aviso", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const r = await enviarWebhook(env, { id: "evt_s", event: "PAYMENT_RECEIVED", payment: { id: "pay_9", value: 197 } });
    assert.equal(r.dados.resultado, "sem_pedido");
    assert.ok(fake.emails().some((e) => /sem_pedido/.test(e.subject)));
  } finally { fake.restaurar(); }
});

test("webhook: checkout expirado e reembolso mudam o status certo", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const a = await pedidoPago(env, fake);
    await enviarWebhook(env, { id: "e1", event: "CHECKOUT_EXPIRED", checkout: { id: "chk-1", externalReference: a.pedido.id } });
    assert.equal((await lerPedido(env, a.pedido.id, a.token)).dados.pedido.status, "expirado");
    await enviarWebhook(env, { id: "e2", event: "CHECKOUT_PAID", checkout: { id: "chk-1", externalReference: a.pedido.id } });
    await enviarWebhook(env, { id: "e3", event: "PAYMENT_REFUNDED", payment: { id: "p", value: 347, externalReference: a.pedido.id } });
    assert.equal((await lerPedido(env, a.pedido.id, a.token)).dados.pedido.status, "reembolsado");
  } finally { fake.restaurar(); }
});

test("acompanhamento: token errado não mostra o pedido", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const dados = await pedidoPago(env, fake);
    assert.equal((await lerPedido(env, dados.pedido.id, novoToken())).status, 404);
    assert.equal((await lerPedido(env, dados.pedido.id, "x")).status, 404);
    const ok = await lerPedido(env, dados.pedido.id, dados.token);
    assert.equal(ok.status, 200);
    assert.equal(ok.dados.pedido.primeiroNome, "Ana");
    assert.equal(ok.dados.pedido.whatsapp, undefined, "WhatsApp não deve aparecer na resposta pública");
  } finally { fake.restaurar(); }
});

// ---------- Domínio ----------

test("consulta de domínio: disponível, registrado, indeterminado e nome inválido", async () => {
  const fake = instalarFetchFalso({ rdap: { "livre.com.br": 404, "livre.com": 404, "tomado.com": 200, "x500.com.br": 500 } });
  try {
    const pergunta = async (q) => {
      const { ctx } = contexto({}, { url: "/api/dominio?" + q });
      const r = await dominio.onRequestGet(ctx);
      return { status: r.status, dados: await r.json() };
    };
    assert.equal((await pergunta("nome=Livre&ext=ambos")).dados.status, "disponivel");
    assert.equal((await pergunta("nome=tomado&ext=.com")).dados.status, "registrado");
    assert.equal((await pergunta("nome=x500&ext=.com.br")).dados.status, "indeterminado");
    assert.equal((await pergunta("nome=-a&ext=.com")).status, 400);
    assert.equal((await pergunta("nome=ok&ext=.net")).status, 400);
    const urls = fake.chamadas.map((c) => c.url);
    assert.ok(urls.includes("https://rdap.registro.br/domain/livre.com.br"));
    assert.ok(urls.includes("https://rdap.verisign.com/com/v1/domain/livre.com"));
  } finally { fake.restaurar(); }
});

// ---------- Status ----------

test("status: mostra só verdadeiro/falso, nunca os segredos", async () => {
  const { ctx } = contexto(ambienteCompleto(), { url: "/api/status" });
  const texto = await (await status.onRequestGet(ctx)).text();
  assert.doesNotMatch(texto, /chave-teste|re_teste|xxxx|tttt|admin-teste/);
  const vazio = await (await status.onRequestGet(contexto({}, { url: "/api/status" }).ctx)).json();
  assert.deepEqual(vazio, { pedidos: false, asaasApi: false, asaasAmbiente: null, webhook: false, email: false, material: false, admin: false });
});

// ---------- Material (fotos no D1) ----------

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 7, 7, 7]);
const BASE_MATERIAL = {
  negocio: "Studio Ana", contato: "ana@example.com", apresentacao: "Unhas com carinho",
  servicos: "Manicure | R$ 35 | 40 min\nEsmaltação em gel - R$ 70", endereco: "Rua X, 10", horarios: "Ter a sáb, 9h às 18h",
  instagram: "@studioana", whatsapp_negocio: "(85) 98888-7777", autorizacao: "sim"
};

async function enviarMaterial(env, campos, fotos = [JPG]) {
  const form = new FormData();
  for (const [k, v] of Object.entries(campos)) {
    if (Array.isArray(v)) v.forEach((x) => form.append(k, x)); else form.set(k, v);
  }
  for (const f of fotos) form.append("fotos", new Blob([f], { type: "image/jpeg" }), "foto.jpg");
  const tmp = new Request(ORIGEM + "/api/material", { method: "POST", body: form });
  const corpo = new Uint8Array(await tmp.arrayBuffer());
  const { ctx } = contexto(env, {
    url: "/api/material", method: "POST", body: corpo,
    headers: { Origin: ORIGEM, "Content-Type": tmp.headers.get("Content-Type"), "Content-Length": String(corpo.length) }
  });
  const r = await material.onRequestPost(ctx);
  return { status: r.status, dados: await r.json() };
}

async function baixar(env, link) {
  const url = new URL(link);
  const { ctx } = contexto(env, { url: url.pathname + url.search });
  return foto.onRequestGet(ctx);
}

test("material: ligado ao pedido, fotos no D1, serviços organizados e link assinado que expira", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const p = await pedidoPago(env, fake);
    const semLink = await enviarMaterial(env, { ...BASE_MATERIAL, pedido: p.pedido.id, t: novoToken() });
    assert.equal(semLink.status, 403);

    const ok = await enviarMaterial(env, { ...BASE_MATERIAL, pedido: p.pedido.id, t: p.token });
    assert.equal(ok.status, 201, JSON.stringify(ok.dados));
    assert.match(ok.dados.protocolo, /^BM-[A-Z0-9]{8}$/);
    assert.equal(ok.dados.etapa, "material_recebido");
    const linha = await env.DB.prepare("SELECT * FROM materiais WHERE protocolo = ?").bind(ok.dados.protocolo).first();
    assert.equal(linha.pedido_id, p.pedido.id);
    const dados = JSON.parse(linha.dados);
    assert.deepEqual(dados.servicos, [{ nome: "Manicure", detalhe: "R$ 35,00 · 40 min" }, { nome: "Esmaltação em gel", detalhe: "R$ 70,00" }]);
    assert.equal(dados.whatsapp, "85988887777");
    assert.equal(dados.instagram, "studioana");

    const email = fake.emails().at(-1);
    assert.match(email.subject, new RegExp(ok.dados.protocolo));
    const link = email.text.match(/https:\/\/\S+\/api\/material\/foto\?\S+/)[0];
    const r = await baixar(env, link);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("Content-Type"), "image/jpeg");
    assert.deepEqual(new Uint8Array(await r.arrayBuffer()), JPG);
    assert.equal((await baixar(env, link.replace(/sig=[a-f0-9]{4}/, "sig=0000"))).status, 404);
    const vencido = new URL(link);
    vencido.searchParams.set("exp", String(Date.now() - 1000));
    assert.equal((await baixar(env, vencido.toString())).status, 404);
  } finally { fake.restaurar(); }
});

test("material: reenvio vem preenchido, mantém só as fotos escolhidas e aceita fotos novas", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const p = await pedidoPago(env, fake);
    const FOTO2 = new Uint8Array([...JPG, 2]);
    const FOTO3 = new Uint8Array([...JPG, 3]);
    const NOVA = new Uint8Array([...JPG, 9]);
    const primeiro = await enviarMaterial(env, { ...BASE_MATERIAL, pedido: p.pedido.id, t: p.token, agenda_dias: ["2", "3", "6", "9"], agenda_abre: "09:00", agenda_fecha: "18:00" }, [JPG, FOTO2, FOTO3]);
    assert.equal(primeiro.status, 201);

    // GET com o link do pedido devolve os dados e as fotos para ajustar
    const consultar = async (t) => {
      const { ctx } = contexto(env, { url: `/api/material?pedido=${p.pedido.id}&t=${t}` });
      return (await material.onRequestGet(ctx)).json();
    };
    assert.equal((await consultar(novoToken())).anterior, undefined);
    const ant = (await consultar(p.token)).anterior;
    assert.equal(ant.negocio, "Studio Ana");
    assert.equal(ant.servicos, "Manicure | R$ 35,00 | 40 min\nEsmaltação em gel | R$ 70,00");
    assert.equal(ant.instagram, "@studioana");
    assert.deepEqual(ant.agenda, { dias: [2, 3, 6], abre: "09:00", fecha: "18:00" });
    assert.equal(ant.fotos.length, 3);
    assert.equal((await baixar(env, ant.fotos[1].url)).status, 200);

    // Tira a foto 2, mantém 1 e 3, adiciona uma nova
    const manter = [ant.fotos[0].chave, ant.fotos[2].chave];
    const segundo = await enviarMaterial(env, { ...BASE_MATERIAL, pedido: p.pedido.id, t: p.token, manter }, [NOVA]);
    assert.equal(segundo.status, 201, JSON.stringify(segundo.dados));
    assert.equal(segundo.dados.fotos, 3);
    // Mantidas não são copiadas (economiza espaço): o envio novo aponta para elas
    const novo = await env.DB.prepare("SELECT fotos FROM materiais WHERE protocolo = ?").bind(segundo.dados.protocolo).first();
    const chaves = JSON.parse(novo.fotos);
    assert.deepEqual(chaves.slice(0, 2), manter);
    const finais = [];
    for (const k of chaves) finais.push(Array.from((await lerFoto(env.DB, k)).bytes).at(-1));
    assert.deepEqual(finais, [7, 3, 9]);
    const novas = await env.DB.prepare("SELECT COUNT(*) AS n FROM material_fotos WHERE protocolo = ?").bind(segundo.dados.protocolo).first();
    assert.equal(novas.n, 1);

    // Foto de outro envio (não o último) ou demais fotos: recusa
    const velha = await enviarMaterial(env, { ...BASE_MATERIAL, pedido: p.pedido.id, t: p.token, manter: [ant.fotos[1].chave] }, []);
    assert.equal(velha.status, 409);
    const atuais = (await consultar(p.token)).anterior.fotos.map((f) => f.chave);
    const demais = await enviarMaterial(env, { ...BASE_MATERIAL, pedido: p.pedido.id, t: p.token, manter: atuais }, Array(10).fill(JPG));
    assert.equal(demais.status, 400);
  } finally { fake.restaurar(); }
});

test("material: só diz 'recebido' depois do e-mail aceito; falha desfaz tudo", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso({ resendFalha: true });
  try {
    assert.equal((await enviarMaterial(env, BASE_MATERIAL, [new TextEncoder().encode("<script>")])).status, 400);
    const falha = await enviarMaterial(env, BASE_MATERIAL);
    assert.equal(falha.status, 502);
    for (const t of ["materiais", "material_fotos"]) {
      const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first();
      assert.equal(n.n, 0, t + " deveria estar vazia");
    }
    const campos = await enviarMaterial(env, { ...BASE_MATERIAL, servicos: "", autorizacao: "" });
    assert.equal(campos.status, 400);
    assert.deepEqual(Object.keys(campos.dados.campos).sort(), ["autorizacao", "servicos"]);
  } finally { fake.restaurar(); }
});

test("material: indisponível sem configuração completa", async () => {
  const { ctx } = contexto({ DB: criarD1() }, { url: "/api/material" });
  assert.deepEqual(await (await material.onRequestGet(ctx)).json(), { ready: false });
});

// ---------- Convite de cortesia ----------

const ADMIN = (env) => ({ Authorization: "Bearer " + env.ADMIN_TOKEN, "Content-Type": "application/json" });

async function chamar(mod, metodo, env, { url, body, headers = {}, params = {} }) {
  const { ctx, terminar } = contexto(env, { url, method: metodo, body: body ? JSON.stringify(body) : undefined, headers, params });
  const r = await mod["onRequest" + metodo[0] + metodo.slice(1).toLowerCase()](ctx);
  await terminar();
  return { status: r.status, dados: await r.json() };
}

async function criarConvite(env, rotulo = "Irmã — piloto") {
  const r = await chamar(adminConvites, "POST", env, { url: "/api/admin/convites", body: { rotulo }, headers: ADMIN(env) });
  assert.equal(r.status, 201, JSON.stringify(r.dados));
  return new URL(r.dados.link).searchParams.get("c");
}

async function usarConvite(env, codigo, extra = {}) {
  return chamar(resgatar, "POST", env, {
    url: `/api/convites/${codigo}/resgatar`, params: { codigo },
    headers: { Origin: ORIGEM, "Content-Type": "application/json" },
    body: { token: novoToken(), modelo: "lash", nome: "Irmã Teste", negocio: "Studio Irmã", whatsapp: "85988887777", ...extra }
  });
}

test("painel: sem senha ou com senha errada não cria convite", async () => {
  const env = ambienteCompleto();
  assert.equal((await chamar(adminConvites, "POST", env, { url: "/api/admin/convites", body: { rotulo: "x" } })).status, 401);
  assert.equal((await chamar(adminConvites, "POST", env, { url: "/api/admin/convites", body: { rotulo: "xx" }, headers: { Authorization: "Bearer errada" } })).status, 401);
  const semToken = ambienteCompleto({ ADMIN_TOKEN: undefined });
  assert.equal((await chamar(adminConvites, "POST", semToken, { url: "/api/admin/convites", body: { rotulo: "xx" }, headers: ADMIN(env) })).status, 503);
});

test("convite: uso único, pedido de cortesia sem cobrança e sem mexer nos preços", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const codigo = await criarConvite(env);
    const linha = await env.DB.prepare("SELECT * FROM convites").first();
    assert.notEqual(linha.codigo_hash, codigo, "o código não pode ser gravado puro");
    assert.equal((await chamar(conviteGet, "GET", env, { url: "/api/convites/" + codigo, params: { codigo } })).dados.valido, true);

    const usado = await usarConvite(env, codigo);
    assert.equal(usado.status, 201, JSON.stringify(usado.dados));
    assert.equal(usado.dados.pedido.tipo, "cortesia");
    assert.equal(usado.dados.pedido.status, "cortesia");
    assert.equal(usado.dados.pedido.total, 0);
    assert.equal(usado.dados.pedido.modelo, "lash");
    assert.equal(usado.dados.pedido.etapa, "material_pendente");
    assert.equal(fake.checkouts().length, 0, "cortesia não gera cobrança");
    assert.ok(fake.emails().some((e) => /Convite usado/.test(e.subject)));

    // Segundo uso (outra pessoa/aparelho) é recusado
    const segundo = await usarConvite(env, codigo);
    assert.equal(segundo.status, 409);
    assert.equal((await chamar(conviteGet, "GET", env, { url: "/api/convites/" + codigo, params: { codigo } })).dados.motivo, "usado");
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM pedidos").first();
    assert.equal(n.n, 1);
    assert.equal(catalogo.plano.preco, 197, "preço público não muda");
  } finally { fake.restaurar(); }
});

test("convite: mesmo aparelho repetindo recebe o mesmo pedido; usos simultâneos criam um só", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const codigo = await criarConvite(env);
    const token = novoToken();
    const a = await usarConvite(env, codigo, { token });
    const b = await usarConvite(env, codigo, { token });
    assert.equal(b.status, 200);
    assert.equal(a.dados.pedido.id, b.dados.pedido.id);

    const outro = await criarConvite(env, "Outro");
    const corrida = await Promise.all([usarConvite(env, outro), usarConvite(env, outro), usarConvite(env, outro)]);
    assert.equal(corrida.filter((r) => r.status === 201).length, 1);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM pedidos").first();
    assert.equal(n.n, 2);
  } finally { fake.restaurar(); }
});

test("convite: código inválido, inexistente ou vencido", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    assert.equal((await usarConvite(env, "abc")).status, 404);
    assert.equal((await usarConvite(env, "0".repeat(32))).status, 404);
    const codigo = await criarConvite(env);
    await env.DB.prepare("UPDATE convites SET expira_em = ?").bind("2000-01-01T00:00:00.000Z").run();
    assert.equal((await usarConvite(env, codigo)).status, 410);
    const ruim = await usarConvite(env, await criarConvite(env), { modelo: "outro", whatsapp: "1" });
    assert.equal(ruim.status, 400);
    assert.deepEqual(Object.keys(ruim.dados.campos).sort(), ["modelo", "whatsapp"]);
  } finally { fake.restaurar(); }
});

test("piloto completo: convite → material → prévia → aprovar → aguardando publicação → publicado", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const usado = await usarConvite(env, await criarConvite(env));
    const { id } = usado.dados.pedido;
    const t = usado.dados.token;
    const ver = () => chamar(pedidoGet, "GET", env, { url: `/api/pedidos/${id}?t=${t}`, params: { id } });
    const previa = () => chamar(previaApi, "GET", env, { url: `/api/pedidos/${id}/previa?t=${t}`, params: { id } });
    const aprovar = () => chamar(aprovarApi, "POST", env, { url: `/api/pedidos/${id}/aprovar`, params: { id }, body: { t }, headers: { Origin: ORIGEM, "Content-Type": "application/json" } });

    assert.equal((await previa()).dados.semMaterial, true);
    assert.equal((await aprovar()).status, 409, "não aprova sem material");

    const mat = await enviarMaterial(env, { ...BASE_MATERIAL, pedido: id, t }, [JPG, JPG]);
    assert.equal(mat.status, 201);
    const pv = await previa();
    assert.equal(pv.dados.pedido.modelo, "lash");
    assert.equal(pv.dados.material.negocio, "Studio Ana");
    assert.equal(pv.dados.material.servicos.length, 2);
    assert.equal(pv.dados.fotos.length, 2);
    assert.equal(pv.dados.material.observacoes, undefined, "observações internas não aparecem na prévia");
    assert.equal((await baixar(env, pv.dados.fotos[0])).status, 200);
    assert.equal((await ver()).dados.pedido.materiais, 1);

    // Publicar antes da aprovação é recusado
    const cedo = await chamar(adminPublicar, "POST", env, { url: `/api/admin/pedidos/${id}/publicar`, params: { id }, body: { url: "https://studio.pages.dev" }, headers: ADMIN(env) });
    assert.equal(cedo.status, 409);

    const ok = await aprovar();
    assert.equal(ok.status, 200);
    assert.equal(ok.dados.pedido.etapa, "aprovado");
    assert.equal((await aprovar()).dados.jaAprovado, true, "aprovar de novo não muda nada");
    assert.equal(fake.emails().filter((e) => /Prévia aprovada/.test(e.subject)).length, 1);

    const lista = await chamar(adminPedidos, "GET", env, { url: "/api/admin/pedidos", headers: ADMIN(env) });
    assert.equal(lista.dados.pedidos[0].etapa, "aprovado");
    assert.equal(lista.dados.pedidos[0].materiais, 1);

    assert.equal((await chamar(adminPublicar, "POST", env, { url: `/api/admin/pedidos/${id}/publicar`, params: { id }, body: { url: "http://x" }, headers: ADMIN(env) })).status, 400);
    const pub = await chamar(adminPublicar, "POST", env, { url: `/api/admin/pedidos/${id}/publicar`, params: { id }, body: { url: "https://studio-irma.pages.dev/" }, headers: ADMIN(env) });
    assert.equal(pub.status, 200);
    const final = (await ver()).dados.pedido;
    assert.equal(final.etapa, "publicado");
    assert.equal(final.urlPublicada, "https://studio-irma.pages.dev/");
  } finally { fake.restaurar(); }
});

test("venda: aprovação da prévia só depois do pagamento confirmado", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const p = await pedidoPago(env, fake);
    await enviarMaterial(env, { ...BASE_MATERIAL, pedido: p.pedido.id, t: p.token });
    const aprovar = () => chamar(aprovarApi, "POST", env, { url: `/api/pedidos/${p.pedido.id}/aprovar`, params: { id: p.pedido.id }, body: { t: p.token }, headers: { Origin: ORIGEM, "Content-Type": "application/json" } });
    assert.equal((await aprovar()).status, 409);
    await enviarWebhook(env, { id: "evt_ap", event: "CHECKOUT_PAID", checkout: { id: "chk-1", externalReference: p.pedido.id } });
    assert.equal((await aprovar()).status, 200);
  } finally { fake.restaurar(); }
});

test("sem LINK_SECRET: segredo dos links vem do ADMIN_TOKEN e as fotos abrem", async () => {
  const env = ambienteCompleto({ LINK_SECRET: undefined });
  const fake = instalarFetchFalso();
  try {
    const { ctx } = contexto(env, { url: "/api/material" });
    assert.deepEqual(await (await material.onRequestGet(ctx)).json(), { ready: true });
    const ok = await enviarMaterial(env, BASE_MATERIAL);
    assert.equal(ok.status, 201);
    const link = fake.emails().at(-1).text.match(/https:\/\/\S+\/api\/material\/foto\?\S+/)[0];
    assert.equal((await baixar(env, link)).status, 200);
    const outroAdmin = { ...env, ADMIN_TOKEN: "outra-senha-de-admin-123456" };
    assert.equal((await baixar(outroAdmin, link)).status, 404, "trocar o ADMIN_TOKEN invalida os links");
  } finally { fake.restaurar(); }
});

test("painel: marcar como pago manualmente libera a aprovação; exige senha e não vale para cortesia", async () => {
  const env = ambienteCompleto();
  delete env.ASAAS_API_KEY; delete env.ASAAS_WEBHOOK_TOKEN;
  const fake = instalarFetchFalso();
  try {
    const token = novoToken();
    const { ctx } = contexto(env, { url: "/api/pedidos", method: "POST", body: JSON.stringify({ token, nome: "Cliente", negocio: "Manicure", whatsapp: "85988887777", email: "cliente@example.com", aceite: true }), headers: { Origin: ORIGEM, "Content-Type": "application/json" } });
    const criado = await (await pedidos.onRequestPost(ctx)).json();
    const id = criado.pedido.id;
    const chamar = async (senha) => {
      const c = contexto(env, { url: `/api/admin/pedidos/${id}/pago`, method: "POST", body: "{}", headers: senha ? { Authorization: "Bearer " + senha } : {} }).ctx;
      c.params = { id };
      const r = await marcarPago.onRequestPost(c);
      return { status: r.status, dados: await r.json() };
    };
    assert.equal((await chamar()).status, 401);
    assert.equal((await chamar("senha-errada-com-mais-de-20")).status, 401);
    const ok = await chamar(env.ADMIN_TOKEN);
    assert.equal(ok.status, 200, JSON.stringify(ok.dados));
    assert.equal(ok.dados.pedido.status, "pago");
    const linha = await env.DB.prepare("SELECT status, pago_em FROM pedidos WHERE id = ?").bind(id).first();
    assert.equal(linha.status, "pago");
    assert.ok(linha.pago_em);
    assert.equal((await chamar(env.ADMIN_TOKEN)).dados.jaPago, true);
  } finally { fake.restaurar(); }
});

test("site publicado: endereço automático, edição só com manutenção e 'Publicar alterações'", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const usado = await usarConvite(env, await criarConvite(env));
    const { id } = usado.dados.pedido;
    const t = usado.dados.token;
    const JSONH = { Origin: ORIGEM, "Content-Type": "application/json" };
    const ver = async () => (await chamar(pedidoGet, "GET", env, { url: `/api/pedidos/${id}?t=${t}`, params: { id } })).dados.pedido;
    const publicarAlt = () => chamar(publicarAlteracoesApi, "POST", env, { url: `/api/pedidos/${id}/publicar-alteracoes`, params: { id }, body: { t }, headers: JSONH });
    const site = (slug) => chamar(siteApi, "GET", env, { url: `/api/sites/${slug}`, params: { slug } });

    const m1 = await enviarMaterial(env, { ...BASE_MATERIAL, negocio: "Estúdio Nay Linhares", pedido: id, t }, [JPG]);
    assert.equal(m1.status, 201);
    assert.equal((await publicarAlt()).status, 409, "antes de aprovar não publica alterações");
    await chamar(aprovarApi, "POST", env, { url: `/api/pedidos/${id}/aprovar`, params: { id }, body: { t }, headers: JSONH });
    assert.equal((await ver()).materialPublicado, m1.dados.protocolo);

    // Publicar sem endereço: cria /s/<nome-do-negocio>
    const pub = await chamar(adminPublicar, "POST", env, { url: `/api/admin/pedidos/${id}/publicar`, params: { id }, body: {}, headers: ADMIN(env) });
    assert.equal(pub.status, 200, JSON.stringify(pub.dados));
    assert.match(pub.dados.pedido.urlPublicada, /\/s\/estudio-nay-linhares$/);
    const s1 = await site("estudio-nay-linhares");
    assert.equal(s1.status, 200);
    assert.equal(s1.dados.material.negocio, "Estúdio Nay Linhares");
    assert.equal(s1.dados.material.observacoes, undefined);
    const fotoUrl = new URL(s1.dados.fotos[0]);
    const f = await siteFoto.onRequestGet(contexto(env, { url: fotoUrl.pathname + fotoUrl.search, params: { slug: "estudio-nay-linhares" } }).ctx);
    assert.equal(f.status, 200);
    assert.equal((await site("nao-existe")).status, 404);

    // Publicado e sem manutenção: edição bloqueada
    let p = await ver();
    assert.equal(p.podeEditar, false);
    assert.equal((await enviarMaterial(env, { ...BASE_MATERIAL, negocio: "Novo nome", pedido: id, t }, [JPG])).status, 403);

    // Mensalidade paga: painel libera 30 dias
    const lib = await chamar(edicaoApi, "POST", env, { url: `/api/admin/pedidos/${id}/edicao`, params: { id }, body: { dias: 30 }, headers: ADMIN(env) });
    assert.equal(lib.status, 200);
    assert.equal(lib.dados.pedido.podeEditar, true);

    // Edita: o site no ar só muda depois de "Publicar alterações"
    const m2 = await enviarMaterial(env, { ...BASE_MATERIAL, negocio: "Novo nome", pedido: id, t }, [JPG]);
    assert.equal(m2.status, 201);
    assert.equal((await site("estudio-nay-linhares")).dados.material.negocio, "Estúdio Nay Linhares");
    const alt = await publicarAlt();
    assert.equal(alt.status, 200);
    assert.equal(alt.dados.pedido.materialPublicado, m2.dados.protocolo);
    assert.equal((await site("estudio-nay-linhares")).dados.material.negocio, "Novo nome");
    assert.equal((await publicarAlt()).dados.semMudancas, true);
    assert.ok(fake.emails().some((e) => /Site atualizado pela cliente/.test(e.subject)));

    // Encerrar a edição volta a bloquear
    await chamar(edicaoApi, "POST", env, { url: `/api/admin/pedidos/${id}/edicao`, params: { id }, body: { dias: 0 }, headers: ADMIN(env) });
    assert.equal((await ver()).podeEditar, false);
    assert.equal((await publicarAlt()).status, 403);
  } finally { fake.restaurar(); }
});

test("painel: novo link do pedido substitui o antigo", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const usado = await usarConvite(env, await criarConvite(env));
    const { id } = usado.dados.pedido;
    const velho = usado.dados.token;
    assert.equal((await chamar(novoLinkApi, "POST", env, { url: `/api/admin/pedidos/${id}/novo-link`, params: { id }, body: {} })).status, 401);
    const r = await chamar(novoLinkApi, "POST", env, { url: `/api/admin/pedidos/${id}/novo-link`, params: { id }, body: {}, headers: ADMIN(env) });
    assert.equal(r.status, 200);
    const novo = new URL(r.dados.link).searchParams.get("t");
    assert.match(novo, /^[a-f0-9]{48}$/);
    const ver = (t) => chamar(pedidoGet, "GET", env, { url: `/api/pedidos/${id}?t=${t}`, params: { id } });
    assert.equal((await ver(novo)).status, 200);
    assert.notEqual((await ver(velho)).status, 200);
  } finally { fake.restaurar(); }
});

test("e-mail para a cliente: só com remetente de domínio próprio; leva o link do pedido", async () => {
  const fake = instalarFetchFalso();
  try {
    const corpo = { token: novoToken(), nome: "Ana Souza", negocio: "Manicure", whatsapp: "85988887777", email: "ana@example.com", aceite: true };
    const pedir = async (env, c) => {
      const { ctx, terminar } = contexto(env, { url: "/api/pedidos", method: "POST", body: JSON.stringify(c), headers: { Origin: ORIGEM, "Content-Type": "application/json" } });
      const r = await pedidos.onRequestPost(ctx); await terminar(); return r.json();
    };
    // Sem domínio próprio (onboarding@resend.dev): nada vai para a cliente
    await pedir(ambienteCompleto(), corpo);
    assert.equal(fake.emails().filter((e) => (e.to || []).includes("ana@example.com")).length, 0);
    // Com domínio próprio: a cliente recebe o link do pedido
    const env = { ...ambienteCompleto(), AVISO_EMAIL_DE: "BelezaPronta <contato@belezapronta.com.br>" };
    const d = await pedir(env, { ...corpo, token: novoToken() });
    const paraAna = fake.emails().filter((e) => (e.to || []).includes("ana@example.com"));
    assert.equal(paraAna.length, 1);
    assert.ok(paraAna[0].text.includes(`/pedido/?id=${d.pedido.id}&t=`));
  } finally { fake.restaurar(); }
});

test("entrar: link de acesso por e-mail, sem revelar se o e-mail existe e com limite", async () => {
  const fake = instalarFetchFalso();
  try {
    const env = { ...ambienteCompleto(), AVISO_EMAIL_DE: "BelezaPronta <contato@belezapronta.com.br>" };
    const usado = await usarConvite(env, await criarConvite(env));
    const { id } = usado.dados.pedido;
    await env.DB.prepare("UPDATE pedidos SET email = 'Nay@Example.com' WHERE id = ?").bind(id).run();
    const entrar = (email) => chamar(entrarApi, "POST", env, { url: "/api/entrar", body: { email }, headers: { Origin: ORIGEM, "Content-Type": "application/json" } });

    assert.equal((await entrar("errado")).status, 400);
    const antes = fake.emails().length;
    const nada = await entrar("ninguem@example.com");
    assert.equal(nada.status, 200);
    assert.equal(fake.emails().length, antes, "e-mail desconhecido não recebe nada");

    const ok = await entrar("nay@example.com");
    assert.equal(ok.dados.mensagem, nada.dados.mensagem, "mesma resposta nos dois casos");
    const msg = fake.emails().at(-1);
    assert.deepEqual(msg.to, ["nay@example.com"]);
    const t = msg.text.match(/t=([a-f0-9]{48})/)[1];
    const ver = (tk) => chamar(pedidoGet, "GET", env, { url: `/api/pedidos/${id}?t=${tk}`, params: { id } });
    assert.equal((await ver(t)).status, 200, "link do e-mail entra no pedido");
    assert.equal((await ver(usado.dados.token)).status, 200, "link original continua valendo");

    await entrar("nay@example.com"); await entrar("nay@example.com");
    const n = fake.emails().length;
    await entrar("nay@example.com");
    assert.equal(fake.emails().length, n, "mais de 3 por hora: não envia");
  } finally { fake.restaurar(); }
});

test("serviços: entende 'Clássico / 110,00' e padroniza o preço", async () => {
  const { lerServicos } = await import("../functions/_lib/material.js");
  assert.deepEqual(lerServicos("Cílios\nClássico / 110,00\nVolume Brasileiro / 130.00\nMão/pé | 50"), [
    { nome: "Cílios", detalhe: "" },
    { nome: "Clássico", detalhe: "R$ 110,00" },
    { nome: "Volume Brasileiro", detalhe: "R$ 130,00" },
    { nome: "Mão/pé", detalhe: "R$ 50,00" }
  ]);
  assert.deepEqual(lerServicos("Cílios - Clássico | R$ 110 | 2h\nDesign - R$ 30"), [
    { nome: "Cílios - Clássico", detalhe: "R$ 110,00 · 2h" },
    { nome: "Design", detalhe: "R$ 30,00" }
  ]);
});

test("serviços com foto: escolhe foto mantida ou nova e a prévia recebe a posição certa", async () => {
  const env = ambienteCompleto();
  const fake = instalarFetchFalso();
  try {
    const p = await pedidoPago(env, fake);
    const base = { ...BASE_MATERIAL, pedido: p.pedido.id, t: p.token };
    const a = await enviarMaterial(env, base, [JPG, JPG]);
    const { ctx } = contexto(env, { url: `/api/material?pedido=${p.pedido.id}&t=${p.token}` });
    const ant = (await (await material.onRequestGet(ctx)).json()).anterior;
    // Mantém só a 2ª foto antiga + 1 nova; serviço 1 usa a nova, serviço 2 usa a antiga
    const b = await enviarMaterial(env, { ...base, manter: [ant.fotos[1].chave], servicos_fotos: JSON.stringify(["nova:0", ant.fotos[1].chave]) }, [JPG]);
    assert.equal(b.status, 201, JSON.stringify(b.dados));
    const linha = await env.DB.prepare("SELECT dados FROM materiais WHERE protocolo = ?").bind(b.dados.protocolo).first();
    const servicos = JSON.parse(linha.dados).servicos;
    assert.equal(servicos[0].foto, 2, "nova vem depois das mantidas");
    assert.equal(servicos[1].foto, 1);
    const { ctx: c2 } = contexto(env, { url: `/api/material?pedido=${p.pedido.id}&t=${p.token}` });
    const de = (await (await material.onRequestGet(c2)).json()).anterior;
    assert.deepEqual(de.servicosFotos, [`${b.dados.protocolo}/1`, ant.fotos[1].chave]);
    assert.ok(a.status === 201);
  } finally { fake.restaurar(); }
});
