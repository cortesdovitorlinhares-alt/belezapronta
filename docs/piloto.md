# Primeira entrega real (piloto) e rotina de operação

## Roteiro do piloto — site da sua irmã (convite de cortesia)

O site é cortesia (**sem cobrança**, preços públicos não mudam). O **link gratuito** (`*.pages.dev`) vem primeiro; o **domínio próprio** só depois de ela aprovar o site **e** autorizar o domínio.

### Antes (você, uma vez)
1. Faça a configuração da seção 1 de `docs/configuracao.md` (D1 + Resend + 3 segredos).
2. Abra `https://piloto-convite.belezapronta.pages.dev/admin/` → senha = `ADMIN_TOKEN` → **Novo convite** → "Irmã — piloto" → **Criar convite** → **Enviar pelo WhatsApp** (o link aparece uma só vez).

### Ela, no celular
1. Abre o convite → escolhe o **modelo** → preenche nome, nome do negócio e WhatsApp → **Continuar**.
2. Preenche serviços e preços (um por linha), horários, endereço, Instagram, escolhe até 6 fotos, marca a **autorização** → **Enviar e ver a prévia**.
3. Você recebe no Gmail: "Material recebido BM-… — pedido BP-…" com os dados e links das fotos (valem 14 dias: baixe e guarde).
4. Ela vê a **prévia** com o modelo escolhido → **Aprovar prévia** (ou **Pedir ajustes** pelo WhatsApp e reenviar o material).
5. A página do pedido mostra **Aguardando publicação**. Ela pode voltar pelo mesmo link quando quiser (fica salvo no celular dela).

### Você publica (ainda manual)
1. Copie a demo do modelo escolhido para um **projeto separado** (repositório `cliente-nome`), com os dados e fotos dela; remova `data-demo`, a faixa amarela, as etiquetas "fictício" e o `noindex`; coloque o **WhatsApp dela** no `whatsapp.js` da cópia. (Posso fazer isso por você com o material recebido.)
2. Publique no Cloudflare Pages (projeto novo) → link `nome.pages.dev`.
3. No painel `/admin/`, no pedido dela: cole o endereço → **Marcar como publicada**. A página do pedido passa a mostrar **Sua página está no ar** com o link.

### Teste no celular (antes de divulgar)
- [ ] Abra o link no celular dela e no seu, no 4G e no Wi-Fi, e dentro do Instagram (link na bio).
- [ ] Toque em **Agendar** e nos botões de WhatsApp: deve abrir **o número dela** com a mensagem certa.
- [ ] Confira fotos, preços, horários e o cadeado (HTTPS).

### Domínio próprio (depois, só com autorização dela)
- [ ] Ela aprova o site **e** autoriza o domínio por escrito.
- [ ] Ela cadastra no **registro.br** com o CPF dela (ou você, com os dados que ela informar pessoalmente — nunca pelo chat). `.com.br` custa cerca de R$ 40/ano.
- [ ] No Cloudflare: **Add a domain** (Free) → trocar os DNS no registro.br → no projeto dela, **Custom domains** → adicionar.

### Depois de 1 semana
- [ ] Chegaram mensagens pelo site? O que ela mudaria?
- [ ] Depoimento real, com autorização, para a BelezaPronta.
- [ ] Anote quanto tempo levou cada etapa (define prazo e preço reais).

---

## Rotina de operação

### Pedido novo
- **Modo completo (com D1 + Resend):** chega um e-mail "Novo pedido BP-…" com dados, domínio e forma de pagamento.
- **Com a API do Asaas:** quando pagar, chega "Pagamento confirmado: BP-…" e a página do pedido mostra a confirmação sozinha.
- **Sem a API do Asaas:** o site **não** mostra botão de pagamento. O e-mail do pedido pede uma cobrança identificada: no Asaas, **Cobranças → Nova cobrança**, valor do pedido, e na descrição o número **BP-…**; envie o link dessa cobrança à cliente pelo WhatsApp. Assim todo pagamento tem dono.

### Domínio
1. Pedido pago → confira de novo no registro.br (a consulta do site não reserva).
2. Livre → registre no nome da cliente. Ocupado → ofereça outro nome ou devolva o valor do domínio.

### Cancelar a manutenção (e saber que parou)
1. Cliente pede pelo WhatsApp.
2. Asaas → **Cobranças → Assinaturas** → encontre a cliente → **Remover/Cancelar assinatura**. Se houver cobrança do mês já gerada e não paga, cancele-a também.
3. Confira: a assinatura aparece como **removida/inativa** e não há cobranças futuras listadas para ela.
4. Mande à cliente: "Sua manutenção foi cancelada em DD/MM. Não haverá novas cobranças." A página continua no ar.

As perguntas para o Asaas, o contador e o jurídico estão em `docs/pendencias-negocio.md`.
