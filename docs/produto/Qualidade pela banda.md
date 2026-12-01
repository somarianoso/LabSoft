# Qualidade do vídeo conforme a banda (requisito 4)

O slide pede "Configuração da definição do vídeo com a banda". O navegador só troca de resolução se existirem **versões** do mesmo vídeo, e é assim que YouTube e Netflix fazem. Por isso cada aula pode ter, além do arquivo original, versões em outras resoluções.

## Como funciona

- **Banco (só acrescenta):** a migration `catalogo/008_video_versoes.sql` cria `video_versoes` e `video_versao_blocos`. O arquivo original continua em `video_arquivos` e é a qualidade **Padrão** (360p nas aulas da plataforma).
- **Enviar uma versão:** `POST /api/videos/{id}/versoes` (multipart `arquivo` + `qualidade` = 240p, 360p, 480p, 720p ou 1080p). Só o profissional dono do vídeo ou um moderador pode enviar. A altura do MP4 precisa bater com a qualidade informada, e uma versão já existente não é substituída.
- **Assistir:** `GET /api/videos/{id}/midia?qualidade=720p`. Sem essa versão, a rota entrega a Padrão. O detalhe do vídeo (`GET /api/videos/{id}`) lista as qualidades disponíveis.
- **Player:** seletor **Qualidade** com Automática, as versões do vídeo e Padrão. A troca mantém o ponto do vídeo e continua tocando.
  - *Automática:* abaixo de 1 Mbit/s (ou com "economia de dados" no aparelho), usa a menor versão; a partir de 3 Mbit/s, a maior; entre os dois, a Padrão. A velocidade vem da [Network Information API](https://developer.mozilla.org/docs/Web/API/Network_Information_API). Se o vídeo travar duas vezes durante a reprodução, desce um nível.
  - A escolha fica salva em **Configurações → Qualidade do vídeo** (Automática, Máxima, Padrão ou Econômica).
- **Economia de dados:** com conexão lenta, o vídeo só começa a baixar no play.

## Versões das aulas de demonstração

| Versão | Taxa | Aulas |
| --- | --- | --- |
| 720p | ~1,2 Mbit/s | quando a origem é Full HD (preparação física, frutas e vegetais, prato equilibrado) |
| 480p | ~0,8 Mbit/s | quando a origem tem 480p ou mais |
| Padrão (360p) | ~0,42 Mbit/s | todas |
| 240p (Econômica) | ~0,18 Mbit/s | todas |

As versões são geradas fora do servidor (o plano gratuito do Render não tem CPU para converter vídeo) e enviadas pela rota acima.
