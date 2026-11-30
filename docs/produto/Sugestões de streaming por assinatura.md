> **Origem:** sugestões escritas por um agente de IA que recebeu apenas um resumo do produto e da marca (sem acesso ao repositório) e montou um protótipo isolado de streaming por assinatura em HTML/CSS/JS. Os nomes de funções e seletores citados (`access()`, `.paywall`, etc.) são do protótipo, que **não** faz parte do repositório.
>
> **Já adotado no WellFlix (30/11/2026), sem mudanças no banco:**
> - Regra de plano num hook (`frontend/src/services/planAccess.js`, `usePlanAccess`), usando `GET /api/assinaturas` e `GET /api/planos`. É indicação visual: o backend ainda não bloqueia vídeo por plano.
> - Selo "Fora do seu plano" nos cards, cadeado nas categorias da home e aviso de upgrade contextual no detalhe, com a diferença de preço.
> - Selo "Novo" para vídeos dos últimos 7 dias; preço por dia nos planos; card que cresce no hover com atraso; setas do teclado no carrossel; `content-visibility` nas seções longas; `loading="lazy"` nas imagens; barra de navegação inferior no celular.
>
> **Para avaliar com a equipe:** prévia gratuita com bloqueio também no servidor (item 2), autoplay do próximo (8), onboarding de categorias do Básico (10), fluxo de cancelamento com downgrade/pausa (12) e eventos de funil (19).

# WellFlix — protótipo imersivo e sugestões

Protótipo em `index.html` + `styles.css` + `app.js` (abre direto no navegador, sem build).
A **barra "Demo"** no topo troca o plano (Sem assinatura / Básico / Pro / Premium) para ver
cada estado do paywall, refaz o onboarding e limpa os dados salvos (`localStorage`).

Atalhos: `/` abre a busca · setas ←/→, Home/End navegam nos trilhos · no player:
espaço/K (pausar), ←/→ (±10 s), C (legendas), N (próximo), Esc (sair).

---

## (a) Decisões de design e por quê

| Decisão | Onde está | Por quê |
|---|---|---|
| **Hero em tela cheia com carrossel lento (9 s), pausável** | `.hero`, `renderHero()`, `goHero()`, `scheduleHero()` | Dá o "clima de streaming" logo na entrada. Pausa no hover/foco, quando a aba está oculta, quando o usuário clica em pausar e quando o sistema pede menos movimento (WCAG 2.2.2). A troca automática não é anunciada ao leitor de tela (`aria-live="off"`); só a troca feita pelo usuário é. |
| **O botão principal do hero muda conforme o acesso** | `renderHeroContent()` | Quem tem acesso vê "Assistir agora" ou "Continuar de 10:12". Quem não tem vê "Desbloquear Yoga" e "Prévia grátis". O usuário não clica em "Assistir" para depois cair num bloqueio. |
| **O catálogo bloqueado continua visível** (cadeado discreto no cartão e trilhos fora do plano no fim da página) | `Card()` (`.tag--lock`), `renderRows()` (`catOrder`) | Esconder o catálogo esconde também o motivo para fazer upgrade. Os trilhos liberados vêm primeiro e os bloqueados depois, então a navegação não vira uma vitrine de cadeados. |
| **Paywall "vidro fosco" sobre a arte do vídeo** | `.paywall`, `renderDetail()` | O conteúdo aparece desfocado por trás, o que mantém a vontade de assistir. O texto é contextual ("Yoga não está no seu plano Básico"), mostra **a diferença de preço** (+R$ 30/mês) e quantas aulas a mais o usuário libera. Tem duas saídas: upgrade ou prévia. |
| **Prévia gratuita de 90 s com portão no fim** | `PREVIEW_LIMIT`, `seek()`, `showGate()` | Deixa a pessoa "provar" antes de pagar. Quando o portão aparece, a posição fica salva e, depois de assinar, o vídeo continua do segundo 90 (`pendingVideo` → `onb-form submit` → `openPlayer`). |
| **Amostras grátis marcadas** (`free`) | `.tag--free`, `access()` | O usuário sem assinatura tem algo para assistir de verdade. A amostra também serve de prova de qualidade dos profissionais. |
| **Uma única função de regra de acesso** | `access(v)`, `unlockedCats()` | Cartão, hero, detalhe, player e busca consultam a mesma regra. No React, isso vira um hook `useAccess`. |
| **Selo de profissional verificado e de moderação** em todo lugar | `.verified`, `.mod-note`, trilho "Aprovados pela moderação" | É o diferencial da WellFlix contra o YouTube gratuito: confiança. Mostrar o registro (CREF/CREFITO/CRN) e a data de aprovação transforma a moderação em argumento de venda. |
| **Cartão que expande com atraso (350 ms) e prévia animada após 900 ms** | `.card:hover`, `setupPreviews()` | O atraso evita o efeito de "acordeão piscando" quando o mouse só passa pelo trilho. Só acontece com `hover: hover` (mouse). No toque, o cartão abre o detalhe direto. |
| **Título sempre legível no cartão** | `.card__label` | Muitos serviços mostram o título só no hover, o que prejudica o toque e a leitura rápida. |
| **Roving tabindex nos trilhos** | `setupRails()` | Um único Tab entra em cada trilho e as setas percorrem os itens. Sem isso, chegar ao rodapé custaria mais de 60 Tabs. |
| **`<dialog>` nativo para detalhe, planos, onboarding, busca e player** | `openDialog()`, `closeDialog()` | O navegador já prende o foco, fecha com Esc e deixa o resto da página inerte. O foco volta ao elemento de origem, e também ao "mesmo" cartão depois de uma nova renderização (handler `close` do `#player`). |
| **Comparação de planos com o Pro destacado e o preço por dia** | `PlanCard()`, `.plan--featured` | Ancoragem: o Pro no meio, com destaque visual. "≈ R$ 1,97 por dia" reduz a dor do preço. O delta em relação ao plano atual aparece em cada cartão. |
| **Onboarding conectado ao plano** | `openOnboarding()`, `updateOnbCount()` | No Básico, o limite de 2 categorias fica visível ("2 de 2") e as outras opções são desabilitadas, com uma sugestão de Pro. A categoria do vídeo que levou à assinatura já vem marcada. |
| **Autoplay do próximo com contagem visível e "Cancelar"** | `onEnded()`, `.player__next .ring` | Retém o usuário dentro da trilha. Fica desligado com `prefers-reduced-motion`. Se o próximo vídeo estiver bloqueado, aparece um convite para upgrade no lugar. |
| **Arte gerada em CSS** (gradientes + silhueta + linhas de movimento) | `.art`, `art(v)` | Não há fotos. Cada categoria tem uma cor e cada vídeo varia de forma determinística (hash do título), o que dá variedade sem nenhum asset. |
| **Tokens de cor + tema claro com verde escurecido** | `:root`, `:root[data-theme="light"]` | O lima `#a3ff6b` não passa em contraste sobre branco. No tema claro, `--accent` vira `#0b7a52`. Também há suporte a `prefers-contrast: more`. |
| **Navegação inferior no celular, bottom-sheets e alvos de 48 px** | `.bottomnav`, `@media (max-width: 640px)` | Padrão de apps de streaming. O polegar alcança tudo. |

---

## (b) + (c) Sugestões priorizadas, com implementação em React (sem novas dependências)

> Convenções: "contexto" = `React.createContext`; "hook" = função `useX`. Ícones via `lucide-react`, que já está no projeto.

### ALTA prioridade

**1. Centralizar a regra de acesso (paywall) num hook**
*Conversão / consistência.* Hoje é comum cada tela decidir sozinha se o vídeo está bloqueado. Isso gera bugs como "o cartão mostra cadeado mas o player toca".
- `SubscriptionContext` com `{ plan, unlockedCategories }` vindo de `/me`.
- `useAccess(video)` → `{ ok, sample, reason: 'assinatura' | 'categoria', targetPlan }`, igual a `access()` em `app.js`.
- O componente `<Locked reason>` decide o texto. O backend **sempre** revalida (o front só melhora a experiência).

**2. Paywall contextual, com preço incremental e prévia**
*Conversão.* Trocar "Conteúdo exclusivo para assinantes" por "Yoga não está no seu Básico · +R$ 30/mês libera 6 categorias".
- `<Paywall video plan />` calcula o delta por `PLANS[target].price - PLANS[plan].price`.
- Prévia: `<video>` com `ontimeupdate` → `if (preview && t >= 90) { video.pause(); setGate(true) }`. O servidor entrega só os primeiros N segundos (manifest HLS cortado ou URL assinada com limite), para não ficar só no front.
- Guardar `pendingVideoId` em `sessionStorage`, para retomar o vídeo depois do checkout (que pode passar por Pix/boleto e voltar à página).

**3. "Continuar assistindo" confiável**
*Retenção.* É o trilho mais clicado em qualquer streaming.
- Hook `useProgress(videoId)`: grava a cada 5–10 s (throttle com `useRef` + timestamp) e em `visibilitychange`/`pagehide` via `navigator.sendBeacon`.
- Trilho: ordenar por `updatedAt`, esconder acima de 95 %, mostrar barra de progresso e "Continuar de 10:12" no botão.
- Botão "Remover do histórico" no cartão (pedido frequente de usuários).

**4. Pricing page com ancoragem e Pro destacado**
*Conversão.* Três colunas, Pro no centro com selo "O mais escolhido", preço por dia, "sem fidelidade" e os meios de pagamento (Pix e boleto pesam muito no Brasil).
- `<PlanCard plan current recommended />` reutilizado na página `/planos`, no modal do paywall e no fim da home (como `PlanCard()` no protótipo).
- Quando aberto a partir de um vídeo, o `recommended` muda para o plano que libera aquele vídeo.

**5. Acessibilidade de base no catálogo**
*Acessibilidade / SEO.*
- Usar `<dialog>` nativo para modais: `ref.current.showModal()` em `useEffect`, com escuta de `onClose` e retorno de foco (guardar `document.activeElement` num `useRef`).
- Roving tabindex nos trilhos: estado `activeIndex` no `<Rail>`, `tabIndex={i === activeIndex ? 0 : -1}`, `onKeyDown` com setas, Home e End.
- `aria-label` completo no cartão ("Título, categoria, 24 min, nota 4,8, bloqueado: fora do plano, 40 % assistido").
- Foco visível global (`:focus-visible` com `outline` de 3 px na cor do token `--focus`).
- Hook `usePrefersReducedMotion()` (`matchMedia` + listener) para desligar o autoplay do hero, a prévia no hover e o autoplay do próximo.

**6. Performance de catálogo com muitas imagens**
*Performance.*
- Posters com `loading="lazy"`, `decoding="async"`, `width`/`height` fixos (evita CLS) e `srcset` com 2–3 larguras. O primeiro poster do hero leva `fetchpriority="high"`.
- `content-visibility: auto; contain-intrinsic-size: 0 320px;` em cada `.row`: o navegador pula a renderização dos trilhos fora da tela, sem biblioteca de virtualização.
- `React.lazy` + `Suspense` para o player, o Estúdio do criador e o painel de moderação, que o atleta comum nem abre.
- Prévia em vídeo no hover: carregar o `<video preload="none">` só depois do atraso de hover e só com `navigator.connection?.saveData !== true`.

### MÉDIA prioridade

**7. Trilhas como produto (públicas, com autor e progresso)**
*Retenção / descoberta.* Trilhas públicas de profissionais ("21 dias de mobilidade") funcionam como "séries" e dão motivo para voltar todo dia.
- `<TrackCard>` com pilha de 3 posters, progresso "2 de 4" e selo público/privado (`TrackCard()`).
- Ao abrir uma trilha, tocar o primeiro vídeo não concluído (`openTrack()`). No player, passar `trackId` na URL (`/assistir/:id?trilha=:trackId`) para o "próximo" seguir a trilha.
- Adicionar à trilha a partir do detalhe com chips `aria-pressed`, mais um toast com "Desfazer" (`toggleInTrack()`).

**8. Autoplay do próximo com contagem e cancelamento**
*Retenção.* Um `useEffect` com `setInterval` de 1 s depois de `onEnded`, anel `conic-gradient` com a variável CSS `--p`, botões "Assistir agora" e "Cancelar". Desligar com movimento reduzido. Se o próximo estiver bloqueado, mostrar um mini-paywall (`onEnded()`).

**9. Busca instantânea com filtros "No meu plano", "Até 15 min" e "Amostras grátis"**
*Descoberta.*
- `useDeferredValue(query)` (React 18) no lugar de debounce manual. Normalizar acentos com `normalize('NFD')`, porque "nutricao" precisa encontrar "Nutrição".
- Filtros como chips `aria-pressed` e contador de resultados num `aria-live="polite"`.
- Atalho `/` para abrir. Estado sincronizado em `?q=` com `URLSearchParams`, para a busca poder ser compartilhada.

**10. Onboarding que escolhe as categorias do plano Básico**
*Conversão / ativação.*
- `<CategoryPicker limit={plan.categories} />` com checkboxes nativos estilizados. Ao atingir o limite, desabilitar os restantes e mostrar "Quer todas? Pro".
- Pré-marcar a categoria do vídeo que motivou a assinatura.
- Regra de produto sugerida: permitir trocar 1 categoria por mês no Básico, o que reduz o arrependimento e o churn.

**11. Confiança como argumento de venda**
*Conversão.* Mostrar o registro profissional, "Aprovado pela moderação em 27/11/2026" e a resposta do profissional nos comentários (selo "Profissional"). Na landing pública: "Todos os vídeos revisados por especialistas antes de ir ao ar". É só exibir os dados que o backend de moderação já tem.

**12. Estados de cancelamento e retenção**
*Retenção.* Antes de cancelar, oferecer **downgrade** (Pro → Básico mantendo 2 categorias), **pausa de 1 mês** e um resumo do que a pessoa perde ("Você tem 3 trilhas e 12 aulas em andamento"). É uma página simples com três `<PlanCard>` e um formulário de motivo.

**13. Lembretes do Premium visíveis antes da compra**
*Conversão do Premium.* Botão "Seguir profissional" com o sino (`Bell` do lucide). Para quem não é Premium, o clique abre um mini-paywall: "No Premium você recebe no WhatsApp quando Bianca publicar". Isso mostra o benefício no momento em que ele faz sentido.

### BAIXA prioridade

**14. Dark/light com tokens e `color-mix`**: os temas já estão no CSS do protótipo. Em React, `data-theme` no `<html>` via `useEffect` e persistência em `localStorage` com `try/catch`. Na primeira visita, respeitar o tema do sistema (`prefers-color-scheme`); a marca pede escuro como padrão.

**15. Player: velocidade, legendas e capítulos**: capítulos no detalhe (`.ep-list`) que abrem o player no tempo certo (`data-at`). Em React, `videoRef.current.currentTime = at`. Legendas com `<track kind="captions" srclang="pt-BR">`, que o profissional envia no Estúdio. Velocidade via `playbackRate`. Esconder os controles por inatividade (`pokeIdle()`).

**16. Top 10 com numeral grande**: dá variedade visual e serve de prova social (`.rank__n`). É só CSS: `-webkit-text-stroke` e margem negativa.

**17. Microcopy de preço**: "≈ R$ 1,97 por dia", "+R$ 30/mês em relação ao seu plano" e "Cancele quando quiser" perto de todo CTA de compra. Formatação com `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`.

**18. Skeletons em vez de spinners**: `<RowSkeleton>` com o mesmo `aspect-ratio` dos cartões e um shimmer em CSS (desligado com movimento reduzido), enquanto o `fetch` do catálogo carrega.

**19. Medição**: eventos simples (`paywall_view`, `preview_start`, `preview_gate`, `plan_select`, `checkout_start`, `continue_click`) enviados com `navigator.sendBeacon('/api/eventos', JSON.stringify(evt))`. Sem SDK de analytics, já dá para medir o funil do paywall.

---

## Como portar o protótipo para React (mapa rápido)

| Protótipo (`app.js`) | Componente/hook React sugerido |
|---|---|
| `access()`, `unlockedCats()` | `useAccess(video)` + `SubscriptionContext` |
| `Card()` | `<VideoCard video />` (botão principal + painel `.card__pop`) |
| `Row()` + `setupRails()` | `<Rail title items renderItem />` com roving tabindex e setas |
| `setupPreviews()` | `useHoverIntent(ref, 900)` → `isPreviewing` |
| `renderHero()` / `scheduleHero()` | `<Hero items />` + `usePrefersReducedMotion()` + `usePageVisibility()` |
| `renderDetail()` + `.paywall` | `<VideoDetailDialog id />` + `<Paywall />` |
| `PlanCard()` / `openPlans()` | `<PlanCard />`, `<PlansDialog contextVideo />` |
| `openOnboarding()` | `<CategoryPicker limit />` |
| `openPlayer()`, `seek()`, `showGate()`, `onEnded()` | `<Player />` com `useProgress`, `usePreviewGate`, `<UpNext />` |
| `openSearch()` / `runSearch()` | `<SearchDialog />` com `useDeferredValue` |
| `toast()` | `ToastContext` com `aria-live="polite"` e ação "Desfazer" |
| `openDialog()` / `closeDialog()` | `useDialog(ref)` (`showModal` + retorno de foco) |
