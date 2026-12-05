# Bela · página de venda

Página estática (HTML + imagens), separada do painel. Não precisa de build.

## Antes de publicar

No fim do `index.html`, bloco `CONFIG`:

- `WHATSAPP`: número que recebe os contatos, só dígitos com 55. Vazio = os botões levam para o Instagram em `INSTAGRAM`.
- `PIXEL_ID`: ID do Pixel da Meta (dispara `PageView` e `Contact` no clique). Vazio = sem Pixel.
- `MENSAGEM`: texto que já vem escrito no WhatsApp. Se a URL tiver `?utm_campaign=…`, o nome da campanha vai junto.

Troque `og:image` por um endereço completo (`https://seu-dominio/img/bela-capa.webp`) para a prévia aparecer
quando o link for compartilhado.

## Ver no computador

```bash
cd site && python -m http.server 5181   # http://localhost:5181
```

## Publicar

Suba a pasta `site/` inteira (index.html + img/) em qualquer hospedagem estática: Vercel, Netlify,
Cloudflare Pages ou a hospedagem da Nexla.
