# WellFlix

## Visão geral

O WellFlix é uma plataforma voltada a conectar profissionais qualificados a pessoas que desejam melhorar a própria saúde. A proposta é oferecer acesso a conteúdos e orientações de profissionais em áreas como atividade física, nutrição e bem-estar.

O repositório é dividido em duas partes: o frontend React/Vite em `frontend/` e o backend com quatro microsserviços FastAPI em `backend/services/`. Cada microsserviço cobre um domínio, é dono do próprio banco (um schema PostgreSQL exclusivo, com migrations e seeds na pasta do serviço) e pode ser publicado individualmente no Render. Os serviços se integram por eventos Kafka e chamadas REST, sem chaves estrangeiras entre bancos. Veja [como executar e implantar os serviços](./backend/services/README.md), a [integração entre microsserviços](./docs/backend/Integra%C3%A7%C3%A3o%20entre%20microsservi%C3%A7os.md) e o [plano de implementação](./docs/backend/Plano%20de%20implementa%C3%A7%C3%A3o%20do%20backend.md).

## Estrutura

```text
frontend/                           # FRONTEND (Static Site no Render)
  ├── index.html
  ├── package.json
  ├── public/assets/
  └── src/
      ├── main.jsx                 # monta a aplicação React e importa o CSS global
      ├── App.jsx                  # estado geral, navegação e dados locais
      ├── routes/AppRoutes.jsx
      ├── pages/                   # telas por funcionalidade (inclui Settings.jsx)
      ├── components/              # componentes reutilizáveis
      ├── data/                    # conteúdo e planos estáticos
      ├── services/                # chamadas às APIs, sessão e preferências locais
      └── styles/global.css
backend/                            # BACKEND (Web Services Python no Render)
  └── services/
      ├── identidade/               # FastAPI: Sophia        (schema identidade)
      ├── conta/                    # FastAPI: Maria Eduarda (schema conta)
      ├── profissionais/            # FastAPI: Gabriel       (schema profissionais)
      ├── catalogo/                 # FastAPI: Luís          (schema catalogo)
      │   ├── migrations/           # SQL do banco do serviço
      │   └── seeds/demo.sql        # dados fictícios de demonstração
      └── shared/                   # conexão, autenticação, eventos Kafka, migrations
render.yaml                         # blueprint dos quatro serviços e do frontend
docker-compose.yml                  # PostgreSQL + Kafka para desenvolvimento local
scripts/                            # rodar_local.sh, parar_local.sh, demo_integracao.py, gerar_fotos.py
selenium/                           # testes automatizados do frontend
tests/test_moderator.py             # teste Selenium avulso do moderador (fora da suíte)
docs/                               # documentação
  ├── backend/                      # plano, arquitetura e publicação no Render
  ├── banco_dados/                  # diagramas ER e de integração, apresentações do modelo
  ├── produto/                      # especificação do produto e protótipos Figma
  ├── testes/                       # roteiros e checklists de teste
  └── entregas/                     # entregas individuais, roteiros de vídeo e apresentações
```

- **React** compõe a interface em páginas e componentes.
- **Vite** fornece o servidor de desenvolvimento e gera a versão de produção; sua configuração e dependências ficam em `frontend/`.
- **CSS** da aplicação está concentrado em `frontend/src/styles/global.css`.
- **Lucide React** fornece ícones.
- **Navegação:** `frontend/src/App.jsx` traduz caminhos em páginas e usa o histórico do navegador; `frontend/src/routes/AppRoutes.jsx` seleciona e renderiza cada tela.
- **Dados:** `frontend/src/data/content.js` e `frontend/src/data/plans.js` contêm dados estáticos. Contas, trilhas, avaliações e histórico vêm dos microsserviços.
- **Imagens:** fotos gratuitas do Pexels em tons naturais puxados para a marca (sombras verdes, vinheta escura e brilho verde; comida com cores reais) por `python scripts/gerar_fotos.py` (requer Pillow). Ficam em `frontend/public/assets/capas/` (3 por categoria, WebP 1280x800) e `frontend/public/assets/profissionais/` (8 retratos). `categoryImage` e `professionalImage`, em `frontend/src/services/wellflix.js`, escolhem a imagem a partir do id, sempre a mesma para o mesmo vídeo ou profissional. Créditos e licença: [docs/produto/Créditos das fotos.md](./docs/produto/Cr%C3%A9ditos%20das%20fotos.md).
- **Requisitos do slide (projeto final):**
  - *Tarifação:* consumo do vídeo (parcial ou completo, R$ 0,03 por minuto assistido) + uso do serviço computacional, no painel do moderador.
  - *Pagamentos:* aba **Minha fatura** no perfil, com boleto (padrão FEBRABAN, linha digitável e código de barras) e Pix (BR Code com QR) no valor da mensalidade do plano, envio por e-mail e download. A instância oficial de Identidade envia pelo Google Apps Script. O script resgata cada fatura com um código temporário de uso único e envia para o endereço da conta autenticada. Em outros ambientes, o serviço aceita Brevo ou SMTP. O boleto e o Pix são demonstrativos e nenhum valor é cobrado.
  - *Avaliação do vídeo:* aba **Minhas avaliações** (histórico de notas e comentários) e "Compartilhar no WhatsApp" em cada comentário.
  - *Gestão do banco de vídeos:* o moderador exporta (CSV/JSON) e importa vídeos; a importação só acrescenta ou atualiza.
  - *Reprodução e banda:* "Economia de dados" (automática pela conexão) adia o download até o play e avisa quando o vídeo trava. Trocar de resolução exigiria versões do vídeo (ver docs/produto/Qualidade pela banda.md).
- **Plano do atleta:** o perfil e a aba Minha fatura mostram o plano atual. O Catálogo consulta a Conta para liberar vídeos de qualquer categoria incluída na assinatura atual. A contratação demonstrativa libera o acesso mesmo com pagamento pendente. Visitantes e atletas sem acesso veem uma prévia de até 45 segundos. O Catálogo recorta seus próprios arquivos, e o player limita a prévia dos links públicos externos.
- **Explorar:** o filtro de avaliação começa desmarcado, para que vídeos recém-publicados (ainda sem nota) apareçam.
- **Assistente:** a busca do Explorar entende frases como “treino curto pra joelho” (categoria por sinônimo, duração e avaliação) direto no navegador, sem custo (`frontend/src/services/assistant.js`). O botão **Dúvidas?** abre um chat que responde na hora sobre planos, conta e trilhas e indica vídeos reais; quando o serviço de catálogo tem `ANTHROPIC_API_KEY`, as respostas passam a vir da Claude (`backend/services/catalogo/assistente.py`). O painel do chat só é baixado quando alguém o abre.
- **Preferências:** a página **Configurações** (`/configuracoes`, ícone de engrenagem no cabeçalho) guarda no `localStorage` do navegador o tema (escuro, a identidade preta com degradê verde, ou claro; também pelo botão ☀/☾ do cabeçalho), o tamanho do texto, a densidade das listas, a redução de animações, a página aberta após o login, a explicação das recomendações, a velocidade padrão do player e se ele retoma de onde parou. Nada disso altera o banco nem os microsserviços (`frontend/src/services/preferences.js`).
- **Comportamentos de demonstração:** pagamento, publicação e moderação ainda não persistem em um serviço de backend.

### Principais áreas do frontend

| Caminho | Conteúdo |
| --- | --- |
| `frontend/src/pages/` | Telas de início, exploração, detalhes de vídeo, profissionais, estúdio, moderação, trilhas, planos, checkout e cadastro/login. |
| `frontend/src/components/` | Cabeçalho, rodapé, cartões, filtros, métricas e elementos reaproveitados pelas páginas. |
| `frontend/src/routes/AppRoutes.jsx` | Seleção da página e passagem de propriedades de navegação. |
| `frontend/src/data/` | Catálogo demonstrativo de vídeos/profissionais/categorias e planos. |
| `frontend/src/styles/global.css` | Estilos globais e das telas. As cores vêm de variáveis: `:root` define o tema claro e `html[data-tema="escuro"]`, o escuro padrão. As seções do fim do arquivo cuidam da Home (hero em tela cheia, pílulas de categoria, trilho de pôsteres, passos, chamada final), do rodapé, da busca inteligente, do chat e das preferências (`html[data-texto]`, `[data-densidade]`, `[data-movimento]`). |
| `frontend/src/services/preferences.js` | Lê, valida e aplica as preferências locais do usuário. |
| `frontend/src/services/assistant.js` | Busca inteligente e respostas locais do chat; chama a IA do catálogo quando ativa. |
| `frontend/src/components/AssistantLauncher.jsx`, `AssistantPanel.jsx` | Botão flutuante e painel do chat (carregado sob demanda). |
| `backend/services/` | Quatro microsserviços FastAPI separados por domínio. |
| `backend/services/<servico>/migrations/` | Migrations do banco (schema) de cada serviço. |
| `backend/services/<servico>/seeds/` | Dados fictícios de demonstração de cada serviço. |

## Como executar

O frontend requer Node.js e npm instalados.

```bash
cd frontend
npm install
npm run dev
```

Para verificar a compilação de produção:

```bash
cd frontend
npm run build
```

Para conferir as telas antes de publicar, use `npm run dev` e abra `http://127.0.0.1:5173`.

O projeto também oferece `npm run preview` para servir localmente a compilação gerada. Execute esses comandos dentro de `frontend/`.

Para subir o backend inteiro localmente (PostgreSQL e Kafka no Docker, migrations, os quatro serviços com logs em `logs/`) e ver a integração funcionando:

```bash
pip install -r backend/services/identidade/requirements.txt
scripts/rodar_local.sh
python scripts/demo_integracao.py
```

### Publicar mudanças

O Render está ligado à branch `main`: um `git push` já republica o que mudou, e as migrations novas são aplicadas sozinhas quando o serviço sobe. Veja [como atualizar sem resubir](./docs/backend/Como%20atualizar%20sem%20resubir.md).

Detalhes em [backend/services/README.md](./backend/services/README.md) e no [modelo arquitetônico de integração](./docs/entregas/Modelo%20arquitet%C3%B4nico%20de%20integra%C3%A7%C3%A3o.md).

## Acesso de moderador

### Como acessar a moderação e o consumo dos clientes

1. No WellFlix, clique em **Entrar**.
2. No campo **Entrar como**, selecione **Moderador** e faça login com o e-mail e a senha de uma conta que tenha esse papel.
3. No cabeçalho, use **Painel Moderador** para revisar vídeos ou **Consumo dos clientes** para consultar o painel em `/moderador/consumo`.

Se você já estiver logado e sua conta tiver mais de um papel, selecione **Moderador** no menu de papéis do cabeçalho. Se a permissão acabou de ser concedida, saia e entre novamente para atualizar a sessão.

### Como conceder o papel de moderador

1. Confirme que a pessoa já tem uma conta no WellFlix e obtenha o e-mail usado no cadastro.
2. O responsável pelo banco de Identidade deve confirmar que as migrações foram aplicadas no ambiente desejado. A [migração `007_unifica_administracao_moderacao.sql`](./backend/services/identidade/migrations/007_unifica_administracao_moderacao.sql) converte as contas com o antigo papel **Administrador** em **Moderador**. Essas contas devem fazer login novamente.
3. No console SQL do PostgreSQL desse ambiente, execute a instrução abaixo com o e-mail da conta autorizada. Se o serviço de Identidade usar outro schema, substitua `identidade` nas duas referências.

   ```sql
   INSERT INTO identidade.papeis_usuario (usuario_id, papel)
   SELECT id, 'moderador' FROM identidade.usuarios
   WHERE lower(email) = lower('responsavel@exemplo.com')
   ON CONFLICT DO NOTHING;
   ```

O comando preserva os papéis atuais da conta. Se o PostgreSQL indicar que nenhuma linha foi inserida, confira se o e-mail corresponde a uma conta cadastrada e se ela já possui o papel. Depois da concessão, a pessoa pode entrar como **Moderador** e acessar os dois painéis.

## Divisão das responsabilidades entre os quatro integrantes

| Integrante | Contribuição no frontend |
| --- | --- |
| **Sophia** | Estrutura principal da aplicação e navegação entre páginas; página inicial e exploração de vídeos e profissionais; componentes de descoberta, filtros e dados de conteúdo. |
| **Maria Eduarda** | Experiência de conteúdo e evolução do atleta: detalhes dos vídeos, perfil profissional e trilhas, incluindo comentários, avaliações e organização de vídeos nas trilhas. |
| **Gabriel** | Experiência de publicação e moderação: estúdio do profissional, envio demonstrativo de conteúdo e painel para analisar, aprovar ou rejeitar vídeos. |
| **Luís** | Experiência de conta e assinatura: cadastro, login, apresentação de planos e checkout, além da cobertura dos principais fluxos de uso com testes. |
