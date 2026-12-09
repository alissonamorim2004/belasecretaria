"""Gera n8n/bela-rotinas.json: confirmação de véspera, reforço, sinal expirado, resumo das 7h,
retorno de manutenção, lista de espera (vaga liberada) e fechar o dia.

    python n8n/gerar_rotinas.py

Quem decide O QUE sai é o banco (bela_rotina_coletar), que já marca cada item antes de devolver:
duas execuções nunca mandam a mesma mensagem. O n8n só escreve, espaça e envia.
"""
import uuid

from lib import Fluxo

C = "$('Config').first().json"
f = Fluxo("Bela · rotinas", C + ".supabase")

f.no("A cada 10 min", "n8n-nodes-base.scheduleTrigger", 1.2,
     {"rule": {"interval": [{"field": "minutes", "minutesInterval": 10}]}}, 0, 300)
f.webhook("Vaga liberada (banco)", "bela-vaga-liberada", 0, 520)
f.codigo("Config", "rotina_config.js", 240, 400)
f.liga("A cada 10 min", "Config")
f.liga("Vaga liberada (banco)", "Config")

f.http("O que mandar agora", "={{ $json.supabase }}/rest/v1/rpc/{{ $json.funcao }}", "$json.corpo", 480, 400)
f.codigo("Escrever mensagens", "rotina_escrever.js", 720, 400)
f.cadeia("Config", "O que mandar agora", "Escrever mensagens")

f.no("Uma por vez", "n8n-nodes-base.splitInBatches", 3, {"batchSize": 1, "options": {}}, 960, 400)
f.no("Espaçar", "n8n-nodes-base.wait", 1.1,
     {"resume": "timeInterval", "amount": "={{ $json.espera }}", "unit": "seconds"},
     1200, 500, webhookId=str(uuid.uuid4()))
f.enviar("Enviar", 1440, 500)
f.redis_set("Lembrar que a Bela mandou", "bela:sent:{{ $json.key?.id ?? 'falhou' }}", "1", 600, 1680, 500,
            continua=True)
f.rpc("Registrar envio", "bela_envio_registrar",
      "{ p_item: $('Espaçar').item.json.item, p_ok: !!$('Enviar').item.json.key?.id, "
      "p_erro: $('Enviar').item.json.key?.id ? null : String($('Enviar').item.json.error?.message "
      "?? $('Enviar').item.json.message ?? 'falha no envio').slice(0, 300), "
      "p_texto: $('Espaçar').item.json.texto, p_msg_id: $('Enviar').item.json.key?.id ?? null }",
      1920, 500, continua=True)
f.liga("Escrever mensagens", "Uma por vez")
f.liga("Uma por vez", "Espaçar", saida=1)
f.cadeia("Espaçar", "Enviar", "Lembrar que a Bela mandou", "Registrar envio")
f.liga("Registrar envio", "Uma por vez")

f.nota("## Bela · rotinas\nRoda a cada 10 min para todos os studios. Horários no fuso de cada studio:\n"
       "- 7h–9h resumo do dia para a profissional (pelo WhatsApp do studio, na conversa \"Você\" dela)\n"
       "- 8h–20h mensagens para clientes, até 30 por studio por dia\n"
       "- 9h–11h reforço · 10h–19h retorno de manutenção · 18h–20h confirmação de véspera\n"
       "- sinal vencido libera o horário · 21h fecha o dia\n"
       "- confirmação e reforço saem como enquete (Confirmar / Cancelar); o voto volta pelo bela-entrada\n\n"
       "**Antes de ativar:** edite o CONFIG no nó *Config* e escolha as credenciais.", -40, -40, 520, 300, 6)
f.nota("### Sem disparo\nUma mensagem por vez, intercalando os números. Cada número manda no máximo "
       "1 mensagem a cada 40–90 s. As mensagens variam de texto.", 940, 140, 760, 140, 3)
f.nota("### Vaga liberada\nO banco chama `/webhook/bela-vaga-liberada` (pg_net, com `x-bela-secret`) quando um "
       "horário abre e há alguém na lista de espera daquele dia.", -40, 700, 520, 140, 3)

f.salvar("bela-rotinas.json", {"timezone": "America/Porto_Velho"})
