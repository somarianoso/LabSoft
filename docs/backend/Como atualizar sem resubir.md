# Como atualizar a plataforma publicada sem resubir tudo

Os serviços no Render ficam ligados à branch `main` do GitHub. Por isso, publicar uma mudança é **só dar push**: não é preciso recriar serviços, banco ou variáveis de ambiente.

## O que acontece em cada tipo de mudança

| O que mudou | O que fazer | O Render faz sozinho |
| --- | --- | --- |
| Só frontend (`frontend/`) | `git push` na `main` | Rebuild do Static Site `wellflix-frontend` (~1–2 min). |
| Código de um microsserviço | `git push` na `main` | Redeploy do Web Service; as APIs continuam com as mesmas URLs. |
| Nova migration (`backend/services/<servico>/migrations/NNN_*.sql`) | `git push` na `main` | Ao subir, o serviço aplica **só as migrations novas** (`shared/migrate.py` registra cada uma em `<schema>.schema_migrations`). Os dados existentes continuam no banco. |
| Variável `VITE_*_API_URL` | Alterar em **Environment** no Static Site | Precisa de **Manual Deploy → Deploy latest commit**, porque o Vite grava as URLs no build. |
| Variável de um microsserviço | Alterar em **Environment** do serviço | Reinicia o serviço com a configuração nova. |

> Se o **Auto-Deploy** estiver desligado num serviço (Settings → Build & Deploy), use **Manual Deploy → Deploy latest commit**. Continua sendo só um clique; nada é recriado.

## Ligar o chat com IA (opcional)

1. Crie uma chave em https://platform.claude.com (Settings → API keys).
2. No Render, abra **wellflix-catalogo → Environment**, adicione `ANTHROPIC_API_KEY` com a chave e salve. O serviço reinicia sozinho; não precisa de deploy do frontend nem de migration.
3. Abra `https://<seu-catalogo>.onrender.com/api/assistente/status`: deve mostrar `"ia": true`. No site, o chat passa a exibir “Respostas com IA”.

Para desligar, apague a variável. O chat volta às respostas locais sem quebrar nada. Para reduzir o custo, defina `ASSISTENTE_MODELO=claude-haiku-5-5`.

> Se o serviço foi criado pelo Blueprint (`render.yaml`), a variável já aparece listada sem valor; basta preenchê-la. A biblioteca `anthropic` entra pelo `requirements.txt` do catálogo no próximo deploy.

## Fluxo recomendado

```bash
# 1. veja a mudança localmente
cd frontend && npm run dev          # abre http://127.0.0.1:5173

# 2. confira o build e os testes
npm run build && npm test

# 3. publique
git add -A && git commit -m "feat(frontend): ..." && git push
```

Depois acompanhe o deploy em **Events** no painel do Render. Se algo der errado, use **Rollback** na versão anterior: o banco não volta junto, mas as migrations só adicionam estruturas, então a versão anterior do código continua funcionando.

## Regras para não precisar resubir o banco

- Nunca edite uma migration já publicada. Crie um arquivo novo com o próximo número.
- **Migrations só adicionam:** tabelas, colunas com `DEFAULT`, índices, linhas. Não apague colunas, tabelas ou dados, nem restrinja valores já usados; para aposentar algo, deixe de usar no código e mantenha a estrutura.
- Prefira mudanças aditivas (`CREATE TABLE`, `ADD COLUMN ... DEFAULT`), que não quebram a versão anterior do código.
- O assistente lê apenas vídeos e categorias que já existem; ele não cria tabelas.
- Preferências de interface (tema, densidade, velocidade do player) **não** vão para o banco: ficam no `localStorage` (veja `frontend/src/services/preferences.js`). Assim a dinâmica entre os microsserviços não muda.
- **Não rode o seed de demonstração no Render.** Os vídeos de `catalogo/seeds/demo.sql` apontam para o bucket de exemplos do Google, que hoje responde 403; eles voltariam ao site quebrados. As aulas reais estão no banco do Render (ver docs/produto/Créditos dos vídeos.md). Vídeos com link quebrado devem ser **arquivados** pela moderação, não apagados.
- `seeds/demo.sql` só roda manualmente, com `--seed-demo --confirm-demo-database`. O deploy nunca roda seed.
