# Configuração (Cloudflare, Asaas, Resend)

Ordem recomendada: **prévia primeiro, com o Asaas em sandbox**. Só depois produção.

Sem nada configurado, o site já funciona no **modo simples**: pedido com protocolo gerado no navegador e envio pelo WhatsApp. A equipe emite uma cobrança identificada no Asaas depois de receber os dados. Cada item abaixo liga uma parte do **modo completo**.

| O que liga | Precisa de |
| --- | --- |
| Pedido registrado antes do pagamento e página `/pedido/` | D1 (`DB`) |
| Aviso de pedido novo no seu Gmail | Resend (`RESEND_API_KEY`, `AVISO_EMAIL_DE`, `AVISO_EMAIL_PARA`) |
| Cobrança ligada ao pedido + "Pagamento confirmado" automático | Asaas API (`ASAAS_API_KEY`, `ASAAS_AMBIENTE`) + webhook (`ASAAS_WEBHOOK_TOKEN`) |
| Envio de fotos e dados pelo site | R2 (`MATERIAL_BUCKET`) + Resend + `LINK_SECRET` |
| Consulta de domínio | nada (usa o RDAP público) |

Para conferir o que está ativo, abra `/api/status` na prévia ou na produção (só mostra verdadeiro/falso).

---

## 1. Cloudflare

No painel: **Workers & Pages → belezapronta → Settings**. Cada variável e cada binding pode ser diferente em **Preview** e **Production**. Depois de mudar, faça um novo deploy (envie um commit ou use *Retry deployment*).

### 1.1 Banco D1 (pedidos)
1. **Storage & Databases → D1 → Create**. Nome: `belezapronta-previa` (e depois `belezapronta` para produção).
2. Abra o banco → **Console** → cole todo o arquivo `schema.sql` → **Execute**.
3. No projeto Pages → **Settings → Bindings → Add → D1 database**. Nome da variável: **`DB`**. Escolha o banco certo para Preview e para Production.

### 1.2 R2 (fotos das clientes)
1. **R2 → Create bucket**: `belezapronta-material`. **Não** ative acesso público (deixe *Public access* desligado).
2. Em **Settings → Object lifecycle rules**, crie uma regra para apagar objetos após **30 dias** (as fotos ficam guardadas por você antes disso).
3. No projeto Pages → **Bindings → Add → R2 bucket**. Nome: **`MATERIAL_BUCKET`**.

### 1.3 Variáveis e segredos
Em **Settings → Variables and Secrets** (use o tipo *Secret* para os marcados com 🔒):

| Nome | Valor |
| --- | --- |
| `ASAAS_API_KEY` 🔒 | Chave de API do Asaas (sandbox na prévia, produção na produção) |
| `ASAAS_AMBIENTE` | `sandbox` na prévia; `producao` na produção |
| `ASAAS_WEBHOOK_TOKEN` 🔒 | Senha aleatória de 40+ caracteres (gere num gerenciador de senhas). **Não** use a chave de API. |
| `RESEND_API_KEY` 🔒 | Chave do Resend |
| `AVISO_EMAIL_DE` | `BelezaPronta <onboarding@resend.dev>` (até ter domínio próprio) |
| `AVISO_EMAIL_PARA` | Seu Gmail comercial (o mesmo da conta do Resend) |
| `LINK_SECRET` 🔒 | Outra senha aleatória de 40+ caracteres (assina os links das fotos) |

### 1.4 (Opcional) Proteger os links das fotos com login
Os links das fotos já são assinados e vencem em 14 dias. Para exigir também login com o seu e-mail: **Zero Trust → Access → Applications → Add → Self-hosted**, domínio `belezapronta.pages.dev`, caminho `/api/material/foto`, política *Allow* para o seu Gmail.

---

## 2. Asaas

### 2.1 Pix
Hoje os links aceitam **só cartão** (R$ 197 e R$ 447) ou **cartão e boleto** (R$ 347 e manutenção). Para ligar o Pix:
1. Com a conta aprovada, cadastre uma **chave Pix** no Asaas (menu **Pix → Minhas chaves**).
2. Edite **cada link de pagamento** → **Formas de pagamento** → marque **Pix** → salve. Na manutenção, deixe **só cartão** (para a cobrança mensal sair sozinha).
3. Teste um link e veja se o QR Code aparece.
4. Só então acrescente `"PIX"` em `formasPagamento` no `assets/data/catalogo.js`, rode `npm run versao` e `npm test`.

### 2.2 Renomeie os links (o nome aparece para a cliente)
- R$ 347: está como "Plano Domínio .com.br", mas vale para .com.br **e** .com → `BelezaPronta – Plano + Domínio próprio`.
- R$ 447: falta o "+" → `BelezaPronta – Plano + Domínios .com.br e .com`.

### 2.3 Dados do vendedor no checkout
A página de pagamento mostra **nome completo, CPF, e-mail, telefone e cidade**. Pergunte ao Asaas se dá para ocultar o CPF ou mostrar um nome fantasia, e se uma conta CPF pode virar CNPJ depois (ou se é preciso abrir outra conta).

### 2.4 API e webhook (modo completo) — comece pelo sandbox
1. Crie uma conta em **sandbox.asaas.com** → **Integrações → Chaves de API** → gere a chave → `ASAAS_API_KEY` da **Preview**, com `ASAAS_AMBIENTE=sandbox`.
2. **Integrações → Webhooks → Criar**:
   - URL: `https://<branch>.belezapronta.pages.dev/api/asaas/webhook` (na prévia) — em produção, `https://belezapronta.pages.dev/api/asaas/webhook`;
   - Token de autenticação: o mesmo valor de `ASAAS_WEBHOOK_TOKEN`;
   - Eventos: `CHECKOUT_PAID`, `CHECKOUT_EXPIRED`, `CHECKOUT_CANCELED`, `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_REFUNDED`.
3. Faça um pedido na prévia e pague com o cartão de teste do sandbox. A página `/pedido/` deve mudar para **Pagamento confirmado** sozinha, e o Gmail recebe o aviso.
4. Se o Asaas recusar a URL de retorno do checkout, cadastre o endereço do site nos dados comerciais da conta.
5. Depois de tudo certo, repita com a chave de **produção** nas variáveis de **Production**.

Sem a API e o webhook configurados, o pedido continua sendo registrado (com D1) e a equipe recebe um aviso para emitir uma cobrança identificada no Asaas. O site só mostra o botão de pagamento quando existe um checkout vinculado ao pedido. Pagamentos por link que chegarem pelo webhook sem pedido ligado geram um e-mail "Atenção" para conferência.

---

## 3. Resend (e-mails)
1. Crie a conta em **resend.com** com o seu **Gmail comercial**.
2. **API Keys → Create** (permissão *Sending access*) → `RESEND_API_KEY`.
3. Sem domínio próprio, o remetente `onboarding@resend.dev` só entrega para o e-mail da sua conta — é exatamente o que precisamos (os avisos são só para você). Com domínio próprio, valide-o no Resend e troque `AVISO_EMAIL_DE`.
