import type { Agendamento } from './tipos'

export function reais(v: number | string | null | undefined) {
  return Number(v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export function soDigitos(s: string) {
  return s.replace(/\D/g, '')
}

/** Normaliza para E.164 sem "+" (55 + DDD + número) */
export function telefoneE164(s: string): string | null {
  let d = soDigitos(s)
  if (d.length === 10 || d.length === 11) d = '55' + d
  return d.length >= 12 && d.length <= 13 ? d : null
}

/** 5569999990000 → (69) 99999-0000 */
export function telefoneBonito(t: string | null | undefined) {
  if (!t) return ''
  const d = soDigitos(t).replace(/^55(?=\d{10,11}$)/, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return t
}

export function linkWhatsapp(telefone: string, texto?: string) {
  const q = texto ? `?text=${encodeURIComponent(texto)}` : ''
  return `https://wa.me/${soDigitos(telefone)}${q}`
}

export function nomeServicos(a: Agendamento) {
  return a.agendamento_itens.map((i) => i.servicos?.nome).filter(Boolean).join(' + ') || 'Serviço'
}

export function nomeCliente(a: Agendamento) {
  return a.clientes?.nome || telefoneBonito(a.clientes?.telefone) || 'Cliente'
}

export function primeiroNome(n: string | null | undefined) {
  return (n ?? '').trim().split(/\s+/)[0] ?? ''
}

export function ehCelular() {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
}

export function ehIOS() {
  return /iPhone|iPad|iPod/i.test(navigator.userAgent)
}

export function ehStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
}
