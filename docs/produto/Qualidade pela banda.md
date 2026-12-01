# Qualidade do vídeo conforme a banda (requisito 4)

**Pergunta:** dá para adaptar a qualidade à conexão sem gerar outras versões do mesmo vídeo?

**Resposta curta:** trocar de *resolução* não dá. O navegador só consegue mudar de qualidade se existirem versões diferentes do arquivo (é assim que YouTube e Netflix fazem, com HLS ou DASH). Com um único MP4, o que se ajusta é *quando* e *quanto* baixar.

## O que foi implementado (sem novas versões)

- **Economia de dados** em Configurações: `Automático` (padrão), `Sempre` ou `Nunca`.
- No modo automático, a [Network Information API](https://developer.mozilla.org/docs/Web/API/Network_Information_API) detecta conexão lenta (2G/3G, menos de 1,5 Mbit/s ou "economia de dados" do aparelho). Nesse caso, o player usa `preload="none"`: nada é baixado até o play.
- Se o vídeo travar duas vezes para carregar, aparece um aviso explicando o que fazer.
- Os vídeos são gravados em 640×360, H.264 a cerca de 420 kbit/s, com `faststart`. Assim eles começam a tocar antes do download terminar e funcionam bem mesmo em 3G.

## Alternativas avaliadas

| Opção | Precisa de outras versões? | Prós | Contras |
| --- | --- | --- | --- |
| Economia de dados + bitrate baixo (feito) | Não | Simples, sem custo, funciona hoje | Não muda a resolução |
| Transcodificar sob demanda no servidor | Não guarda versões, mas gera na hora | Ajusta a qualidade de verdade | Usa muita CPU; inviável no plano gratuito do Render |
| Plataforma de vídeo (Cloudflare Stream, Mux, YouTube) | Gera as versões do lado dela | Qualidade adaptativa real, sem trabalho no nosso servidor | Serviço externo e custo |
| HLS com 2–3 resoluções geradas no envio | Sim | Padrão do mercado | Mais espaço no banco e processamento no envio |

**Recomendação:** para o projeto, manter a economia de dados. Se a adaptação real de resolução for obrigatória, a forma mais barata é gerar 2 resoluções no envio (o serviço de catálogo já tem PyAV) e usar HLS.
