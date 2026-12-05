/** Reduz para no máximo 1280 px e converte para webp (ou jpeg, se o navegador não gerar webp). */
export async function comprimirImagem(arquivo: File, max = 1280): Promise<{ blob: Blob; ext: 'webp' | 'jpg' }> {
  const bmp = await createImageBitmap(arquivo)
  const escala = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const w = Math.round(bmp.width * escala)
  const h = Math.round(bmp.height * escala)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Não foi possível processar a imagem.')
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close()

  const gerar = (tipo: string, q: number) =>
    new Promise<Blob | null>((ok) => canvas.toBlob(ok, tipo, q))

  const webp = await gerar('image/webp', 0.82)
  if (webp && webp.type === 'image/webp') return { blob: webp, ext: 'webp' }
  const jpg = await gerar('image/jpeg', 0.85)
  if (!jpg) throw new Error('Não foi possível processar a imagem.')
  return { blob: jpg, ext: 'jpg' }
}
