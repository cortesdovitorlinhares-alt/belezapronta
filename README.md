# BelezaPronta

Páginas digitais personalizadas para profissionais da beleza no Brasil: manicures, lash designers, cabeleireiras e salões.

Este repositório contém a **primeira versão (MVP)** do site comercial e de três demonstrações funcionais. É um site **100% estático** (HTML, CSS e JavaScript puros): não usa frameworks, CDNs, fontes externas nem serviços pagos, e está pronto para o **Cloudflare Pages**.

> **Situação atual:** o site comercial está publicado em `belezapronta.pages.dev` (branch `main`). O fluxo de pedidos com servidor (`/contratar/`, `/pedido/`, `/enviar-material/`) funciona em modo simples até o D1, o Asaas e o Resend serem configurados — ver [`docs/configuracao.md`](docs/configuracao.md).

**Antes de mudar qualquer coisa, leia [`AGENTS.md`](AGENTS.md)** (regras de CSS/JS, cache, testes e publicação).

| Documento | Para quê |
| --- | --- |
| [`AGENTS.md`](AGENTS.md) | Regras do código, cache, testes e como publicar |
| [`docs/configuracao.md`](docs/configuracao.md) | Cloudflare (D1, R2, variáveis), Asaas (Pix, API, webhook), Resend |
| [`docs/piloto.md`](docs/piloto.md) | Roteiro da primeira entrega real e rotina de operação |
| [`docs/termos-rascunho.md`](docs/termos-rascunho.md) | Rascunho dos termos (precisa de revisão jurídica) |
| [`docs/imagens.md`](docs/imagens.md) | Origem das imagens |

---

## Conteúdo

| Caminho | O que é |
| --- | --- |
| `index.html` | Site comercial: apresentação, benefícios, como funciona, demonstrações, planos (R$ 197 + manutenção opcional de R$ 39/mês), dúvidas frequentes e contato |
| `demos/manicure/` | Demo "Studio Ana Unhas": manicure e nail designer |
| `demos/lash-designer/` | Demo "Maria Lash Studio": lash designer (tema escuro) |
| `demos/salao/` | Demo "Salão Bela Essência": salão com equipe e escolha de profissional |
| `contratar/` | Contratação: pedido com protocolo, consulta de domínio, pagamento no Asaas |
| `pedido/` | Página do pedido: protocolo, situação do pagamento ("Pagamento confirmado" só depois do Asaas) e próximos passos |
| `enviar-material/` | Envio de dados e fotos ligado ao pedido |
| `assets/data/catalogo.js` | **Preços, links do Asaas e formas de pagamento** (fonte única) |
| `functions/` | Servidor no Cloudflare: pedidos, consulta de domínio, webhook do Asaas, material |
| `migrations/` | Estrutura do banco D1 (aplicar 0001, 0002… na ordem) |
| `convite/`, `previa/`, `admin/` | Convite de cortesia, prévia automática com aprovação, painel interno |
| `404.html` | Página de erro personalizada (o Cloudflare Pages a usa automaticamente) |
| `assets/css/base.css` | Cores, tipografia, botões e modal do WhatsApp (compartilhado) |
| `assets/css/site.css` | Estilos do site comercial |
| `assets/css/demo.css` | Modelo das demos. Cada tema muda só as variáveis `--d-*` |
| `assets/js/whatsapp.js` | Botões `data-whatsapp` e modo demonstrativo |
| `assets/js/main.js` | Menu mobile e ano do rodapé |
| `assets/js/demo.js` | Formulário de agendamento: validação, dias e horários, mensagem para o WhatsApp |
| `_headers` | Cabeçalhos de segurança e cache para o Cloudflare Pages |
| `robots.txt`, `sitemap.xml` | SEO (as demos ficam fora da indexação) |
| `tests/` | Testes automatizados |

### Dados fictícios

Todos os nomes de negócios, profissionais, endereços, telefones (`(00) 00000-0000`), avaliações, depoimentos e preços das demonstrações são **fictícios**. Isso aparece em vários lugares:

- uma faixa amarela no topo de cada demo;
- etiquetas "Depoimento fictício" e "(avaliação fictícia)";
- o rodapé de cada demo;
- o modal do WhatsApp, que diz que a página é uma demonstração.

As demos também têm `noindex` (meta tag e cabeçalho `X-Robots-Tag`) e estão bloqueadas no `robots.txt`, para não aparecerem no Google como se fossem negócios reais.

---

## Rodar localmente

Não há etapa de build. Para ver o site **com o servidor simulado** (pedidos, domínio, pagamento e material, sem nenhuma cobrança ou e-mail real):

```bash
npm run dev                      # http://localhost:8788 (precisa de Node 22+)
npm run dev -- --simples         # como a produção antes de configurar o D1
# simular pagamento confirmado: http://localhost:8788/_simular/pagar?id=BP-XXXXXXXX
```

Só as páginas, sem servidor: `python3 -m http.server 8080` (ou `npm start`).

> Abrir o `index.html` direto do disco (`file://`) não funciona bem, porque os caminhos são absolutos (`/assets/...`).

## Testes

```bash
npm install          # instala apenas o axe-core (gratuito, usado nos testes de acessibilidade)
npm test             # validação estática + testes do servidor (D1/Asaas/Resend simulados), sem dependências
npm run test:e2e     # testes no navegador (exige Playwright com Chromium)
```

Se o Playwright não estiver instalado: `npm i -D playwright && npx playwright install chromium`.

**`npm test`** (`tests/validate.mjs`) verifica:

- estrutura: `lang`, viewport, título, meta description, um único `h1`, `main`, link "pular para o conteúdo";
- acessibilidade: `alt` e dimensões nas imagens, `label` em todos os campos, IDs únicos, referências ARIA válidas;
- links: âncoras e links internos;
- segurança e CSP: nenhum script, estilo ou evento inline, nenhum CDN, `target=_blank` com `noopener`, nenhum link real de WhatsApp, nenhuma credencial no código;
- conteúdo: preços de R$ 197 e R$ 39, links para as 3 demos, avisos de dados fictícios e `noindex` nas demos;
- desempenho: peso total de HTML, CSS, JS e SVG abaixo de 250 KB.

**`npm run test:e2e`** (`tests/e2e.cjs`) sobe um servidor local que aplica os mesmos cabeçalhos do `_headers`, CSP incluída. Depois testa:

- todas as páginas em 320 px, 390 px (iPhone 13) e 1280 px: nenhum erro no console, nenhuma violação de CSP, nenhuma rolagem horizontal;
- acessibilidade com o **axe-core** (WCAG 2.1 A/AA) no celular e no desktop;
- menu mobile (abrir, fechar e tecla Esc), modal do WhatsApp, preços e navegação até as demos;
- a página 404;
- o agendamento em cada demo:
  - erros acessíveis quando o formulário é enviado vazio;
  - recusa de dias fechados;
  - o fluxo completo, conferindo que a mensagem tem o serviço, a data e o nome;
  - a proteção contra HTML injetado (XSS);
  - que nenhum link externo é aberto.

---

## Publicar no Cloudflare Pages

> Só publique com autorização. Nenhuma conta foi criada e nenhuma publicação foi feita.

1. Crie uma conta gratuita em <https://dash.cloudflare.com>.
2. Abra **Workers & Pages → Create → Pages → Connect to Git** e escolha este repositório.
3. Configure:
   - **Production branch:** `main`
   - **Framework preset:** `None`
   - **Build command:** *(deixe vazio)*
   - **Build output directory:** `/`
4. Clique em **Save and Deploy**. O site fica em `https://<nome-do-projeto>.pages.dev`.
5. Cada pull request ganha uma URL de pré-visualização automaticamente.

Também é possível publicar sem o Git, pela linha de comando:

```bash
npx wrangler pages deploy . --project-name=belezapronta
```

**Depois da primeira publicação:**

- Se a URL final não for `https://belezapronta.pages.dev`, troque esse endereço em `index.html` (canonical, `og:url`, `og:image` e JSON-LD), nas demos (canonical), no `robots.txt` e no `sitemap.xml`.
- Para usar um domínio próprio, vá em **Custom domains** no projeto do Pages. Um domínio `.com.br` é registrado no Registro.br e é um custo à parte.
- Confira os cabeçalhos com `curl -I https://SEU-DOMINIO/`.

## Atualizar CSS ou JS (cache)

Todas as páginas carregam CSS e JS com uma versão no endereço (`?v=20261208b`). **Mudou algo em `assets/css`, `assets/js` ou `assets/data`? Rode `npm run versao`**: ele troca a versão em todas as páginas de uma vez. O `npm test` reprova versões diferentes entre páginas. Detalhes em [`AGENTS.md`](AGENTS.md).

## Ativar o WhatsApp real

1. Em `assets/js/whatsapp.js`, preencha o número oficial da BelezaPronta, só com dígitos (DDI + DDD + número):
   ```js
   var WHATSAPP_NUMBER = "55DDXXXXXXXXX";
   ```
2. Pronto: os botões do site comercial passam a abrir `https://wa.me/<número>?text=<mensagem>`.
3. As demos continuam em modo demonstrativo por causa do `data-demo="true"` no `<html>`.
4. Ajuste também o teste em `tests/validate.mjs` que proíbe links `wa.me` com número, se ele passar a aparecer no HTML.

O número não é um segredo, porque fica visível no site. Ainda assim, **nunca** coloque tokens, senhas ou chaves de API neste repositório.

## Criar a página de uma cliente real

1. Copie uma demo parecida, por exemplo `cp -r demos/manicure clientes/nome-da-cliente`, ou crie um repositório ou projeto do Pages só para ela.
2. No novo `index.html`:
   - remova `data-demo="true"`, a faixa `.demo-banner`, as etiquetas de dado fictício e o `noindex`;
   - troque nome, textos, serviços, preços, endereço e horários;
   - no `<form data-booking>`, ajuste `data-business`, `data-hours`, `data-hours-sat` e `data-closed` (dias fechados: 0 = domingo … 6 = sábado);
   - mantenha as opções do `<select id="servico">` iguais aos `data-book` dos botões "Agendar".
3. Para ligar o WhatsApp da cliente, troque `WHATSAPP_NUMBER` em uma cópia do `whatsapp.js` usada só por ela.
4. Para mudar as cores, sobrescreva as variáveis `--d-*` (veja `.demo--lash` e `.demo--salao` em `demo.css`).
5. Fotos:
   - use WebP ou JPEG com até 1200 px de largura e cerca de 150 KB;
   - informe `width`, `height` e `alt` descritivo;
   - use `loading="lazy"` fora da primeira tela;
   - publique só fotos com autorização da cliente.
6. Rode `npm test` antes de publicar.

## Manutenção (plano de R$ 39/mês)

Rotina sugerida para cada cliente com manutenção:

- **A cada pedido:** atualizar preços, serviços, fotos e horários, rodar `npm test`, abrir um PR e publicar depois de revisar a pré-visualização.
- **Todo mês:**
  - abrir a página no celular;
  - testar o botão e o formulário de WhatsApp;
  - conferir o certificado HTTPS e o domínio;
  - revisar o Lighthouse no Chrome DevTools (meta: 90+ em todas as categorias).
- **A cada 6 meses:** revisar os cabeçalhos de segurança do `_headers` e atualizar o `axe-core` (`npm update`).

## Segurança

- A CSP permite só recursos do próprio domínio. Por isso não há scripts, estilos ou eventos inline (o `npm test` garante isso).
- O formulário não envia dados a nenhum servidor: a mensagem é montada no navegador e o texto digitado é inserido com `textContent`, sem risco de injetar HTML.
- Não há cookies, rastreadores ou coleta de dados pessoais. Se no futuro entrar analytics ou um formulário com armazenamento, revise a CSP e crie uma política de privacidade (LGPD).
- O `_headers` define `X-Frame-Options: DENY` e `frame-ancestors 'none'` contra clickjacking, além de HSTS, `nosniff`, `Referrer-Policy` e `Permissions-Policy`.

## Licença

Código proprietário da BelezaPronta. Todos os direitos reservados.
