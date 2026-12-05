// Datas sempre no fuso do studio (padrão America/Porto_Velho), não no do aparelho.

export const TZ_PADRAO = 'America/Porto_Velho'

const cache = new Map<string, Intl.DateTimeFormat>()
function partesFmt(tz: string) {
  let f = cache.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    })
    cache.set(tz, f)
  }
  return f
}

function partes(ms: number, tz: string) {
  const p: Record<string, number> = {}
  for (const x of partesFmt(tz).formatToParts(new Date(ms))) {
    if (x.type !== 'literal') p[x.type] = Number(x.value)
  }
  return p as { year: number; month: number; day: number; hour: number; minute: number; second: number }
}

function offsetMs(ms: number, tz: string) {
  const p = partes(ms, tz)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000
}

const pad = (n: number) => String(n).padStart(2, '0')

/** "2026-12-05" + "14:30" no fuso → ISO UTC */
export function paraIso(data: string, hora: string, tz = TZ_PADRAO): string {
  const [y, m, d] = data.split('-').map(Number)
  const [h, mi] = hora.split(':').map(Number)
  const chute = Date.UTC(y, m - 1, d, h, mi)
  let ms = chute - offsetMs(chute, tz)
  ms = chute - offsetMs(ms, tz)
  return new Date(ms).toISOString()
}

/** ISO → { data: 'YYYY-MM-DD', hora: 'HH:MM', dow } no fuso */
export function local(iso: string | Date, tz = TZ_PADRAO) {
  const ms = typeof iso === 'string' ? Date.parse(iso) : iso.getTime()
  const p = partes(ms, tz)
  const data = `${p.year}-${pad(p.month)}-${pad(p.day)}`
  return { data, hora: `${pad(p.hour)}:${pad(p.minute)}`, dow: diaDaSemana(data), minutos: p.hour * 60 + p.minute }
}

export function hoje(tz = TZ_PADRAO) {
  return local(new Date(), tz).data
}

export function somaDias(data: string, n: number) {
  const [y, m, d] = data.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

export function diaDaSemana(data: string) {
  const [y, m, d] = data.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** Domingo da semana da data */
export function inicioSemana(data: string) {
  return somaDias(data, -diaDaSemana(data))
}

export const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
export const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** "sáb, 5 de dez" */
export function dataBonita(data: string) {
  const [, m, d] = data.split('-').map(Number)
  return `${DIAS_CURTOS[diaDaSemana(data)]}, ${d} de ${MESES[m - 1]}`
}

/** "Hoje", "Amanhã" ou "sáb, 5 de dez" */
export function dataRelativa(data: string, tz = TZ_PADRAO) {
  const h = hoje(tz)
  if (data === h) return 'Hoje'
  if (data === somaDias(h, 1)) return 'Amanhã'
  if (data === somaDias(h, -1)) return 'Ontem'
  return dataBonita(data)
}

export function dataCurta(data: string | null | undefined) {
  if (!data) return '—'
  const [y, m, d] = data.split('-').map(Number)
  return `${pad(d)}/${pad(m)}/${y}`
}

export function hhmm(t: string) {
  return t.slice(0, 5)
}

export function minutosParaHora(min: number) {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`
}

export function horaParaMinutos(t: string) {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

export function duracaoBonita(min: number) {
  const h = Math.floor(min / 60)
  const m = min % 60
  if (!h) return `${m} min`
  return m ? `${h}h${pad(m)}` : `${h}h`
}
