# Regras do projeto BelezaPronta

Leia antes de mudar qualquer arquivo. Vale para pessoas e para IAs (Claude, ChatGPT, Codex…).

## Como publicar (nunca direto na `main`)

1. Crie uma branch: `git checkout -b ajuste/descricao-curta`.
2. Faça as mudanças e rode **`npm test`** (precisa passar).
3. Se mudou algum arquivo em `assets/css`, `assets/js` ou `assets/data`, rode **`npm run versao`** (ver "Cache").
4. Envie a branch e abra um pull request para a `main`.
5. O Cloudflare cria a **prévia** em `https://<nome-da-branch>.belezapronta.pages.dev` (barras viram hífens). Confira no celular.
6. Só depois da revisão, mescle o pull request: a `main` é a **produção** (`belezapronta.pages.dev`).

## Regras de HTML, CSS e JavaScript

A política de segurança (CSP, em `_headers`) só aceita arquivos do próprio site. Por isso:

- **Nada inline:** nada de `<script>` com código, `style="…"`, `onclick="…"`. Use arquivos em `assets/js` e `assets/css` e `data-*` para ligar o JS ao HTML. (O único `<script>` sem `src` permitido é o JSON-LD.)
- **Nada de CDN** ou fontes externas. Tudo fica no repositório.
- Texto vindo do usuário entra na página com `textContent`, nunca `innerHTML`.
- `target="_blank"` sempre com `rel="noopener noreferrer"`.
- Todo campo de formulário tem `<label for>`; imagens têm `alt`, `width` e `height`.
- Classes visuais em `assets/css/site.css` (site) e `assets/css/demo.css` (demos); variáveis de cor em `assets/css/base.css`.
- JS do navegador: scripts clássicos com `(function () { "use strict"; … })();`, sem dependências.

## Cache (versão dos arquivos)

As páginas carregam CSS e JS com versão: `/assets/css/site.css?v=20261208b`. O navegador guarda esses arquivos; **se a versão não mudar, quem já visitou o site continua vendo o arquivo antigo**.

- Mudou CSS/JS/catálogo? Rode `npm run versao` (troca a versão em todas as páginas e no `import()` do catálogo).
- O `npm test` falha se alguma página estiver com versão diferente das outras.
- `_headers` guarda `/assets/*` por 1 hora; páginas HTML não ficam em cache.

## Preços e links de pagamento

Ficam **só** em `assets/data/catalogo.js` (usado pelo site e pelo servidor). Os textos do `index.html` e do `contratar/index.html` também mostram preços: o `npm test` compara com o catálogo e com os valores dos links do Asaas.
Para mudar um preço: catálogo → link novo no Asaas com o mesmo valor → textos → `npm run versao` → `npm test`.
O site só promete as formas de pagamento listadas em `formasPagamento` (hoje só cartão; o teste reprova "Pix" nas páginas enquanto não estiver ativo).

## Servidor (Cloudflare Pages Functions)

- Código em `functions/` (rotas em `functions/api/…`, utilitários em `functions/_lib/`).
- Banco D1 (`migrations/`: **nunca edite uma migração já aplicada**; crie a próxima, `0003_…sql`), fotos no próprio D1, e-mails pelo Resend, pagamentos pelo Asaas. Configuração em `docs/configuracao.md`.
- Painel `/admin/` protegido por `ADMIN_TOKEN` (cabeçalho `Authorization`). Convites de cortesia são de uso único, conferidos no servidor.
- **Nunca** coloque chaves, tokens, e-mails pessoais ou CPF no repositório. Tudo isso vai em *Variables and Secrets* do Cloudflare.
- Toda função que muda dados confere a origem (`mesmaOrigem`) ou um token.

## Testes

| Comando | O que faz |
| --- | --- |
| `npm test` | Validação estática (HTML, CSP, links, preços x catálogo, versões) + testes do servidor com D1/Asaas/Resend simulados |
| `npm run test:e2e` | Navegador (Playwright): páginas em 320/390/1280 px, acessibilidade, contratação completa e simples, webhook, material, demos |
| `npm run dev` | Site local com o servidor simulado em `http://localhost:8788` (nenhuma cobrança real). A senha do `/admin/` local aparece no terminal |

## Demos

`demos/` tem dados **fictícios** e precisa continuar com `data-demo="true"`, faixa de aviso e `noindex`. O WhatsApp das demos nunca abre um número real.
