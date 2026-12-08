"""Gera n8n/bela-zuptos.json: a Zuptos avisa venda/assinatura e a Bela ativa ou desativa a profissional.

    python n8n/gerar_zuptos.py

URL para cadastrar no webhook da Zuptos (todos os eventos de venda e assinatura do produto da Bela):
    https://<n8n>/webhook/bela-zuptos?t=<ZUPTOS_SECRET>   (segredo só da Zuptos, guardado no .env local)
O pagamento liga à conta pelo e-mail da compra (o mesmo do login no painel). Regras: supabase/migrations/20261208000001_assinaturas.sql
"""
from lib import Fluxo

N = "$('Ler evento').first().json"
f = Fluxo("Bela · Zuptos (assinaturas)", N + ".supabase")

f.webhook("Webhook Zuptos", "bela-zuptos", 0, 300)
f.codigo("Ler evento", "zuptos_ler.js", 220, 300)
f.rpc("Registrar no banco", "bela_assinatura_evento", N + ".corpo", 440, 300)
f.cadeia("Webhook Zuptos", "Ler evento", "Registrar no banco")

f.nota("## Bela · Zuptos\nA Zuptos chama `/webhook/bela-zuptos?t=<ZUPTOS_SECRET>` a cada evento de venda/assinatura.\n"
       "*Ler evento* acha e-mail, tipo (aprovada, recusada, cancelada, reembolsada, chargeback) e o id; "
       "o banco ativa, pausa ou cancela o studio da dona daquele e-mail.\n"
       "Todo aviso fica em `assinatura_eventos` (com o corpo original), inclusive o que não foi entendido.\n\n"
       "**Antes de ativar:** edite o CONFIG no nó *Ler evento*.", -40, 500, 560, 200, 6)

f.salvar("bela-zuptos.json")
