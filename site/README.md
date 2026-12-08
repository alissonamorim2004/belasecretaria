# Bela · página de vendas

Página estática (um `index.html` + a pasta `img/`), separada do painel. Não precisa de build.
Oferta: R$ 97/mês, primeiro mês por R$ 48,50, sem fidelidade, sem trocar de número, para profissionais de todo o Brasil.

## Antes de publicar

No fim do `index.html`, bloco `CONFIG`:

- `CHECKOUT_URL`: link do checkout da Bela na **Zuptos**. Vazio = os botões de compra mostram o aviso
  "o checkout está sendo ligado" e a página exibe "O checkout será ligado em breve" embaixo dos botões.
  Preenchido = os botões levam para o checkout, repassando os `utm_*` da URL da página.
- `PIXEL_ID`: ID do Pixel da Meta (dispara `PageView` ao abrir e `InitiateCheckout` no clique). Vazio = sem Pixel.

Troque `og:image` por um endereço completo (`https://seu-dominio/img/bela-capa.webp`) para a prévia aparecer
quando o link for compartilhado.

## Ver no computador

```bash
cd site && python -m http.server 5181   # http://localhost:5181
```

## Publicar na Vercel

O painel (raiz do repositório) já está em `belasecretaria.vercel.app`. A página de vendas é outro projeto na Vercel,
no mesmo repositório: **Add New → Project → belasecretaria**, em *Root Directory* escolha `site`, *Framework Preset*
= `Other`, sem comando de build. Depois aponte o domínio de vendas para esse projeto.
