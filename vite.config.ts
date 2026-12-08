import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  server: { port: 5180, strictPort: true, host: true },
  preview: { port: 5180, strictPort: true, host: true },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Bela · secretária do seu studio',
        short_name: 'Bela',
        description: 'A secretária que responde suas clientes no WhatsApp.',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#5e0b22',
        background_color: '#f4ede6',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        navigateFallback: '/index.html',
        // páginas estáticas (public/vendas, privacidade, termos): o app instalado não pode tomar esses endereços
        navigateFallbackDenylist: [/^\/vendas/, /^\/privacidade/, /^\/termos/],
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
        globIgnores: ['vendas/**', 'privacidade/**', 'termos/**'],
      },
    }),
  ],
})
