# Vídeos curtos da BelezaPronta (Shorts, Reels e TikTok)

Gerador automático de vídeos verticais de cerca de 30 segundos: narração com voz feminina brasileira, legendas animadas no estilo karaokê, cenas animadas com a identidade da marca, trilha musical própria e efeitos sonoros. Você escreve um roteiro em JSON e recebe o `.mp4` pronto para postar.

Tudo roda **localmente e de graça**, sem API paga e sem música de terceiros (a trilha e os efeitos são sintetizados pelo próprio gerador, então não há risco de direitos autorais).

## Ferramentas usadas (e por quê)

| Parte | Ferramenta | Por quê |
| --- | --- | --- |
| Voz | **Kokoro** (voz `pf_dora`, pt-BR), modelo aberto de 82M | Voz neural natural, roda offline e de graça. Também tem as vozes masculinas `pm_alex` e `pm_santa` |
| Conferência da voz e tempo das legendas | **Whisper** (faster-whisper, modelo `small`) | Transcreve a narração: avisa se alguma palavra saiu errada e marca o tempo exato de cada palavra para a legenda |
| Animação | HTML + CSS + JavaScript renderizados quadro a quadro no **Chromium (Playwright)** | Visual de qualidade de motion design, fontes Poppins e Playfair, e as próprias páginas de demonstração aparecem dentro do celular |
| Trilha e efeitos | Sintetizador próprio em Python (numpy/scipy) | Música alegre original (estilos `pop` e `lofi`), whoosh, pop, check, ding, riser e impacto sincronizados com a animação |
| Montagem | **FFmpeg** | H.264 1080x1920 a 30 fps, música que abaixa quando a voz fala (sidechain) e volume no padrão das redes (-14 LUFS) |

## Como usar

```bash
cd videos
npm install                 # fontes
bash baixar-modelos.sh      # uma vez: voz Kokoro + Whisper (precisa de acesso a huggingface.co)
node gerar.mjs              # gera todos os roteiros
node gerar.mjs roteiros/01-perdendo-cliente.json             # só um
node gerar.mjs roteiros/01-perdendo-cliente.json --quadros 1,8,20   # só imagens de conferência
node gerar.mjs roteiros/01-perdendo-cliente.json --previa     # 15 fps, mais rápido
```

Requisitos: Node 20+, Python 3.10+, FFmpeg e Playwright com Chromium.

Para cada roteiro, a pasta `saida/` recebe:

- `ID.mp4`: o vídeo pronto
- `ID-capa.jpg`: imagem de capa
- `ID.srt`: legenda em texto, para quem quiser enviar separada
- `ID-legenda-post.txt`: texto com hashtags para a publicação

## Escrevendo um roteiro

Cada arquivo em `roteiros/` tem de 4 a 6 cenas. O campo `fala` é o que a voz diz; o resto é o que aparece na tela. Escreva números e siglas como se fala ("cento e noventa e sete reais", "Beleza Pronta"). Na tela, `*palavra*` vira destaque com marca-texto e `\n` quebra a linha.

| Tipo de cena | Campos | Uso |
| --- | --- | --- |
| `gancho` | `emoji`, `texto`, `tamanho` | Primeiros 3 segundos: frase de impacto |
| `chat` | `titulo`, `contato`, `mensagens[{de, texto, hora}]`, `selo` | Conversa de WhatsApp com selo final |
| `celular` | `titulo`, `captura` (página do site) ou `imagem`, `selos[]` | Celular rolando uma página de demonstração |
| `lista` | `titulo`, `itens[{icone, texto}]` | Benefícios com check |
| `numero` | `antes`, `valor`, `prefixo`, `sufixo`, `depois` | Número grande contando |
| `foto` | `titulo`, `imagem` | Foto com zoom lento |
| `chamada` | `preco`, `precoRotulo`, `rodape`, `botao` | Fechamento com logo, preço e "link na bio" |

Opções gerais: `voz` (`pf_dora`, `pm_alex`, `pm_santa`), `velocidade` (1.0 a 1.35), `alvo` (segundos; se a fala passar disso, a velocidade é ajustada sozinha), `musica.estilo` (`pop` ou `lofi`), `musica.bpm` e `musica.volume`. Em qualquer cena: `fundo` (`escuro`/`claro`, alterna sozinho), `legenda: false` e `extra` (segundos a mais).

## Observações

- Se o Cloudflare Pages publicar a raiz do repositório, os arquivos de `videos/` (roteiros e código, nunca os modelos nem os vídeos) também ficam acessíveis em `/videos/`. Nada de sensível, mas, se preferir, mova esta pasta para um repositório próprio.
- Os modelos (`.modelos/`, cerca de 700 MB) e os vídeos (`saida/`) não vão para o Git.
- Renderizar um vídeo de 30 s leva de 5 a 10 minutos numa máquina de 4 núcleos.
