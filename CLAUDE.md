# CLAUDE.md — FOOTERA (Football Manager Simulator)

Jogo de gerenciamento de futebol offline (estilo Football Manager/Brasfoot), **em português do Brasil**.
Stack: Electron + React + TypeScript + Vite + SQLite (`node:sqlite`, fallback `better-sqlite3`) + Zod. Alvo: Windows.
Motor separado da UI. Versão atual: ver `package.json` (0.8.0 = Fase 8 completa: 8A–8D; 0.8.1 = nome FOOTERA, logo, instalador e lapidação de interface; 0.8.2 = posições em português em todas as telas e tema escuro grafite; 0.8.3 = técnico ao vivo: vestiário, substituições, placar compacto; 0.8.4 = placar alinhado, conversa só na partida, auxiliar sugere trocas com motivo; 0.8.5 = auxiliar propõe a formação para encaixar quem entra; 0.8.6 = ME/MD/AE/AD e SA/CA, funções táticas, elenco e táticas reorganizados; 0.8.7 = janela do jogador em Táticas, secundárias plausíveis, mercado completo com filtros, estimativas que convergem e escala 1–20; 0.8.8 = base 1.2.0 com países da CONMEBOL, caixa das divisões de baixo, aposentadoria anunciada, elenco de 35, contraproposta e rescisão; 0.8.9 = contratos refeitos com tempo de jogo e renegociação a qualquer momento, desempenho (universo 7× mais rápido e em cache no disco, conexão do save mantida aberta), excluir save e abrir a pasta; 0.8.10 = Finanças com gráficos e patrocínios negociados, Diretoria com objetivos por tamanho/fase, Sala de troféus com títulos históricos e Histórico da carreira com licenças C/B/A/PRO; 0.8.11 = desempenho do banco: consultas preparadas reaproveitadas, PRAGMAs, índice das classificações, mercado em cache até a próxima escrita — ver `docs/PERFORMANCE.md`; 0.8.12 = treino por sessões semanais (grade ajustada aos jogos, modelos, sessões de goleiro), condição pós-jogo pela fadiga do jogo (~70% em 90'), recuperação não linear, ritmo de jogo, carga aguda e relatórios semanais da comissão — ver `docs/TRAINING_STAFF.md`; 0.8.13 = continentais da CONMEBOL: Libertadores, Sul-Americana e Recopa pelo regulamento real (sorteios com restrição de país, ranking de clubes, calendário do anexo, remarcação dos jogos nacionais, premiação em dólar) — ver `docs/CONTINENTAIS.md`; 0.8.14 = interface "Estádio noturno", lote 1 de 5: fundo #03050a, fonte condensada, barra superior com 6 abas, cor do clube tirada do escudo, menu, saves e Visão geral — ver `docs/INTERFACE.md`; 0.8.15 = lote 2 de 5: Elenco, ficha do jogador, Táticas, Contratos e partida (cores dos dois escudos no centro de jogo, `matchSides`); 0.9.0 = Laboratório, programa de testes à parte com janela própria e terminal — ver `docs/LAB.md`; 0.10.0 = motor de partida v2 lance a lance (posições reais no campo ao vivo, técnico muda tática, formação e funções durante o jogo, IA reage ao placar) — ver `docs/MATCH_ENGINE_V2.md`; 0.11.0 = estatísticas pós-jogo (momentum, mapa de finalizações, mapa de calor, passes e ações por jogador; migração 036) e lados do visitante corrigidos no motor v2 — ver `docs/MATCH_STATS.md`; 0.11.1 = saída de bola por trás, contagem de interceptação/desarme pela distância à bola e motor recalibrado — ver `docs/MATCH_ENGINE_V2.md`; 0.13.0 = 4ª função por posição, táticas perceptíveis ao vivo, IA que troca a formação e funções equilibradas; 0.13.1 = peso dos alas pelos atributos: desempate da bola parada sorteado, segundo atacante do lado da bola, passe procura quem joga melhor; funções recalibradas contra a referência da posição; terceira etapa: ataque total com risco de contra-ataque, empenho lido pelo motor sem a bola, segundo atacante defende do lado da bola, ferramentas de diagnóstico em `lab/debug`).

## Comandos
- `npm test` — testes (`node:test`, não Vitest). Rode sempre antes de dizer que algo funciona.
- `npm run typecheck:core` — checa só o motor/banco/serviços (sem React).
- `npm run typecheck` — checa tudo (precisa de `npm install`).
- `npm run dev` — Electron + Vite em desenvolvimento. `npm run package` — instalador Windows.
- `npm run pack -- validate|export|schema` — ferramenta de pacotes de dados (patches).
- Estilos em `src/renderer/styles/` (`index.css` define a ordem; `legacy.css` = telas ainda não redesenhadas); componentes em `src/renderer/ui/`.
- `npm run lab` — Laboratório (janela de testes à parte); `npm run lab:run -- <cenário> chave=valor` — o mesmo pelo terminal (`docs/LAB.md`). Use-o para testes específicos pedidos pelo usuário; nunca escreve nos saves.
- `npm run bench` — mede as chamadas do jogo numa cópia do save mais recente (`docs/PERFORMANCE.md`). Sem `PRAGMA optimize`/`ANALYZE` (quebra o determinismo).
- Requer Node >= 22.18 com `erasableSyntaxOnly`: imports com extensão `.ts`, **sem enums**.

## Arquitetura (detalhes em docs/ARCHITECTURE.md)
- `src/shared`: tipos, datas, `api.ts` (contrato `GameApi` + DTOs), `UserError`.
- `src/game/*`: lógica pura, determinística (`createRng` com semente). Sem I/O. `game/data-pack`: formato dos pacotes de dados e montagem do universo (base + pacotes).
- `src/database`: interface `SqlDb`, migrações numeradas, repositórios.
- `src/services/*.node.ts`: usam fs. `src/main`: IPC validado com Zod. `src/preload`.
- `src/renderer`: React; só fala com o motor via `window.api`.
- Cada save é um arquivo SQLite independente (`saves/<profileId>/<careerId>/career.db`), copiado do universo (`compileUniverse`: **base fixa `data/base`** (16 países, congelada) + pacotes de dados; ver `docs/DATABASE.md`). IDs fixos e legíveis (`shared/slug.ts`). A carreira tem semente própria só para o acaso.
- Países com simulação completa × simplificada (`countries.sim_level`): rotinas detalhadas (finanças, treino, base, mercado da IA, diretoria/vagas, partidas lance a lance) filtram por `FULL_CLUBS`/`FULL_PLAYERS` (`simLevelRepository.ts`); simplificados usam `quickResult` e evolução anual na virada.

## Regras inegociáveis (cada uma tem teste)
1. Todo dinheiro passa por `makePoster`: saldo = saldo inicial + soma do extrato, para TODOS os clubes. Moeda exibida: euro (`fmtMoney`).
2. Jogador só entra em clube vindo de outro clube/livre via `executeTransfer`; saída sem destino (fim de contrato, aposentadoria) via `releasePlayer`; base → principal (mesmo clube) via `promoteFromYouth`.
3. O tempo só avança por `moveClock`, dia a dia: mercado do dia, depois fechamento mensal. Cada país tem a sua temporada (jul–jun ou ano civil, `country_seasons`): o relógio nunca passa da virada do país do treinador, que é `startNextSeason` (ação do usuário, atômica); as viradas dos outros países acontecem dentro de `moveClock` (`autoTurnovers`).
4. Classificação é derivada das partidas, nunca armazenada.
5. Rodada simulada é atômica.
6. Determinismo por semente (mesma semente = mesmo resultado).
7. O usuário só vê **estimativas** (`estimateRange`/`estimateAttributes`) de jogadores de outros clubes; as faixas estreitam com a observação e só com 100% de conhecimento mostram o valor exato. Força, potencial e compatibilidade aparecem na escala 1–20 (`shared/scale.ts`); o motor calcula em 0–100.
8. Nomes de classes CSS são únicos (há teste de guarda).
9. Sem botão decorativo, sem dado falso, sem resultado de teste inventado; relatar o que não foi executado.

## Método de trabalho
Implementar → testar → **teste de mutação** (injetar defeito e confirmar que o teste falha) → documentar em `docs/PROGRESS.md` (funcional / pendente / não executado).
Calibrações: `docs/MATCH_ENGINE.md`, `docs/FINANCE.md` (margem anual mediana ~+2%), `docs/TRANSFERS.md`, `docs/CAREER_CYCLE.md`, `docs/SCOUTING_YOUTH.md`, `docs/TRAINING_STAFF.md` e `docs/BOARD_JOBS.md` (estabilidade em várias temporadas).
Telas React só são "verificadas" depois que o usuário roda `npm run dev`; até lá, declarar como não verificadas.

## Estado e roadmap
- Fases 1–7 concluídas (7: tela ainda não verificada no Electron). v0.7.1 = correções pós-fase 7.
- 8A (ciclo de carreira) implementada e testada; telas não verificadas no Electron. Decisão pendente do usuário: prêmios × margem financeira (ver PROGRESS.md).
- Plano acordado com o usuário: **8A ciclo de carreira → 8B olheiros/base → 8C treino/staff/médico/infra → 8D diretoria/objetivos/propostas de emprego → fase de lapidação (SEM funcionalidades novas) → Fase 9 (universo: outros países, competições continentais, dados reais importáveis por schema) → Fase 10 (export/import de saves, backups, migrações, build Windows).**
- 8A e 8B commitadas (branches `fase-8a-ciclo-de-carreira` e `fase-8b-olheiros-base`) e verificadas pelo usuário.
- 8C (treino/comissão/médico/infra) commitada no branch `fase-8c-treino-staff-medico-infra` e verificada pelo usuário.
- 8D (diretoria/objetivos/empregos) commitada no branch `fase-8d-diretoria-empregos`; Diretoria e veto verificados pelo usuário (demissão/propostas só por testes). O treinador pode ficar sem clube (`clubId = ''`).
- Lapidação em andamento (branch `lapidacao-ui`, v0.8.1): nova interface (tema escuro grafite padrão + claro), ficha do jogador, Transferências com
  negociação em 3 etapas, centro de jogo ao vivo (linha do tempo minuto a minuto no motor, só observa) em tela cheia, marca FOOTERA e instalador.
  Validação do usuário pelo `docs/CHECKLIST_VALIDACAO.md`. Saves do app instalado ficam em `%APPDATA%\football-manager-simulator` (fixado no main.ts).
- v0.8.6 commitada (funções com popup verificadas pelo usuário; validação completa em andamento): ME/MD/AE/AD e SA/CA como posições; funções táticas (`playerRoles.ts`, migração 011,
  domínio que se aprende jogando/treinando); motor rebalanceado (`ZONE_EXP` 0,35, `K.chance` 0,070). Ver PROGRESS.md.
- v0.8.7 commitada (aguardando validação completa pelo checklist 13c). **Fase 9 em andamento** (branch `fase-9-base-de-dados`): etapa 1 da base
  editável commitada (`0304652`); base fixa + simulação por divisão + nova carreira commitadas (`8cca05e`); etapa 2 (tela de pacotes, .zip), editor de dados,
  atributos de goleiro, imagens (fotos, escudos, estádios, logos de liga; etapa 3) e informativos dos atributos commitados; reputação em estrelas, atributos do treinador com efeito, escudos no jogo, campinho das funções, calendário em grade, rede social (Notícias, migração 015), Caixa de entrada (migração 016) e propostas de emprego mais raras commitados; técnicos da IA como pessoas (migração 017; parte do universo, editáveis no editor com foto, fichas do clube e do técnico) e planilhas CSV no editor commitados e verificados pelo usuário; **copas nacionais** (regras verificadas em `docs/COPAS_NACIONAIS.md`,
  motor com desempate por fase, migração 018, 14 copas) commitadas (`4340aa1`); **commitados em `2109da4`** (validados pelo usuário em 07/11/2026): temporada por país (ano civil para BRA/ARG/IRL,
  migração 019, torneio de transição, carreira começa no início da temporada do país do clube (ano civil 01/01/2026, julho 01/07/2026) com o outro calendário na metade da temporada, simulada na criação; sem torneio de transição, viradas automáticas por país), supercopas
  (`supercups.ts`, 13 países) e copas/supercopas editáveis no editor (`cups.json`, logo `images/cups`); Competições no esboço do usuário (forma,
  líderes com jogos sem sofrer gols — migração 020 —, jogos da rodada) e botão Continuar (`continueDay`, caixa de tempo que para no jogo do
  clube e em decisões); ficha completa do clube, Visão geral no esboço e conversas/promessas com jogadores e diretoria (migração 021,
  `docs/PROMISES.md`). **Estaduais e Séries C/D reais** (`docs/ESTADUAIS.md`): etapa 1 (motor de formatos, `game/format-engine`)
  commitada (`5cc0f4f`); etapa 2 (estados, "Sem divisão", base 1.1.0 com +299 clubes, Copa do Brasil de 126) commitada (`0d6bdca`); etapa 3 (Séries C e D em fases no jogo, Série D remontada na virada, migração 023) commitada (`bfb5923`); etapa 4 (calendário 2026 das séries, `brazilCalendar.ts`) commitada (`38b9bfb`); etapa 5 (estaduais no jogo) commitada (`f9ce48a`); etapa 6 (Copa do Brasil pelos estaduais, Copa do Nordeste, Copa Verde, Copa Sul-Sudeste, copas estaduais do 2º semestre; `docs/COPAS_REGIONAIS.md`) commitada; formato das Séries C/D, etiqueta do calendário e data do topo verificados pelo usuário. **Copa da Rússia** (dois caminhos, dupla eliminação; `docs/COPA_RUSSIA.md`) commitada (`6e13e0f`); Supercopa da Rússia, menu sem "Partidas" e **olheiros por tarefas de busca** (migração 025, `docs/SCOUTING_YOUTH.md`), e-mails semanais dos olheiros, departamento de scouting e rede de captação com nível e Infraestrutura em cards (migração 026, `docs/TRAINING_STAFF.md`), exportação filtrada de CSV no editor, encaixe das divisões estaduais (`fitStateDivisions`), fotos nas miniaturas, 211 nacionalidades com bandeiras (`shared/nations.ts`, `flag-icons`) e tela inicial nova commitados; **bateria de simulação (73 mil jogos) e correções do motor** (saturação suave, "tirar o pé", mentalidades, resultado rápido recalibrado; `docs/MATCH_ENGINE.md`, `engine-balance.test.ts`) commitadas. Continentais depois.
  Ver `docs/DATABASE.md`.
- A especificação original do usuário deve ficar em `docs/SPEC.md` (ver PROGRESS.md: não consta no zip).
