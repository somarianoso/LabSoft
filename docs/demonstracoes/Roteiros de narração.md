# Roteiro de narração — Implantação do WellFlix

**Duração-alvo de 4min40s**, com 20 segundos de margem até o limite de cinco minutos. Leia os trechos em bloco de citação. Os horários indicam as transições sugeridas.

## 00:00–00:20 · Abertura

**Na tela.** Mostre a página inicial do WellFlix e o nome do projeto.

> Neste vídeo, apresento como implantamos o WellFlix. A interface web foi publicada em um ambiente no Render, as APIs foram distribuídas em quatro serviços independentes e a persistência usa o servidor PostgreSQL do LabSoft. Vou explicar o que motivou cada escolha.

[WellFlix em produção](https://wellflix-frontend.onrender.com/)

## 00:20–01:20 · Frontend em um ambiente

**Na tela.** Mostre estes três endereços e destaque que o domínio é o mesmo. Depois, mostre a regra de reescrita no fim de `render.yaml`.

[Explorar](https://wellflix-frontend.onrender.com/explorar) · [Estúdio do criador](https://wellflix-frontend.onrender.com/estudio) · [Painel do moderador](https://wellflix-frontend.onrender.com/moderador) · [Configuração do Render](../../render.yaml)

> Todas as rotas da interface usam um único ambiente de implantação, o site estático do WellFlix no Render. A página Explorar, o Estúdio do criador e o Painel do moderador têm caminhos diferentes no mesmo domínio. O navegador carrega a mesma aplicação React e exibe a tela correspondente ao endereço.

> O Vite gera os arquivos estáticos da interface. No Render, configuramos uma regra que entrega o arquivo inicial também quando alguém abre uma dessas rotas por um link direto. Escolhemos um único site porque os perfis compartilham componentes, navegação e sessão. Assim, publicamos a interface em um só lugar. Quando uma tela precisa de dados, o navegador chama a API correspondente.

## 01:20–02:40 · Backend em quatro ambientes

**Na tela.** Mostre os quatro endereços a seguir e abra a documentação interativa de um serviço como exemplo.

| Serviço no Render | Domínio de responsabilidade |
| --- | --- |
| [Identidade](https://wellflix-identidade-sophia.onrender.com/docs) | Cadastro, login e papéis de acesso |
| [Conta](https://wellflix-conta-maria.onrender.com/docs) | Planos, assinaturas e trilhas |
| [Profissionais e Moderação](https://wellflix-profissionais-moderadores.onrender.com/docs) | Perfis profissionais e revisão de conteúdo |
| [Catálogo](https://wellflix-catalogo-luis.onrender.com/docs) | Vídeos, categorias, reprodução e interações |

> O backend tem quatro ambientes de execução. Cada API FastAPI roda como um Web Service do Render, com endereço público e implantação próprios. Dividimos os serviços por responsabilidade no sistema e atribuímos um a cada integrante. Identidade cuida de cadastro, login e papéis. Conta cuida de planos, assinaturas e trilhas. Profissionais e Moderação gerencia os perfis e as revisões. Catálogo reúne vídeos, categorias e interações.

> Essa divisão permite publicar e verificar a saúde de cada serviço separadamente. O frontend recebe os quatro endereços na configuração do build. Entre as APIs, usamos chamadas REST quando a resposta precisa ser imediata e eventos Kafka para propagar alterações. Por exemplo, ao adicionar um vídeo a uma trilha, a Conta consulta o Catálogo para confirmar se o vídeo está publicado.

[Serviços FastAPI do WellFlix](../../backend/services/README.md) · [Integração entre microsserviços](../backend/Integra%C3%A7%C3%A3o%20entre%20microsservi%C3%A7os.md)

## 02:40–04:20 · PostgreSQL centralizado no LabSoft

**Na tela.** Mostre o diagrama do projeto. Aponte os quatro schemas do WellFlix no PostgreSQL e destaque a separação entre os serviços do Render e o servidor do LabSoft.

> Os quatro serviços usam o mesmo servidor PostgreSQL do LabSoft. Dentro dele, cada serviço mantém seu próprio schema e suas próprias migrações. Por exemplo, os cadastros ficam em Identidade e as assinaturas ficam em Conta. Cada API consulta suas próprias tabelas. A comunicação entre os serviços acontece pelas APIs e pelos eventos.

> A principal vantagem foi aproveitar a infraestrutura já disponível no laboratório. A equipe pôde integrar e testar os quatro serviços com a mesma infraestrutura de banco. Os schemas ajudaram a manter claro quem era responsável por cada tabela e permitiram que cada serviço evoluísse sua estrutura separadamente.

> A desvantagem é que os serviços compartilham a capacidade e a disponibilidade do mesmo servidor. Uma indisponibilidade do banco ou uma falha na conexão entre o Render e o LabSoft pode afetar várias APIs ao mesmo tempo. Operações pesadas em um schema também podem disputar conexões e recursos com as demais.

> Na primeira implantação, as APIs subiram, mas as rotas que consultavam o banco falhavam porque faltavam tabelas. Corrigimos isso aplicando as migrações de cada schema na inicialização do serviço. Também usamos pools para reaproveitar as conexões com o PostgreSQL e reduzir a espera na abertura de novas conexões.

[Diagrama de integração](../banco_dados/diagrama/diagrama_integracao_microsservicos.svg) · [Relato da implantação em produção](../entregas/Modelo%20arquitet%C3%B4nico%20de%20integra%C3%A7%C3%A3o.md) · [Configuração dos pools](../../backend/services/shared/database.py)

## 04:20–04:40 · Encerramento

**Na tela.** Mostre a visão geral da implantação com o site, os quatro serviços e o PostgreSQL.

> Em resumo, o WellFlix tem um site web, quatro APIs implantadas separadamente e um servidor PostgreSQL compartilhado, com um schema para cada serviço. Essa organização simplificou a publicação da interface e a administração do banco, enquanto manteve responsabilidades e implantações separadas no backend.
