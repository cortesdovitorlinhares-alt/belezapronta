# Configuração (Cloudflare, Resend, Asaas)

Ordem: **primeiro o que o piloto da sua irmã precisa (seção 1)**. O resto é só para cobrar clientes.

Para ver o que já está ligado, abra `/api/status` na prévia (só mostra verdadeiro/falso).

| Parte | Precisa de | Para o piloto? |
| --- | --- | --- |
| Convite, pedido, prévia e aprovação | D1 (`DB`) + `ADMIN_TOKEN` | **Sim** |
| Envio de fotos e aviso no Gmail com protocolo | D1 + Resend + `LINK_SECRET` | **Sim** |
| Consulta de domínio (contratação paga) | nada (RDAP público) | Não |
| Cobrança ligada ao pedido + confirmação automática | Asaas API + webhook | Não |

> As fotos ficam no próprio D1 (reduzidas no celular antes do envio). **Não é preciso R2**, que pede cartão cadastrado.

Links do painel (sua conta Cloudflare `110cfc1f…`):
- D1: https://dash.cloudflare.com/110cfc1f5532a9079152acc3ce83cbc5/workers/d1
- Projeto belezapronta: https://dash.cloudflare.com/110cfc1f5532a9079152acc3ce83cbc5/pages/view/belezapronta

---

## 1. Piloto (sem cobrança)

### 1.1 Banco D1
1. Abra o link do **D1** acima → toque em **Create** (ou *Create database*) → nome `belezapronta` → **Create**.
2. No banco criado, toque em **Console**. Cole **todo** o arquivo `migrations/0001_inicial.sql` → **Execute**. Depois cole `migrations/0002_piloto.sql` → **Execute**. (Uma vez cada, nessa ordem.)
3. Abra o **projeto belezapronta** → aba **Settings** → **Bindings** → **+ Add** → **D1 database** → *Variable name* **`DB`** → banco `belezapronta` → **Save**. Faça isso para **Preview** (e depois para **Production**, quando for publicar).

### 1.2 Resend (e-mail de aviso)
1. Crie a conta em https://resend.com/signup **com o seu Gmail comercial** (o que deve receber os avisos).
2. Abra https://resend.com/api-keys → **Create API Key** → permissão *Sending access* → copie a chave (ela aparece uma vez).
3. **Remetente:** sem domínio próprio verificado, use `BelezaPronta <onboarding@resend.dev>`. Esse remetente só entrega para o **e-mail da conta do Resend** — por isso a conta precisa ser do seu Gmail. Ter um Gmail não verifica nada: para usar outro remetente (ex.: `avisos@seudominio.com.br`) é preciso um domínio próprio verificado em https://resend.com/domains.

### 1.3 Variáveis e segredos
Projeto belezapronta → **Settings** → **Variables and Secrets** → **+ Add** (ambiente **Preview**; depois repita em **Production**). Cole os valores **direto no Cloudflare** — nunca no chat nem no GitHub. Use o tipo **Secret** nos marcados com 🔒.

| Nome | Valor |
| --- | --- |
| `RESEND_API_KEY` 🔒 | A chave do passo 1.2 |
| `AVISO_EMAIL_DE` | Já está no `wrangler.toml` (`BelezaPronta <onboarding@resend.dev>`); não precisa cadastrar |
| `AVISO_EMAIL_PARA` | Seu Gmail comercial (o mesmo da conta do Resend) |
| `LINK_SECRET` 🔒 | **Opcional.** Sem ele, o segredo dos links das fotos é gerado a partir do `ADMIN_TOKEN` (trocar o `ADMIN_TOKEN` invalida links já enviados). |
| `ADMIN_TOKEN` 🔒 | Outra senha com **20+ caracteres**. É a senha do painel `/admin/`. Guarde no gerenciador. |

Depois de salvar, **faça um novo deploy da prévia**: projeto → **Deployments** → no deploy da branch `piloto/convite`, menu **⋯** → **Retry deployment**.

### 1.4 Conferir
Abra `https://piloto-convite.belezapronta.pages.dev/api/status`. Deve mostrar `"pedidos":true`, `"email":true`, `"material":true`, `"admin":true`.

---

## 2. Para cobrar clientes (não bloqueia o piloto)

### 2.1 Pix nos links do Asaas
Hoje: R$ 197 e R$ 447 aceitam **só cartão**; R$ 347 e a manutenção aceitam **cartão e boleto**. Nenhum tem Pix.
1. No Asaas, cadastre uma **chave Pix** (menu **Pix** → **Minhas chaves** / *Cadastrar chave*).
2. Edite cada link (**Cobranças → Links de pagamento** → link → **Editar**) → **Formas de pagamento** → marque **Pix** → salvar. Na manutenção, deixe **só cartão**.
3. Me avise: eu acrescento `"PIX"` no catálogo e o site passa a dizer "Pix ou cartão".

Renomeie também: R$ 347 → `BelezaPronta – Plano + Domínio próprio`; R$ 447 → `BelezaPronta – Plano + Domínios .com.br e .com`.

### 2.2 Sem a API (cobrança manual identificada)
Enquanto a API não estiver ligada, o pedido fica registrado e **o site não mostra botão de pagamento**. Você recebe o e-mail do pedido e cria a cobrança no Asaas (**Cobranças → Nova cobrança**), com o número **BP-…** na descrição, e manda o link pelo WhatsApp. Os links fixos antigos não são mais oferecidos (só a assinatura da manutenção é enviada pela equipe).

### 2.3 API e webhook (sandbox primeiro)
1. Crie conta em https://sandbox.asaas.com → **Integrações → Chaves de API** → gerar → cole em `ASAAS_API_KEY` 🔒 (Preview) e crie `ASAAS_AMBIENTE` = `sandbox`.
2. **Integrações → Webhooks → Criar**: URL `https://piloto-convite.belezapronta.pages.dev/api/asaas/webhook`; token = uma senha de 40+ caracteres (a mesma em `ASAAS_WEBHOOK_TOKEN` 🔒); eventos `CHECKOUT_PAID`, `CHECKOUT_EXPIRED`, `CHECKOUT_CANCELED`, `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_REFUNDED`.
3. Faça um pedido na prévia e pague com o cartão de teste do sandbox: a página do pedido deve mostrar **Pagamento confirmado** sozinha.
4. Só depois repita com a chave de produção (`ASAAS_AMBIENTE` = `producao`) nas variáveis de **Production**.

### 2.4 (Opcional) Login extra para ver fotos
**Zero Trust → Access → Applications → Self-hosted**, caminho `/api/material/foto`, política *Allow* para o seu Gmail. Os links já são assinados e vencem; isto é uma camada a mais.
