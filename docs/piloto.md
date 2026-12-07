# Primeira entrega real (piloto) e rotina de operação

## Roteiro do piloto — site da sua irmã

O site é cortesia, mas o **domínio é comprado por você** e fica **no nome dela** (ela é a titular). Faça tudo como se fosse uma cliente: é o teste do processo.

### 1. Pedido (dia 1)
- [ ] Combine por escrito (WhatsApp) que é um piloto: o site é gratuito e o domínio é presente seu.
- [ ] Faça o pedido pela **prévia** em `/contratar/` com os dados dela, para testar o fluxo e ganhar um protocolo. Não pague: o pedido fica "aguardando pagamento", e isso é esperado.
- [ ] Escolha e confira o domínio na própria página (botão **Verificar disponibilidade**). Confirme também no **registro.br** (`.com.br`).

### 2. Material e fotos autorizadas (dias 1–3)
- [ ] Envie a ela o link de material da página do pedido (ou use o WhatsApp, se o envio pelo site ainda não estiver configurado).
- [ ] Peça: logotipo (se tiver), 5 a 9 fotos do trabalho dela, lista de serviços com preço e duração, endereço, horários, Instagram e o WhatsApp de atendimento.
- [ ] **Autorização das fotos:** ela confirma por escrito que pode usar as fotos — e que as pessoas que aparecem nelas (clientes, mãos, rostos) autorizaram. Na dúvida, use fotos sem rosto.
- [ ] Guarde as fotos numa pasta sua (os links por e-mail valem 14 dias).

### 3. Montagem e prévia (até 7 dias úteis após o material)
- [ ] Copie a demo mais parecida (ver "Criar a página de uma cliente real" no README) **em um repositório separado** — ex.: `cliente-nome-da-irma` — para que ela tenha um projeto próprio no Cloudflare e o domínio dela aponte só para a página dela.
- [ ] Remova `data-demo="true"`, a faixa amarela, as etiquetas "fictício" e o `noindex`.
- [ ] Coloque o **WhatsApp dela** no `whatsapp.js` dessa cópia.
- [ ] Publique no Cloudflare Pages (projeto novo, conectado ao repositório dela) e mande a **prévia** (`<projeto>.pages.dev`) pelo WhatsApp.

### 4. Aprovação
- [ ] Ela pede a rodada de ajustes; você aplica.
- [ ] Ela aprova **por escrito** ("Aprovado, pode publicar").

### 5. Domínio
- [ ] Registre o domínio no **registro.br** com o **CPF dela** como titular (ela pode fazer o cadastro e você paga; ou você faz com os dados e autorização dela). `.com.br` custa cerca de R$ 40/ano no Registro.br.
- [ ] No Cloudflare: **Add a domain** (plano Free) → troque os servidores DNS no registro.br pelos que o Cloudflare indicar → aguarde ativar.
- [ ] No projeto Pages dela: **Custom domains → Set up a domain** → `dominio.com.br` e `www.dominio.com.br`.
- [ ] Troque `canonical`, `og:url` e o sitemap para o domínio novo.

### 6. Teste no celular (antes de divulgar)
- [ ] Abra o domínio no celular **dela** e no seu, no 4G e no Wi-Fi, e também dentro do navegador do Instagram (link na bio).
- [ ] Toque em **Agendar** e em todos os botões de WhatsApp: a conversa abre com **o número dela** e a mensagem certa.
- [ ] Preencha o formulário de agendamento com um dia fechado (deve recusar) e com um dia válido.
- [ ] Confira o cadeado (HTTPS), as fotos, os preços e o horário.
- [ ] Coloque o link na bio do Instagram dela.

### 7. Depois de 1 semana
- [ ] Pergunte se chegaram mensagens pelo site e o que ela mudaria.
- [ ] Peça um depoimento real (com autorização) para usar na BelezaPronta.
- [ ] Anote quanto tempo levou cada etapa — isso define o seu prazo e o preço real.

---

## Rotina de operação

### Pedido novo
- **Modo completo (com D1 + Resend):** chega um e-mail "Novo pedido BP-…" com dados, domínio e forma de pagamento.
- **Com a API do Asaas:** quando pagar, chega "Pagamento confirmado: BP-…" e a página do pedido mostra a confirmação sozinha.
- **Só com links fixos:** o e-mail diz "confira manualmente". Abra o Asaas → Cobranças → procure o valor/horário e o nome; confira com o pedido. Na dúvida, chame a cliente no WhatsApp com o número do pedido.

### Domínio
1. Pedido pago → confira de novo no registro.br (a consulta do site não reserva).
2. Livre → registre no nome da cliente. Ocupado → ofereça outro nome ou devolva o valor do domínio.

### Cancelar a manutenção (e saber que parou)
1. Cliente pede pelo WhatsApp.
2. Asaas → **Cobranças → Assinaturas** → encontre a cliente → **Remover/Cancelar assinatura**. Se houver cobrança do mês já gerada e não paga, cancele-a também.
3. Confira: a assinatura aparece como **removida/inativa** e não há cobranças futuras listadas para ela.
4. Mande à cliente: "Sua manutenção foi cancelada em DD/MM. Não haverá novas cobranças." A página continua no ar.

### Antes de decidir sobre MEI — perguntas
**Para o Asaas:**
- Dá para ocultar o CPF ou mostrar nome fantasia na página de pagamento? (Hoje aparecem nome, CPF, e-mail, telefone e cidade.)
- Uma conta CPF pode virar CNPJ ou é preciso abrir outra conta (e refazer links e assinaturas)?
- Quais as taxas e o prazo de recebimento por forma de pagamento (cartão, Pix, boleto)? Como funciona estorno e contestação (chargeback)?

**Para o contador:**
- Criação de sites é uma atividade permitida no MEI? Qual CNAE? (Algumas atividades de tecnologia não são permitidas.)
- Como emitir nota fiscal dos serviços e da manutenção?
- Como tratar o domínio que você paga ao Registro.br e repassa à cliente (receita ou reembolso)?
- Até quando é aceitável receber no CPF e quais impostos isso gera?
