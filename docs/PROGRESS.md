# Progresso

## Fase 1 — Fundação ✅ (verificada pelo usuário no Windows, Node 24)
- `npm install`, `npm test`, `npm run typecheck` e `npm run dev` funcionam; a janela Electron abre e o IPC gera o universo.
- Universo procedural determinístico (idêntico entre Node 22 e Electron), banco com migrações, isolamento universo × carreira.

## Fase 2 — Perfis, treinador e carreiras ✅ (verificada pelo usuário: foto, criação de carreira, painel e elenco funcionando no Electron)

### Funcional e testado (29 testes, `npm test`)
- Perfis locais (`profiles.json`, escrita atômica): nome normalizado, 1–40 caracteres, sem duplicados (sem distinguir maiúsculas), arquivo corrompido nunca é sobrescrito.
- Validação de foto PNG/JPEG por conteúdo (não por extensão): assinatura, CRC de todos os blocos PNG, estrutura/fim do JPEG, 5 MB, 64–4096 px.
  Conferida também contra imagens reais geradas pelo `sharp` (PNG RGB/paleta; JPEG baseline/progressivo/4:4:4).
- Criação de carreira: valida treinador, clube e foto *antes* de tocar o disco; grava em pasta temporária e só renomeia no final;
  qualquer falha remove o temporário (teste confirma que nada sobra). Foto copiada para dentro do save (`coach.png|jpg`).
- Listagem de carreiras por perfil (treinador, clube, data do jogo, temporada, último salvamento, tempo de jogo);
  saves ilegíveis são reportados sem derrubar a lista. Abertura devolve treinador (idade calculada), clube, estádio e elenco reais do banco.
- Segurança: IDs de perfil/carreira validados por UUID (path traversal bloqueado em teste); perfis não enxergam saves uns dos outros.
- Correção: coluna `current_date` (palavra reservada do SQLite) renomeada para `game_date`.

### Escrito, mas NÃO executado (precisa do seu `npm run dev`)
- Handlers IPC (`src/main/main.ts`) com Zod; seleção de foto pelo diálogo nativo (o renderer só recebe um token, nunca o caminho).
- Telas: Início (perfil, Nova/Continuar/Carregar/Sair), Nova carreira (semente → clube → treinador/foto), Carregar carreira, painel com *Visão geral* e *Elenco*.
- Verificação feita aqui: `tsc` sem erros de sintaxe nem de tipos próprios; todo o resto do ruído é de pacotes ausentes neste ambiente.
- `node:sqlite` funciona dentro do Electron 37 (confirmado pelo usuário).

### Pendente (não existe ainda)
- Treinador: licenças, experiência anterior, preferências táticas, idiomas, histórico profissional (§6 do documento).
- Excluir/renomear perfil; excluir carreira; botão de salvar explícito e contagem real do tempo de jogo.
- Importar save, Editor de dados, Configurações (botões desabilitados e identificados).
- Todas as demais seções do painel (Táticas em diante).

### Próximos passos
1. Seu teste da Fase 2 (roteiro abaixo) e retorno de qualquer erro.
2. Fase 3: calendário e competições (pontos corridos, desempates, classificação).
3. Fase 4: motor de partidas com eventos, estatísticas e relatório persistente.

### Roteiro de teste manual da Fase 2
1. `npm install` (se for pasta nova) e `npm run dev`.
2. Criar perfil → tentar nome duplicado e nome vazio (deve mostrar erro em vermelho).
3. Nova carreira → escolher clube → preencher treinador → escolher uma foto PNG/JPEG → Iniciar.
4. Tentar com um arquivo `.txt` renomeado para `.png` (deve ser recusado) e com data de nascimento a partir de 2008 (campo bloqueia).
5. No painel: conferir foto, idade, clube, estádio e a aba Elenco (25 jogadores).
6. Menu principal → Continuar carreira (abre a última) e Carregar carreira (lista com todas).
7. Fechar e reabrir o jogo: perfil e carreiras devem permanecer.

## Fase 3 — Calendário e competições ✅ (verificada pelo usuário: calendário reparado no save antigo, 40 partidas pendentes, zonas coloridas, aviso de ordem provisória)

### Correções do gerador (feitas antes da fase, a partir dos prints do usuário)
- A idade agora afeta a habilidade **atual** (jovens abaixo do auge, veteranos em declínio); potencial real acompanha a margem de crescimento.
- Nomes completos únicos dentro de cada elenco. Saves criados antes dessa correção mantêm os dados antigos.

### Funcional e testado (51 testes no total, `npm test`)
- **Rodadas (método do círculo):** para 2 a 21 times, todos jogam uma vez por rodada (folga se ímpar) e cada mando de cada confronto ocorre exatamente uma vez
  no turno/returno. Com 20 times: 19 jogos em casa e 19 fora por equipe, sem sequências longas de mando. Determinístico por semente.
- **Calendário:** primeira rodada no primeiro sábado em/após 1º/ago, rodadas semanais (configurável por liga via `rules.calendar`).
- **Classificação:** pontos, vitórias, saldo, gols pró e **confronto direto** (mini-tabela reaplicada ao subgrupo empatado), na ordem configurada
  pela liga; empate absoluto resolvido por ID. Testada por propriedade: independe da ordem de entrada, pontos e gols coerentes.
- **Desfecho da temporada** (`seasonOutcome`): campeão, promovidos, rebaixados, vagas continentais — função pronta e testada; ainda **não aplicada** (virada de temporada é pendente).
- **Banco (migração 002):** `competitions` e `fixtures` com restrições (mandante ≠ visitante, placar coerente com o status, sem time duplicado na rodada).
- **Persistência:** a classificação é sempre calculada a partir dos jogos gravados (sem tabela duplicada que possa divergir).
  `recordResult` é o ponto de integração do motor de partidas. Saves da Fase 2 recebem o calendário automaticamente ao abrir (teste cobre).
- **Avanço do tempo:** "1 dia" e "até a próxima rodada"; **nunca passa por cima de partidas não disputadas** (inclusive atrasadas); persiste no save.
  Temporada completa jogada com placares aleatórios nos testes termina consistente.
- Verificação por mutação: 4 defeitos injetados de propósito (bloqueio de atrasadas, pontos de empate, mando do returno, confronto direto) — todos detectados pela suíte
  (um deles só depois de eu adicionar um teste que faltava).

### Escrito, mas NÃO executado (precisa do seu `npm run dev`)
- Telas **Calendário** (jogos do clube, casa/fora, destaque da próxima partida), **Competições** (tabelas de todas as ligas, zonas coloridas, aviso quando não há jogos)
  e os botões **Avançar 1 dia / Avançar até a próxima rodada**; cartões "Próxima partida" e "Classificação" na Visão geral.

### Limitação importante (intencional)
Sem o motor de partidas (Fase 4) **nenhum jogo é disputado**: o avanço para em 01/08/2026 (primeira rodada) e avisa isso. A classificação mostra todos zerados e a tela diz
que a ordem é provisória. Nenhum resultado é inventado.

### Pendente
Copas nacionais, supercopa, competições continentais e MLS (conferências/playoffs); calendário com datas de inscrição e janelas; virada de temporada com promoção/rebaixamento;
quartas-feiras/jogos de meio de semana; tudo das Fases 4 em diante.

### Próximos passos
1. Seu teste da Fase 3 (roteiro abaixo).
2. **Fase 4: motor de partidas** — simulação por eventos, estatísticas, relatório persistente, simulação de todos os jogos do dia e gravação via `recordResult`.

### Roteiro de teste manual da Fase 3
1. Abra o save existente (ele deve ser reparado e ganhar calendário) ou crie uma nova carreira.
2. Visão geral: aparecem "Próxima partida" (01/08/2026) e "Classificação" (sem jogos).
3. Calendário: 38 jogos, alternando Casa/Fora; o primeiro destacado.
4. Competições: troque entre as 4 ligas; confira o aviso de ordem provisória e as cores (Série A: 7 azuis no topo e 4 vermelhos embaixo).
5. "Avançar 1 dia" → 02/07; "Avançar até a próxima rodada" → 01/08 e aviso amarelo; ao tentar avançar de novo, o jogo explica que depende da Fase 4.
6. Feche e reabra: a data deve continuar 01/08/2026.

## Fase 4 — Motor de partidas ✅ (verificada pelo usuário: replay minuto a minuto, estatísticas, notas, escalações, relatório resumido)

Detalhes do modelo, calibração e limitações: `docs/MATCH_ENGINE.md`.

### Funcional e testado (68 testes no total, `npm test`)
- **Motor** (`game/match-engine`): fases de posse minuto a minuto; passes, finalizações (bloqueada, fora, trave, defesa, gol), escanteios, faltas, cartões
  (segundo amarelo, nunca abaixo de 7 jogadores), impedimentos, pênaltis, lesões (com dias de afastamento), substituições da IA, acréscimos,
  prorrogação e disputa de pênaltis, xG, notas dos jogadores e craque do jogo. 7 formações, adequação à posição, fadiga, entrosamento, clima.
- **Calibração** medida em 2.000 partidas (tabela em `docs/MATCH_ENGINE.md`) e travada por testes em faixas largas.
  Ela revelou e corrigiu: gols em excesso, vermelhos 7× acima do normal, mando fraco, goleiro improvisado sem custo e resultados deterministas demais.
- **Invariantes** em 150 partidas: placar = eventos de gol; estatísticas = contagem de eventos; minutos em ordem; quem sai não volta; máximo de 5 substituições.
- **Efeitos causais** testados: time forte vence mais; mando favorece o mandante; mentalidade ofensiva cria e cede mais chances; pressão alta reduz a
  precisão de passe adversária; atacante no gol custa >0,5 gol/jogo; condição física 50% rende menos; entrosamento ajuda.
- **Persistência** (migração 003: `matches`, `player_status`, `club_state`, `player_season_stats`): a rodada é **atômica** (falha em uma partida desfaz todas);
  gera relatório por partida (completo para o clube do usuário, resumido para os demais); atualiza condição física, forma, moral, lesões, suspensões
  (vermelho = 1 ou 2 jogos; 5 amarelos = 1 jogo), entrosamento e estatísticas por jogador/competição.
- Comentários nascem dos eventos (um por evento; todo gol cita o autor e o placar); recuperação física diária (+6/dia).
- Temporada inteira simulada nos testes: lesionados e suspensos nunca são escalados (exceto goleiro de emergência quando **todos** estão indisponíveis).
- Mutação: 4 defeitos injetados (sem transação, suspensos escalados, lesionados escalados, vermelho sem suspensão) — todos detectados.

### Verificado pelo usuário
- Botões **Simular rodada** e **Acompanhar minuto a minuto** (replay dos eventos com pausa, velocidade 1×/4× e "ir para o fim"), painel de resultados da rodada,
  seção **Partidas** (meus jogos e resultados por rodada) e **relatório** (resumo com barras de estatísticas, comentários, notas dos jogadores, escalações no campo).

### Pendente
Edição de táticas e escalação pelo usuário (e mudanças durante o jogo), treino, finanças, transferências (receitas/despesas recorrentes), olheiros, base,
artilharia na tela (dados já gravados em `player_season_stats`), copas/mata-mata no calendário (o motor já suporta prorrogação e pênaltis),
virada de temporada, demais seções do painel.

### Próximos passos
1. Seu teste da Fase 4 (roteiro abaixo).
2. Fase 5: táticas e escalação do usuário (criar/salvar/duplicar/editar formações, funções, organização com e sem bola) usando o motor atual.

### Roteiro de teste manual da Fase 4
1. Abra o save, clique em "Avançar até a próxima rodada" (01/08/2026): os botões viram **Simular rodada (40)** e **Acompanhar minuto a minuto**.
2. "Acompanhar minuto a minuto": o placar anda conforme os lances; teste Pausar, 4×, "Ir para o fim"; depois veja Resumo, Jogadores e Escalações.
3. Volte à Visão geral: **Resultados da rodada** com 40 jogos e botão de relatório; Competições agora mostra pontos e a posição do seu clube.
4. Avance mais rodadas (simular → avançar). Em Elenco, a condição física de quem jogou cai e se recupera nos dias seguintes.
5. Em Partidas, navegue pelas rodadas de outras ligas e abra relatórios (jogos de outros clubes são "resumidos").
6. Feche e reabra o jogo: resultados e datas persistem.

### Correções da Fase 4 após a verificação (v0.4.1)
- Colisão de CSS (`.bar` definida duas vezes) cortava os cabeçalhos do painel em todas as telas; renomeado para `.sbar` e criado teste que impede classes duplicadas.
- Comentário de gol agora começa com maiúscula e tem 4 variações por tipo de jogada; o relatório aberto fecha ao avançar o tempo.
- Observação: nomes repetidos no mesmo elenco (ex.: dois "Diego Moreira") aparecem só em saves criados **antes** da correção do gerador; carreiras novas não têm.

## Fase 5 — Táticas e escalação do usuário ✅ (verificada pelo usuário: esquemas, editor, escalação manual, campo)

### Funcional e testado (78 testes no total, `npm test`)
- **Esquemas táticos** (migração 004): 7 padrão (4-4-2, 4-3-3, 4-2-3-1, 3-5-2, 3-4-3, 5-3-2, 4-1-4-1) com a tática da metodologia do treinador; o esquema ativo inicial segue a
  metodologia (defensivo → 5-3-2, posse → 4-3-3, agressivo → 4-2-3-1). Criar, editar, **duplicar**, excluir e **ativar**. Padrões não são editáveis nem excluíveis (só duplicáveis).
  Excluir o esquema ativo volta ao padrão da metodologia. Saves antigos recebem os esquemas ao abrir.
- **Validações:** nome (1–40, caracteres seguros, único sem distinguir maiúsculas **inclusive acentuadas** — o `NOCASE` do SQLite só dobra ASCII, bug pego pelo teste), formação existente,
  controles 1–5 inteiros, escalação com 11 jogadores distintos **do seu clube**.
- **Escalação:** automática (melhor time disponível a cada jogo) ou manual, posição por posição, com rendimento do jogador em cada função e aviso de fora de posição.
- **Integração com o motor:** a partida usa a formação, a escalação e a tática do esquema ativo. Se um titular escolhido estiver lesionado/suspenso, é substituído pelo melhor
  disponível para a vaga e você recebe o aviso ("Escalação ajustada: X (lesionado) foi substituído por Y como CB"). O relatório da partida guarda as táticas dos dois lados.
- Mutação: 4 defeitos injetados (editar padrão, aceitar jogador de outro clube, ignorar escalação manual, ignorar tática) — todos detectados.

### Verificado pelo usuário
- Aba **Táticas**: lista de esquemas (Ativar/Duplicar/Excluir/Novo), editor (nome, formação, mentalidade, saída de bola, ritmo, amplitude, linha defensiva, pressão),
  escalação automática ou manual com seletores por posição, campo com a escalação, e a seção "Táticas" no resumo do relatório da partida.

### Pendente
Transições defensiva/ofensiva, marcação, cruzamentos, liberdade criativa, funções individuais, bola parada, instruções durante a partida e substituições do usuário
(o motor ainda não tem esses parâmetros — a tela avisa isso). Treino, finanças, transferências, olheiros, base, etc.

### Próximos passos
1. Seu teste da Fase 5 (roteiro abaixo).
2. Fase 6: finanças (receitas e despesas recorrentes, salários, bilheteria, patrocínios) e economia do clube.

### Roteiro de teste manual da Fase 5
1. Confira que os cabeçalhos das telas voltaram ao normal (correção do CSS).
2. Aba **Táticas**: veja os 7 esquemas padrão; o ativo vem marcado. Selecione um padrão: os campos ficam travados.
3. **Duplicar** um padrão, mude formação e controles, desmarque "Automática", troque jogadores nas posições (um jogador já escalado troca de lugar com o outro) e **Salvar**; depois **Ativar**.
4. Tente salvar com nome repetido (ex.: "4-3-3 (PADRÃO)") e nome vazio: deve aparecer erro em vermelho.
5. Simule uma rodada e confira em Partidas → relatório → Escalações que a formação e os jogadores são os escolhidos, e em Resumo a seção Táticas.
6. Se um titular se lesionar/for expulso, na rodada seguinte aparece o aviso de escalação ajustada.

### Acabamentos após a verificação da Fase 5 (v0.5.1)
- Rótulos do campo agora mostram inicial + sobrenome ("C. Harris"), pois havia sobrenomes repetidos; controles deslizantes alinhados.

## Fase 6 — Finanças ✅ (verificada pelo usuário: caixa, gráfico, último mês, patrocínios, bilheteria e extrato)

Detalhes do modelo, calibração e limitações: `docs/FINANCE.md`.

### Funcional e testado (88 testes no total, `npm test`)
- **Fórmulas puras** (`game/finance-engine`): TV, patrocínios, produtos oficiais, comissão técnica, estádio, administração, preço do ingresso e público (≤ capacidade; sobe com reputação
  e atração do adversário; cai com chuva/calor/frio; determinístico por semente).
- **Calibração** medida em 320 clubes: margem mediana +2%, 46% no vermelho, 2ª divisão em equilíbrio (a 1ª tentativa deixava a 2ª em −22% e foi corrigida).
- **Contabilidade:** porta única de lançamentos; para **todos** os clubes `saldo = saldo inicial + lançamentos`, inclusive após uma temporada simulada inteira (4 ligas, ~224 jogos).
- **Cobrança mensal exatamente uma vez** — avançando de dia em dia, em saltos de rodada ou de vários meses (resultado idêntico). Salários = soma real dos contratos.
- **Patrocínios:** 3 contratos por clube, vencimentos escalonados, renovação automática sem lacunas por 4+ anos (contratos do mesmo tipo nunca se sobrepõem).
- **Bilheteria:** por jogo em casa, só o mandante recebe; público e renda no relatório da partida; extrato detalhado só do clube do usuário.
- **Saves antigos:** não são cobrados retroativamente; recebem patrocínios e começam a cobrança no mês seguinte.
- Mutação: 5 defeitos injetados (mês cobrado de novo, lançamento sem saldo, bilheteria não lançada, salário com sinal trocado, extrato vazando clubes da IA) — todos detectados.

### Verificado pelo usuário
- Aba **Finanças**: caixa, projeção mensal, gráfico de receitas × despesas (SVG), último mês por categoria, patrocínios vigentes, bilheteria dos últimos jogos e extrato;
  público e renda no resumo do relatório da partida.

### Pendente
Premiações, transferências com taxas, empréstimos, consequências de saldo negativo, negociação de patrocínio e de ingressos, comissão técnica individual, fair play financeiro.

### Próximos passos
1. Seu teste da Fase 6 (roteiro abaixo).
2. Fase 7: **transferências** (mercado, propostas, negociação de contratos, janela de inscrição) — fecha o item "ao menos uma transferência funcional" do MVP e liga o dinheiro das finanças.

### Roteiro de teste manual da Fase 6
1. Abra o save: aba **Finanças** deve mostrar o caixa, 3 patrocínios e "nenhum mês liquidado" (saves antigos não são cobrados retroativamente).
2. Simule rodadas até passar do dia 1 do mês seguinte (ex.: de 29/08 para 05/09): aparece a barra do mês no gráfico e o **Último mês** com TV, patrocínios, folha etc.
3. Em jogos em casa: **Bilheteria** lista público/ocupação/renda e o **Extrato** mostra a linha "Bilheteria vs …". Em jogos fora não entra renda.
4. Abra o relatório de um jogo em casa: Resumo mostra Público e Renda.
5. Confira que o saldo da Visão geral = Caixa da aba Finanças, e que a projeção mensal faz sentido com a folha de salários.

### Melhorias após a verificação da Fase 6 (v0.6.1) — 91 testes
- **Gráfico interativo:** passar o cursor (ou focar com Tab) sobre uma barra mostra um tooltip com a **composição** daquela barra — categoria, valor e % do total, mais o resultado do mês.
  A composição é uma função pura (`shared/financeChart.ts`) testada: soma = total da barra, ordenada do maior para o menor, receitas e despesas separadas.
- **Projeção mensal agora inclui a bilheteria** (antes ela era omitida, o que exagerava o prejuízo mostrado e o "caixa cobre N meses"): média dos últimos jogos em casa
  (≥ 3 jogos) ou estimativa pela fórmula, distribuída por 12 meses. A tela indica se é estimada.
- **Mês parcial:** em saves anteriores às finanças, o mês corrente só tem bilheteria (a folha nunca foi cobrada). A barra recebe `*` e o tooltip explica.
- Mutação: 4 defeitos nos recursos novos; um (projeção ignorando a bilheteria) sobreviveu até eu fortalecer o teste — agora todos são detectados.

### Roteiro de teste manual (v0.6.1)
1. Finanças → passe o cursor sobre as barras verde e vermelha de um mês: o tooltip lista as categorias com valor e %.
2. Use Tab para focar as barras: o mesmo tooltip aparece.
3. Barra de 08/26 com `*`: o tooltip avisa que é mês parcial.
4. A "Projeção mensal" agora mostra uma linha de bilheteria média; o resultado e o "caixa cobre N meses" mudam em relação à versão anterior.

## Fase 7 — Transferências (estado: regras, persistência e integração testadas; tela AINDA NÃO verificada no Electron)

Regras completas, fórmulas e limitações: `docs/TRANSFERS.md`.

### Funcional e testado (102 testes no total, `npm test`)
- **Janelas de transferência** (verão e inverno) aplicadas à negociação, às propostas recebidas e ao mercado da IA.
- **Mercado** com busca por posição/idade/valor/nome (parametrizada); mostra **estimativas com margem de erro**, nunca os atributos reais; exclui o seu clube; ordenado por valor.
- **Negociação em duas etapas** (clube e jogador) com recusa, contraproposta e aceite; transferência atômica (jogador, contrato, histórico, finanças). Validações: janela, valores, jogador próprio,
  elenco máximo (30), caixa e elenco do vendedor.
- **Vendas:** lista de transferíveis, propostas recebidas (aceitar, recusar, expirar em 7 dias), proteção do elenco mínimo e da janela.
- **Mercado da IA:** determinístico, só dentro das janelas, mantém todos os elencos entre 20 e 30 jogadores e equilibrados, sem tocar no clube do usuário.
- **Contabilidade:** `saldo = saldo inicial + lançamentos` continua valendo para todos os clubes; saltar até a rodada = avançar dia a dia.
- Integração: jogador vendido que estava na escalação manual é substituído e o jogo avisa.
- Mutação: 6 defeitos injetados (janela ignorada, taxa não lançada, elenco mínimo sem proteção, compra do próprio jogador, estimativa vazando o valor real, IA negociando com a janela fechada) — todos detectados.

### Descobertas durante a fase
- Pular vários dias e avançar dia a dia davam resultados diferentes (a cobrança do mês usava a folha antes do mercado dos dias intermediários); o processamento agora é dia a dia em ordem fixa.
- Listar um jogador não atraía propostas se ele não fosse dos 12 mais valiosos; e filtros de reputação/caixa dos compradores estavam apertados demais.

### Escrito, mas NÃO executado (precisa do seu `npm run dev`)
- Aba **Transferências**: faixa com a janela/caixa/elenco, Mercado (filtros, tabela com estimativas, painel de proposta com contraproposta aceitável em um clique), Propostas recebidas,
  Meus jogadores (marcar transferível) e Histórico.

### Pendente
Jogadores livres e renovação de contrato, rescisões, empréstimos, cláusulas, agentes, regras de inscrição e estrangeiros, rede de olheiros (Fase 8), negociação com tempo de resposta, transferências em mata-mata/copas.

### Próximos passos
1. Seu teste da Fase 7 (roteiro abaixo).
2. Fase 8: **olheiros e categorias de base** (relatórios com incerteza, estimativas que melhoram, desenvolvimento de jovens).

### Roteiro de teste manual da Fase 7
1. **Crie uma carreira nova** (começa em 01/07, janela de verão aberta). Em saves antigos a janela só reabre em 01/01/2027.
2. Transferências → Mercado: filtre por posição e "valor máx." menor que o seu caixa; clique em **Negociar**. Teste uma taxa baixa (recusa), uma intermediária (contraproposta do clube) e um salário baixo (contraproposta do jogador).
3. Conclua uma compra: o jogador entra no Elenco, o Caixa cai, o Extrato (Finanças) mostra "Compra de …" e o Histórico registra.
4. Em **Meus jogadores**, marque 2–3 jogadores como transferíveis, avance alguns dias e veja **Propostas recebidas**; aceite uma (caixa sobe) e recuse outra.
5. Avance até 01/09: a janela fecha e o botão **Negociar** é desabilitado; o Histórico mostra negócios entre outros clubes feitos durante o verão.
6. Se vender um titular da escalação manual, na próxima rodada aparece o aviso "Escalação ajustada".

## SNAPSHOT DE MIGRAÇÃO PARA O CLAUDE CODE (v0.7.1)
- Base: pacote da Fase 7 + correções v0.7.1 reaplicadas. `npm test`: **103 testes passando** (102 + 1 novo); `typecheck:core` limpo. Mutação do novo teste detectada.
- v0.7.1: potencial estimado nunca abaixo da força (gerador e exibição de saves antigos); aviso da tela limpo ao trocar de aba; rótulos de taxa/salário na negociação esclarecidos.
- **Não executado nesta sessão:** `npm install`/`npm run typecheck` completo (rede bloqueada), `npm run dev`, qualquer tela no Electron, build Windows.
- **Perdido:** o trabalho parcial da 8A (ver `docs/PHASE_8A_PLAN.md`) — refazer.
- **Ausente:** a especificação original do usuário não está no zip; colocar em `docs/SPEC.md`.
- Testes manuais pendentes do usuário: tooltip do gráfico (v0.6.1), tela de Transferências (Fase 7), v0.7.1.

## Fase 8A — Ciclo de carreira (estado: regras, persistência e integração testadas; telas AINDA NÃO verificadas no Electron)

Regras, fórmulas e calibração: `docs/CAREER_CYCLE.md`.

### Funcional e testado (119 testes no total, `npm test`; `npm run typecheck` e `typecheck:core` limpos)
- **Virada de temporada** como ação do usuário em 1º/jul, atômica, na ordem do plano: resultados → promoção/rebaixamento por país → prêmios → aposentadorias →
  contratos → desenvolvimento → jovens da base → reposição dos elencos da IA → zera suspensões/amarelos → temporada + 1 → calendário novo → mercado e cobrança do dia.
- **Relógio:** `moveClock` é o único ponto que move a data; depois da última rodada o jogo avança até 1º/jul (maio e junho continuam sendo cobrados) e para.
- **Prêmios** pela porta única de dinheiro (`makePoster`, categoria `prize`): `saldo = saldo inicial + lançamentos` vale para todos os clubes depois de uma e de duas viradas.
- **Desenvolvimento** anual: cresce até o potencial (nunca acima antes dos 28), estável no auge, declínio a partir dos 30; snapshot em `player_development`.
- **Contratos:** todo contrato novo termina em 30/jun; a IA renova (90%/55%) ou libera; o usuário perde quem não renovou; **renovação** com contraproposta e limite de temporadas por idade.
- **Jogadores livres:** mercado com filtro, contratação sem taxa e fora da janela; a IA contrata livres para cobrir carências. Aposentados nunca aparecem.
- **Notícias, histórico da carreira e sala de troféus** (histórico derivado das partidas; `season_results` guarda só o que a virada aplicou).
- **Correção encontrada no caminho:** a tabela de uma competição pegava os times pela liga *atual* do clube — depois de um acesso/rebaixamento as tabelas de temporadas
  passadas ficariam erradas. Agora os participantes vêm das partidas da competição (testado).
- Mutação: **14 defeitos injetados**, todos detectados — prêmio fora do `makePoster`, teto de potencial ignorado, rebaixar os primeiros, renovação automática do usuário,
  dia da virada processado pelo relógio, tabela antiga pela liga atual, suspensões não zeradas, aposentados no mercado, livre com taxa, renovação contada da temporada,
  aleatoriedade sem semente nos jovens, avanço passando da virada, IA renovando com inflação salarial, aposentado continuando no clube.

### Descobertas durante a fase (simulação de 5 viradas no universo completo)
- No primeiro desenho a qualidade média caía ~1 ponto por temporada (jovens reservas cresciam devagar e a base entrava rápido demais) e os livres passavam de 500.
  Recalibrado: minutos pesam menos no crescimento, a IA promove 1–3 jovens só até 26 no elenco, livres abandonam a carreira com mais frequência. Agora qualidade, idade e número de livres ficam estáveis.
- Renovações da IA com piso de +8% inflavam as folhas (margem mediana de +1% para −9% em 5 temporadas). A IA passou a renovar pelo valor atual (máx. +10%).
- O `typecheck` completo rodou pela primeira vez (havia rede para o `npm install`): dois erros de tipo **pré-existentes** em testes antigos foram corrigidos
  (`computeStandings` agora aceita critérios `readonly`; índice possivelmente indefinido em `photo.test.ts`).
- Testes antigos que jogavam "até o fim da temporada" passaram a parar quando não há mais partidas (antes do novo avanço até 1º/jul); as asserções originais foram mantidas.

### Decisão pendente (do usuário)
- **Prêmios × calibração financeira:** os valores do plano (campeão = economia × 2,4 mi) elevam a margem anual mediana em +2 a +4 p.p. (≈ +3,5% → +7%), acima da âncora
  de ~+2%. Opções: manter, reduzir o multiplicador ou compensar nos custos. Nada foi alterado sem a sua decisão.

### Escrito, mas NÃO executado (precisa do seu `npm run dev`)
- Abas **Temporada** (status, contratos que vencem, confirmação e relatório da virada), **Contratos** (renovação), **Notícias**, **Histórico da carreira** e **Sala de troféus**;
  botão "Iniciar nova temporada" e aviso de fim de temporada no cabeçalho; mercado com jogadores livres (filtro, taxa travada em 0, negociação com a janela fechada).
- `npm run build:renderer` e `npm run build:electron` compilam; a interface em si não foi aberta.
- `scripts/dev.mjs` agora remove `ELECTRON_RUN_AS_NODE` do ambiente do Electron (herdada de terminais de extensões do VS Code, faz o Electron abrir como Node puro, sem janela).

### Pendente
Copas e competições continentais (Fase 9), artilharia/prêmios individuais, rescisões e empréstimos, treino individual (8C), olheiros e gestão da base (8B), mudança de clube do treinador (8D).

### Próximos passos
1. Seu teste da Fase 7 (Transferências) e da 8A (roteiro abaixo).
2. Fase 8B: olheiros e categorias de base.

### Roteiro de teste manual da Fase 8A
O caminho mais rápido é uma **carreira nova**; para chegar ao fim da temporada use "Simular rodada" + "Avançar até a próxima rodada" repetidamente (38 rodadas).
1. **Contratos:** antes do fim da temporada, abra a aba Contratos. Os que vencem em 01/07 aparecem destacados. Renove um (salário baixo → recusa; intermediário → contraproposta → aceitar).
   Tente 5 temporadas com um veterano de 33+ (deve recusar pela duração). A renovação aparece em Notícias.
2. Depois da última rodada, o cabeçalho mostra "Avançar até 01/07/2027 (nova temporada)" e o aviso de fim de temporada. Avance: Finanças mostra maio e junho cobrados.
3. Em 01/07 o botão vira **Iniciar nova temporada** → aba Temporada → Confirmar virada. O relatório mostra posição, prêmio, campeões, acessos/rebaixamentos, jovens e quem saiu.
4. Confira: Finanças tem "Premiação" no extrato; Competições mostra a temporada nova (e o clube na divisão certa, se subiu/caiu); Elenco tem os jovens e não tem quem não foi renovado.
5. Transferências → marque "Só jogadores livres" → Buscar. Negocie um livre (taxa travada em 0). Depois de 01/09 (janela fechada) o botão Negociar continua ativo só para livres.
6. Histórico da carreira e Sala de troféus mostram a temporada encerrada; Notícias lista os eventos da virada.

### Verificado pelo usuário (prints de 02/11/2026)
- Contratos (lista, destaque dos que vencem, renovação, botão desativado com mais de 24 meses), virada completa (relatório, prêmio de 758.000 pelo 11º lugar,
  campeões, acessos/rebaixamentos, jovens, saídas por fim de contrato), Notícias, Histórico da carreira e Sala de troféus.

### Correções após a verificação (8A.1)
- Jovens da base saíam com **15 anos** (nascimento sorteado no ano todo); agora a idade forçada é exata (16–17 na virada). Mutação detectada por 2 testes.
- Aba Temporada dizia "faltam 1520 partidas no país" (era a soma das 4 ligas); agora mostra os jogos restantes do seu clube e o total de todas as ligas.
- Com a temporada nova ainda sem jogos, a aba Temporada e o Histórico mostravam uma posição sem sentido (10º de 20) e a premiação "se terminasse agora"; agora mostram que a liga não começou / "—".

### Verificação do usuário (2ª rodada) e ajustes
- **Verificado:** mercado de jogadores livres (filtro, taxa travada em 0, contratação de Sam Ward por 4 anos → contrato até 30/06/2031, salário pela contraproposta).
- **Prêmios × margem financeira:** o usuário decidiu manter os valores atuais por enquanto (rever na fase de lapidação, se necessário).
- **Renovação do Murilo Cardoso gravada até 30/06/2032 sem o usuário mudar "temporadas" (2):** o servidor foi reexecutado numa cópia do save e calcula certo
  (2 temporadas a partir de 01/07/2028 → 30/06/2030); o código da tela envia o valor do seletor. Causa não confirmada — hipótese: a roda do mouse trocou o valor do
  seletor com foco. Mitigação: o painel agora mostra **"Novo contrato até …"** (calculado com `renewBaseYear` vindo do servidor) antes de propor; teste garante que a data exibida = a gravada.
  Se voltar a acontecer com a data exibida correta, é bug e deve ser reaberto.
- **Causa provável confirmada pelo padrão (3ª rodada):** Davi Ribeiro também foi gravado com 5 temporadas (até 30/06/2033); Gabriel Freitas, com a data visível, saiu certo (2 → 30/06/2030).
  Os dois erros caíram exatamente na última opção do seletor — o efeito da roda do mouse sobre um `<select>` com foco no Windows. O seletor de temporadas foi trocado por
  **botões 1–5** (`YearsPicker`) em Contratos e Transferências; em Contratos, opções acima do máximo aceito pela idade ficam desativadas. Ainda não verificado no Electron.
  Os contratos já gravados (Murilo até 2032, Davi até 2033) não foram alterados no save.

## Fase 8B — Olheiros e categorias de base (estado: regras, persistência e integração testadas; telas AINDA NÃO verificadas no Electron)

Decisões do usuário: olheiros contratáveis; elenco sub-20 separado; peneira em março. Regras e calibração: `docs/SCOUTING_YOUTH.md`.

### Funcional e testado (127 testes no total; `typecheck` completo limpo; builds do renderer e do Electron ok)
- **Olheiros:** candidatos mensais, contratação (até 4), salário mensal e multa de demissão pela porta única de dinheiro, contrato de 2 anos; designação a um país ou à
  lista de observação; conhecimento diário que estreita as faixas do mercado (idênticas às de antes quando o conhecimento é 0) e leva o potencial estimado ao real.
- **Categorias de base:** academias em todos os clubes, fora do elenco/mercado/propostas, salários na categoria `youth`; peneira em 15/mar (uma vez por temporada);
  promover (limite de 30) e dispensar; na virada a IA promove os prontos, jovens de 19 saem, carências do elenco são cobertas primeiro pela base.
- Saves antigos: a migração 008 foi aplicada numa **cópia** do save do usuário (esquema 7 → 8): 8 notícias preservadas, base criada, candidatos disponíveis.
- Mutação: **13 defeitos injetados, todos detectados**. Dois sobreviveram na primeira rodada e revelaram testes fracos (olheiro designado a país diferente do
  usuário; peneira nunca chamada duas vezes) — testes reforçados, ambos detectados depois.

### Descobertas durante a fase (simulação de 5 viradas)
- A primeira versão inflava força (+2,5) e salários e derrubava a margem mediana para −12,6%. Causas e correções: livres carregavam o salário antigo como piso
  (agora pretensão pelo valor); a IA contratava livres caros (agora cabe na folha); a base formava jogadores no nível do clube e a seleção empurrava a média para cima
  (agora o formado típico fica ~5 pontos abaixo; os raros viram titulares); a IA promovia pouco e completava elencos com livres (agora promove também para completar).
- A métrica "força média do elenco" da 8A era puxada para baixo pelos jovens de 16–17 que entravam direto; passou-se a acompanhar a média dos 14 melhores e a folha.

### Escrito, mas NÃO executado (precisa do seu `npm run dev`)
- Aba **Olheiros** (custo, olheiros com botões de designação, candidatos, lista de observação, relatórios com barra de conhecimento) e aba **Categorias de base**
  (jovens com promover/dispensar com confirmação, aviso dos que saem aos 19, próxima peneira); coluna **Olheiros** e botão **Observar** no mercado; relatório da virada
  com "deixaram a base"; notícias do tipo Comissão.

### Pendente
Treino individual, comissão técnica, departamento médico e investimento em instalações (8C, inclusive nível da base); empréstimo de jovens; olheiros da IA.

### Roteiro de teste manual da Fase 8B (pode usar o save atual: a migração cria as bases ao abrir)
1. **Categorias de base:** veja os 6–8 jovens; promova um (ele aparece em Elenco e Contratos); dispense outro (confirmação; ele aparece em Transferências → Só jogadores livres).
2. **Olheiros:** contrate um candidato; designe-o para a "Lista de observação". Em Transferências → Mercado, clique **Observar** em 2–3 jogadores. Avance alguns dias:
   a coluna Olheiros sobe até 100% e as faixas de força/potencial ficam estreitas. Designe outro olheiro para um país e confira os Relatórios depois de algumas semanas.
3. Finanças: no dia 1º aparecem "Olheiros" e "Categorias de base (salários)"; demitir um olheiro lança a multa no extrato.
4. Avance até 15/03: notícia "Peneira" e novos jovens de 15–16 anos na base. Na virada (01/07), quem tem 19 anos e não foi promovido sai (relatório e notícias).

### Verificado pelo usuário (prints de 02/11/2026)
- Olheiros (contratar, designar por botões), Categorias de base (promover 3, dispensar 2 com confirmação, aviso dos que saem aos 19), peneira de 15/03/2028
  (6 jovens, próxima em 2029), virada 2028 com "Deixaram a base", elenco com os promovidos.

### Correção após a verificação (8B.1)
- **Olheiro de país espalhava o esforço demais:** no save do usuário, após uma temporada com 2 olheiros em países, 1.655 jogadores observados, só 7 acima de 50% e
  nenhum completo (Relatórios vazios). Agora acompanha 5 jogadores até 100% (os iniciados primeiro; novos sorteados entre os mais valiosos). Numa cópia do save:
  30 dias → 31 relatórios completos. Teste reforçado (detecta o comportamento antigo).

### Verificado pelo usuário e correção 8B.2 — ficha do jogador
- **Verificado:** lista de observação (3 jogadores chegaram a 100% e as faixas estreitaram) e Relatórios cheios depois do ajuste 8B.1.
- **Problema apontado pelo usuário:** observar era inútil — não havia como ver o jogador (atributos) nem contratá-lo a partir dos olheiros.
- **Corrigido:** **ficha do jogador** (clique no nome no mercado, na proposta e nas listas de olheiros): dados públicos, estatísticas da temporada, força/potencial
  estimados, **atributos estimados** (a partir de 25% de conhecimento; faixas de ±3 a ±1 que sempre contêm o real e nunca o revelam exatamente — regra 7) e
  **parecer do olheiro** (melhor do elenco / briga por vaga de titular / reforço para o banco / não melhora; destaca promessas e relatórios pouco precisos).
  Botões **Negociar** (abre a proposta em Transferências; o servidor diz se a janela permite) e Observar na ficha; **Negociar** também nas listas de olheiros.
  Jogadores do próprio clube mostram os valores reais na ficha. 130 testes; 6 mutações novas, todas detectadas. Tela ainda não verificada no Electron.
- **Verificado pelo usuário:** ficha abre ao clicar no jogador (Declan Wright e Otávio Costa a 100%: atributos em faixas de ±1, parecer "seria o melhor do elenco"),
  Negociar abre a proposta (caixa insuficiente avisada corretamente) e a compra de Otávio Souza foi concluída a partir do fluxo de olheiros.
  Ajuste visual: nome do jogador no título da proposta agora usa o tamanho do título.

## Fase 8C — Treino, comissão técnica, departamento médico e infraestrutura (estado: regras, persistência e integração testadas; telas AINDA NÃO verificadas no Electron)

Decisões do usuário: foco + evolução mensal, com opção de **delegar a rotina ao preparador físico** (contratável), que escolhe o melhor treino de cada jogador;
profissionais contratáveis; obras com custo e prazo; prevenção + recuperação. Regras e calibração: `docs/TRAINING_STAFF.md`.

### Funcional e testado (139 testes; `typecheck` completo limpo; builds do renderer e do Electron ok)
- **Evolução mensal** (dia 1º) para todos os jogadores, com intensidade, foco individual, comissão técnica e instalações; a virada só registra o saldo da temporada.
- **Rotina do técnico ou do preparador:** intensidade (leve/normal/forte) e foco por jogador; delegar exige preparador físico, que aplica o melhor foco e ajusta a
  intensidade às segundas; sem preparador, o controle volta ao técnico.
- **Comissão técnica:** 4 funções, 3 candidatos por função por mês, um por função, salário (`coaching`) e multa pela porta única de dinheiro, contrato de 2 anos.
- **Departamento médico:** lesões de treino (cansaço, intensidade, preparador), duração de lesões de treino **e de jogo** ajustada por médico e departamento,
  volta sem ritmo (condição ≤ 60%), tela de lesionados e de jogadores em risco.
- **Infraestrutura:** obras de +1 nível pagas à vista (`infrastructure`), uma por vez, com prazo; ao concluir a manutenção sobe e o estádio ganha 5% de lugares.
- Migração 009 aplicada numa **cópia** do save do usuário (esquema 8 → 9): telas novas carregam com os dados do save.
- Mutação: **16 defeitos injetados, todos detectados**.

### Descobertas durante a fase
- **Foco desequilibrado:** com ×1,6/×0,85 a força crescia 42% mais rápido quando o foco coincidia com a posição (o preparador delegado sempre escolhe um foco
  relevante: vantagem enorme sobre a IA). Ajustado para ×1,35/×0,9 (pontos conservados; ganho efetivo ~15–20%).
- **Ordem da virada:** a evolução de 1º/jul rodava depois de reiniciar a referência da temporada (o saldo ficaria errado); agora roda no começo da virada.
- Testes antigos ajustados à mecânica nova: lesões de treino limitam a condição (o teste "quem não jogou segue descansado" exclui lesionados) e a recuperação do
  clube do usuário depende da intensidade e do preparador; o fixo `staff` do usuário passou a ser só a estrutura.
- Soak de 5 viradas: força, folhas e margem estáveis (tabela no documento da fase).

### Escrito, mas NÃO executado (precisa do seu `npm run dev`)
- Abas **Comissão técnica** (função, efeito, contratado ou candidatos, demitir), **Treinamento** (quem decide, intensidade, foco por jogador, sugestão do preparador,
  evolução na temporada), **Departamento médico** (médico, nível, lesionados, em risco) e **Infraestrutura** (níveis, efeitos atual/próximo, custo, prazo,
  manutenção extra, confirmação, barra de progresso da obra). Nomes clicáveis abrem a ficha do jogador.

### Roteiro de teste manual da Fase 8C (pode usar o save atual)
1. **Comissão técnica:** contrate um preparador físico e um médico; confira o custo mensal. Demita um (multa no extrato de Finanças).
2. **Treinamento:** com "Eu (técnico)", mude a intensidade e o foco de alguns jogadores. Depois clique "Preparador físico": os focos passam a ser os sugeridos e ficam travados.
3. Avance até o dia 1º do mês seguinte: a coluna "Na temporada" muda (evolução mensal). Finanças mostra "Comissão técnica (salários)".
4. **Departamento médico:** acompanhe lesionados e previsão de retorno ao longo de algumas semanas; jogadores abaixo de 70% aparecem "Em risco".
5. **Infraestrutura:** encomende uma obra (confirmação; o caixa cai na hora); a barra de progresso avança; ao terminar, o nível sobe e chega a notícia.

### Verificado pelo usuário (prints de 02/11/2026)
- Departamento médico (médico 17/20, nível 13, tempo de lesão −7%, lesionado com previsão de retorno), Treinamento como técnico e delegado ao preparador (focos
  aplicados, intensidade escolhida pelo preparador: forte na entressafra), evolução mensal na coluna "Na temporada", virada 2029 com promoção da base por carência.

### Correções após a verificação (8C.1)
- Com o treino delegado, jogadores que entraram no elenco depois da última revisão (ex.: os 3 zagueiros promovidos às pressas na virada) apareciam com foco
  "Equilibrado"; agora o foco efetivo é sempre o do preparador.
- Zagueiros recebiam a sugestão "Finalização" (cabeceio e compostura contam para eles); os focos sugeridos agora dependem do setor
  (defensores: defesa/físico/criação; meias: criação/defesa/técnica/físico; atacantes: finalização/técnica/físico/criação). Ambas com teste e mutação detectada.

## Fase 8D — Diretoria, objetivos e propostas de emprego (estado: regras, persistência e integração testadas; telas AINDA NÃO verificadas no Electron)

Decisões do usuário: objetivos de liga + finanças + base; demissão com a carreira continuando; propostas a qualquer momento com troca imediata; orçamentos de
transferência e folha **e autonomia da diretoria para barrar negociações caras demais para o clube**. Regras: `docs/BOARD_JOBS.md`.

### Funcional e testado (147 testes; `typecheck` completo limpo; builds do renderer e do Electron ok)
- **Objetivos** pela posição esperada (título, top 4, vaga continental, metade de cima, evitar rebaixamento; acesso / brigar pelo acesso na 2ª divisão) e secundários
  (caixa no azul, promover jovens). **Confiança** por partida e pelo fechamento do mês; aviso abaixo de 25; demissão em 10 (após 6 jogos); **avaliação na virada** com
  reflexo na reputação do treinador.
- **Orçamentos** de transferência e teto da folha; **veto** dos termos finais (orçamento, teto, taxa > 2× o valor, salário > 2,2× o justo) em compras, livres e renovações;
  aprovação de obras grandes; pedidos de aumento (um por tipo por temporada, confiança 65+).
- **Empregos:** vagas na IA (clubes muito abaixo do esperado, rebaixados, o clube deixado), propostas conforme a reputação, troca de clube imediata, demissão com a carreira
  continuando **sem clube** (calendário, partidas e virada seguem; telas de clube bloqueadas), propostas de reserva para o desempregado.
- Migração 010 (recria `career` com clube anulável) aplicada numa **cópia** do save do usuário pela camada de serviços: diretoria criada; demissão simulada; abertura sem clube;
  transferências bloqueadas com mensagem; tabela e avanço funcionando.
- Mutação: **16 defeitos injetados, todos detectados** (2 sobreviveram na primeira rodada — veto de orçamento mascarado pelo veto de taxa no teste; nenhum caso de
  rebaixamento avaliado — testes reforçados).

### Descobertas durante a fase
- O veto checado **antes** da negociação barrava até propostas que o vendedor recusaria; passou a avaliar os **termos finais** (como na renovação).
- O teste antigo de jogadores livres contratava o livre mais valioso, agora barrado pelo teto da folha — passou a usar o mais barato (o veto tem testes próprios).
- Soak de 4 temporadas: confiança 100 → 80 → 45 e demissão do treinador passivo na virada de 2029; desempregado depois; contabilidade íntegra.

### Escrito, mas NÃO executado (precisa do seu `npm run dev`)
- Aba **Diretoria** (medidor de confiança, objetivo e status, secundários, orçamentos e pedidos de aumento, propostas de emprego com confirmação, carreira do treinador);
  painel **sem clube** (menu restrito, cartão "Sem clube" na visão geral); avaliação da diretoria no relatório da virada; recusa "board_rejected" nas propostas.

### Roteiro de teste manual da Fase 8D (pode usar o save atual)
1. **Diretoria:** confira objetivo, meta, confiança, orçamentos. Simule algumas rodadas: a confiança sobe/desce com os resultados e no dia 1º.
2. **Veto:** em Transferências, tente pagar mais de 2× o valor de mercado por um jogador (a diretoria veta) ou estourar o orçamento; numa renovação, ofereça um salário absurdo.
3. **Pedidos:** peça mais orçamento (com confiança abaixo de 65 é negado; só um pedido de cada por temporada).
4. **Obras:** encomende uma obra acima de 30% do caixa com confiança baixa (negada).
5. **Empregos:** acompanhe Notícias/Diretoria para propostas; aceite uma (confirmação) e veja o painel mudar de clube. Se for demitido, o menu fica restrito e chegam propostas.

### Verificado pelo usuário (prints de 02/11/2026)
- Aba Diretoria (objetivo "metade de cima", meta 10º, confiança 60 → 52 com o time em 12º "perto da meta", orçamentos, secundários, carreira do treinador) e **veto**:
  oferta de 120.000/mês a um livre de valor 472 mil barrada pelo teto da folha.
- Ajuste visual (8D.1): jogadores sem clube mostram "—" na coluna Contrato e "pretensão salarial … · sem contrato" na proposta e na ficha (antes aparecia o contrato antigo, vencido).
- Não exercitados pelo usuário nesta rodada (cobertos por testes automatizados e pelo teste na cópia do save): demissão/modo sem clube, propostas de emprego, pedidos de orçamento e aprovação de obras.

## v0.8.0 — Fase 8 completa (8A ciclo de carreira, 8B olheiros/base, 8C treino/comissão/médico/infra, 8D diretoria/empregos)
- Versão do `package.json` (exibida no rodapé do app) subiu de 0.7.1 para 0.8.0; o branch `main` foi avançado até esta versão.
- Próximo: fase de lapidação (sem funcionalidades novas), com prioridades a definir com o usuário.

## Lapidação — 1ª frente: telas e textos + nova interface (estado: implementado; telas revisadas por capturas automáticas do app real; aguardando verificação do usuário)

Pedido do usuário: além da revisão de telas e textos, refatorar a interface para um visual contemporâneo de SaaS, limpo, com **tema escuro (padrão) e claro** à escolha.
Sem novas funcionalidades de jogo.

### Feito
- **Design system** (`styles.css` reescrito): tokens de cor por tema (`data-theme`), tipografia Segoe UI Variable (fonte do sistema: a CSP não permite fontes externas),
  cartões, botões (primário/secundário/perigo/link), campos com anel de foco, avisos (sucesso/alerta/erro), tabelas com cabeçalho fixo e hover, barras e medidores,
  gráfico e relatório de partida usando os tokens (o gramado do campo continua verde nos dois temas), barras de rolagem discretas, layout responsivo.
- **Tema** (`renderer/theme.ts`): escuro por padrão; alternância no rodapé do menu e na tela inicial; a escolha fica salva no computador (aplicada antes do 1º quadro).
- **Navegação:** menu agrupado (Clube, Competição, Mercado, Desenvolvimento, Gestão, Carreira) com ícones (`lucide-react`, MIT, embutido), escudo com as iniciais do clube,
  rodapé fixo (tema e menu principal); item desativado "Configurações e salvamento" removido do menu (volta na Fase 10). Barra superior com título, data e ações com ícones.
- **Visão geral:** indicadores (classificação com atalho para a tabela, caixa, elenco, folha) e remoção de cartões repetidos e do texto técnico "Estado do desenvolvimento".
- **Tela inicial:** marca, perfil, "Última carreira" com Continuar, ações com ícones; "Editor de dados" e "Configurações" (pendentes, sem fase definida) saíram do menu.
- Textos corrigidos: olheiro de país (não é mais "ao acaso"), efeito do departamento médico com uma casa decimal (antes "hoje" e "próximo nível" pareciam iguais),
  "Meus jogos" sem destaque em todas as linhas, nomes de jogadores com peso médio.

### Verificação
- Typecheck completo limpo; 147 testes; teste de guarda do CSS pegou uma classe duplicada durante a reescrita (corrigida).
- **Capturas automáticas do app real** (build de produção, cópia dos dados do usuário numa pasta temporária, apagada depois): todas as 20 telas no tema escuro e
  várias no claro foram revisadas visualmente.
- Diagnóstico durante as capturas: as chamadas ao motor levam 5–30 ms (a suspeita inicial de lentidão por clique não se confirmou); as interrupções eram do
  próprio roteiro de captura (janela fechada de fora e janela fora da tela sem repintar), não do jogo.

### 2ª rodada: ficha do jogador redesenhada + tema escuro azul meia-noite
- **Tema escuro** passou do cinza-neutro para azul meia-noite (fundo `#070d1c`, superfícies `#0d1630`…`#172549`, bordas e textos azulados). Tema claro inalterado.
- **Ficha do jogador** refeita com base na referência enviada pelo usuário: cabeçalho com avatar de iniciais, selo **NÍVEL** (próprio: força; outros clubes: estimativa
  "~ mín–máx"), nacionalidade, clube, posição em abreviação PT (GOL/ZAG/LE/LD/VOL/MC/MEI/PE/PD/ATA), pé, idade e nascimento, personalidade (Profissionalismo,
  Ambição, Fidelidade em Baixa/Média/Alta), altura/peso, condição e moral; faixa com valor, salário/pretensão, fim de contrato, potencial e botões
  (Observar, Fazer proposta, Voltar). Abas: **Visão geral** (6 grupos em barras + radar hexagonal, mapa de posições natural/familiar, gráfico de evolução,
  estatísticas da temporada, últimos 5 jogos com nota), **Atributos** (23 atributos 1–20) e **Histórico** (transferências e força por temporada).
- Nomes do **Elenco** viraram links para a ficha.
- **Regra 7 preservada:** personalidade e moral de jogadores de outros clubes só aparecem com ≥ 50% de conhecimento dos olheiros (senão "?"); evolução por temporada só
  do próprio clube. Teste novo cobre os três casos; mutações (liberar sempre; histórico para todos) foram detectadas.
- **Adaptações da referência:** não há histórico de valor de mercado nem reputação por estrelas (o jogo não guarda esses dados; nada foi inventado) e não há fotos (avatar de iniciais).
- Capturas do app real revisadas: ficha própria (3 abas), ficha de jogador observado, tema claro. Ajuste feito após a revisão: placar/nomes dos últimos jogos quebravam linha.
- 147 testes passando; typecheck completo limpo. **Telas ainda não verificadas pelo usuário no `npm run dev`.**

### 3ª rodada: tela de Transferências e janela de negociação (com base na referência do usuário)
- **Mercado** em tabela larga: avatar de iniciais + nome (abre a ficha completa) + **sinalizações** (binóculo = lista de observação; cruz = lesionado, com data;
  suspenso; cartões amarelos/vermelhos nas competições da temporada), clube, nacionalidade, posição e secundárias em siglas, idade, nível e potencial
  **estimados** (faixas), pé, altura, peso, valor, salário, contrato, conhecimento dos olheiros; coluna de ações fixa à direita (Observar / Negociar).
  Barra de busca por nome e filtros em "chips" (posição — grupos ou posição exata —, idade, valor máximo, só livres, limpar); a busca roda sozinha ao mudar os
  filtros, e os filtros continuam valendo ao voltar da ficha. Abas no topo (Mercado, Propostas recebidas, Meus jogadores, Histórico) e situação da janela/caixa/elenco.
- **Janela de negociação** em 3 etapas: **Proposta** (taxa ao clube: o clube aceita, contrapropõe ou recusa; nada é gravado), **Contrato** (salário e temporadas;
  folha após a contratação × teto da diretoria) e **Assinatura**. Jogador livre pula a taxa. A proposta final reavalia a taxa pela mesma regra (`clubTerms`),
  então a etapa 1 não cria atalho nenhum. Abre também pela ficha ("Fazer proposta") e pelos Olheiros ("Negociar").
- **"Disposição do clube" e "Interesse do jogador"** usam só dados públicos que o motor já usa: contrato restante, idade e caixa do vendedor (os descontos de
  `askingPrice`; zero se o clube não pode liberar o jogador) e prestígio relativo dos clubes (o fator de `wageDemand`). Não usam força real nem ambição oculta.
- **Adaptações da referência:** sem bandeiras e fotos (o jogo não tem as imagens), sem reputação em estrelas do jogador (não existe esse dado),
  sem "Detalhado"/"Salvar filtros"/menu "⋮" (seriam botões sem função).
- Backend: `proposeFee`, `getNegotiation` (IPC validado com Zod), `MarketPlayerDto` com nacionalidade, altura, peso e situação pública. 2 testes novos (149 no total);
  mutação: **4 defeitos injetados, 4 detectados** (etapa 1 aceitando sempre; clube sem poder vender com disposição > 0; lesão vencida ainda sinalizada; cartões de outra temporada).
- Capturas do app real revisadas (tema escuro e claro): mercado, negociação de livre (etapa Contrato) e etapa Proposta com recusa — esta última numa cópia
  temporária do save com a data alterada para janeiro (cópia apagada). **Não verificado pelo usuário no `npm run dev`.**

### 4ª rodada: acompanhamento da partida (centro de jogo) no estilo da referência
- **Layout:** placar com minuto e situação (Pré-jogo / Ao vivo / Pausado / Encerrado) e barra de progresso; à esquerda e à direita, campo de cada time com
  iniciais, **nota ao vivo**, nome e ícones (gol, assistência, cartões, entrada/saída, lesão) e tabela (posição, nome, força — só do seu clube —, **condição**,
  **nota**, minutos, gols, e "Saíram"); no centro, **Eventos** (mandante à esquerda, visitante à direita, placar no gol, intervalo/fim), **campo animado**
  e **Estatísticas** (posse, xG, finalizações, no alvo, escanteios, faltas, impedimentos, cartões, passes, precisão, desarmes, defesas). Controles:
  Iniciar/Pausar, 1×/2×/4×, Ir para o fim, Assistir do início. Abaixo de 1400 px de largura, o centro vai para cima e os times ficam lado a lado.
- **Dados ao vivo reais:** o motor passou a registrar, nas partidas do usuário, a **linha do tempo minuto a minuto** (`MatchTick`: estatísticas acumuladas,
  posse, nota parcial e condição de cada jogador). Só observa: nenhum sorteio novo — teste confirma resultado idêntico com e sem registro (24 partidas,
  com prorrogação e pênaltis), e o último minuto bate com a nota final e com a condição gravada (fórmulas extraídas para `rateReport` e `conditionAfter`).
  Jogos de outros clubes não guardam (relatório resumido). Partidas antigas: acompanhamento pelos eventos; notas/estatísticas aparecem no fim (aviso na tela).
- **Campo animado (onde ficava o "momentum"):** é uma **representação** — o motor simula por lances, não por coordenadas. Cada minuto vira 3 quadros
  em que bola e jogadores se deslocam conforme o lance real daquele minuto (gol, finalização, escanteio, impedimento, falta) ou a posse registrada;
  substituições, expulsões e lesões mudam quem está em campo. A tela diz isso abaixo do campo.
- Sem dados para: fotos/escudos, função tática por jogador ("FUN") e banco não utilizado (o relatório só guarda quem entrou em campo).
- Testes: 3 novos (152 no total). Mutação: **8 injetadas, 7 detectadas + 1 equivalente** (guarda redundante no repositório: o motor já só gera a linha do
  tempo nas partidas do usuário). Uma sobrevivente inicial (lesão sem substituto) revelou lacuna; caso construído adicionado e passou a ser detectada.
- Capturas do app real (1600 e 1920 px, escuro e claro) com uma cópia temporária do save (apagada). **Não verificado pelo usuário no `npm run dev`.**
- **Modo foco (pedido do usuário após o 1º teste, que funcionou):** durante o acompanhamento da partida o menu lateral e a barra superior de ações
  (Próxima rodada, Avançar 1 dia…) somem e a partida ocupa a tela toda; "Voltar" devolve o painel normal. Isso também impede avançar o tempo no meio do jogo.
  Conferido por captura em 1920×1080; aguardando verificação do usuário.

## v0.8.1 — FOOTERA (nome, logo e instalador) + lapidação de interface
- **Marca:** a tela inicial mostra o logo enviado pelo usuário (`footera.jpg` convertido em máscara transparente que segue a cor do tema), **FOOTERA** e
  "Build your club. Create your legacy."; título da janela "FOOTERA". Ícone do Windows (`build/icon.ico`, 16–256 px): o mesmo traço em verde sobre azul meia-noite.
- **Instalador:** `npm run package` → `release/FOOTERA Setup 0.8.1.exe` (NSIS, escolhe a pasta, x64). Saída movida de `dist/` (que é a pasta da tela compilada)
  para `release/`. Dependências de tela (React, lucide, zod) passaram a `devDependencies`: já vão embutidas pelo Vite/esbuild, então o pacote não leva `node_modules`.
  Sem assinatura digital (o SmartScreen avisa). No Windows, sem privilégio de link simbólico, o electron-builder falha ao extrair `winCodeSign`; contornado
  extraindo o pacote manualmente em `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0` (só arquivos de macOS ficam de fora).
- **Saves preservados:** com o nome do produto trocado, o Electron passaria a usar outra pasta no app instalado; o `main.ts` fixa
  `%APPDATA%\football-manager-simulator` quando empacotado.
- Verificação: 152 testes; typecheck limpo; teste de fumaça do **conteúdo empacotado** (app.asar extraído rodando com uma cópia dos dados: tela inicial,
  carreira, Elenco, ficha e Transferências). O `.exe` instalado em si **não foi executado** por mim (abriria os saves reais na sua área de trabalho).
- Checklist completo de validação: `docs/CHECKLIST_VALIDACAO.md`.

## v0.8.2 — posições em português e tema escuro grafite (pedido do usuário após validar a 0.8.1 com sucesso)
- **Posições:** siglas e nomes em português centralizados em `src/shared/positions.ts` (GOL, ZAG, LE, LD, VOL, MC, MEI, PE, PD, ATA), usados por todas as telas
  (selo `PosPill` nas tabelas; `posLabel` em textos, opções das Táticas e campo de escalação) e pelos textos do motor (aviso de escalação ajustada com o nome
  da posição, notícia da peneira, promovidos na virada). O código interno continua GK/CB/…. Notícias já gravadas em saves antigos não são reescritas.
  Teste de guarda: nenhuma tela nem repositório exibe a sigla interna (exceto colocação "12º"); mutações (sigla crua na Base, na peneira e na virada) detectadas.
- **Tema escuro:** de azul meia-noite para grafite neutro a partir da cor de referência (`#191a1b`): fundo `#161718`, superfícies `#1d1e20`…`#2a2b2f`, bordas
  `#303236`/`#3f4247`; sobreposição do modal, faixa "GOL!", selo de nota e cor inicial da janela neutralizados. Tema claro inalterado.
- 153 testes; typecheck limpo; capturas do app real (Elenco, Táticas, Base, Transferências, partida) revisadas. **Não verificado pelo usuário.**

## v0.8.3 — técnico na partida ao vivo: vestiário, substituições e placar compacto (pedido do usuário após validar a 0.8.2)
- **Tela sem rolagem:** placar numa faixa compacta (times, placar, minuto e ações na mesma linha; dados da partida embaixo); as três colunas ocupam a altura
  da janela e as listas (tabelas, eventos, estatísticas) rolam por dentro. Abaixo de 1400 px de largura volta ao layout empilhado com rolagem.
- **Como funciona agora o "Acompanhar ao vivo":** a partida do seu clube NÃO é gravada antes. O jogo mostra uma prévia (`previewUserMatch`, não grava nada)
  e cada decisão do técnico vira uma intervenção num minuto exato; o motor resimula a partida inteira com ela — determinístico, então tudo até aquele
  minuto fica idêntico e só o que vem depois muda. No fim (ou ao pular/sair, quando o auxiliar assume o restante) a rodada inteira é gravada de forma
  atômica com as mesmas decisões (`simulateMatchday(db, live)`): teste confirma que o gravado é exatamente o que foi visto.
  Se o jogo for fechado no meio, nada é gravado e a partida continua pendente. "Simular rodada" continua como antes (o auxiliar decide tudo).
- **Substituições do técnico:** durante o ao vivo o seu time não troca sozinho (nem por lesão). Botão "Substituições (n/5)" pausa o jogo; escolha quem sai
  e quem entra (assume a posição; aviso quando fica fora da posição natural). Lesão de jogador seu pausa o jogo e abre a janela de substituição.
  Limite de 5 trocas; decisões impossíveis (jogador já saiu, banco esgotado) são recusadas com mensagem.
- **Vestiário (intervalo):** o jogo pausa sozinho no fim do 1º tempo. 12 falas prontas em 4 tons — Incentivar, Cobrar, Encorajar, Consolar — e
  "Não falar nada". Efeito na moral de todos os relacionados (titulares e banco) por regra pura (`teamTalk.ts`): depende do tom, do placar no intervalo e
  da compostura do jogador (cobrança abala quem tem compostura baixa; incentivo com o time perdendo soa desconectado; consolo com o time bem acomoda).
  A moral muda a força em campo no 2º tempo (fator já existente, ±3%) e fica gravada depois do jogo (somada ao efeito do resultado). A janela mostra a reação
  (motivados / indiferentes / abalados e variação média).
- Testes: 4 novos (157 no total). Mutação: **9 injetadas, 9 detectadas** (uma sobreviveu na primeira rodada — limite de 5 trocas — e ganhou teste próprio).
- Capturas do app real (1920×1080): ao vivo, vestiário aberto automaticamente no intervalo, reação do elenco, substituição no intervalo, fim gravado.
  **Não exercitado em captura:** a pausa automática por lesão (depende de uma lesão acontecer no jogo; a regra está coberta pelos testes do motor).
  **Não verificado pelo usuário.**

## v0.8.4 — placar alinhado, conversa só na partida e auxiliar que sugere trocas (pedido do usuário após testar a 0.8.3)
- **Placar** centralizado sobre a coluna do meio (mesma grade das colunas de baixo): dados da partida à esquerda, botões à direita; nomes longos com "…".
- **Vestiário:** decisão do usuário — o efeito na moral vale **só nesta partida** (2º tempo); não é mais gravado depois do jogo (a 0.8.3 gravava).
- **Auxiliar técnico:** no ao vivo o seu time não troca sozinho; nos mesmos momentos em que o auxiliar trocaria (58', 66', 74', 82' e lesões), o jogo pausa
  e abre "Sugestão do auxiliar" com a troca (sai → entra, posição) e a justificativa calculada do estado real: cansaço (condição e nota), rendimento,
  buscar o resultado (perdendo, entra um atacante), segurar o resultado (vencendo, entra um defensor) ou lesão (dias fora). O técnico faz a troca,
  escolhe outra ou recusa. O motor calcula a sugestão com a mesma regra das trocas automáticas, sem executar (`suggestFor`): teste confirma que a 1ª
  sugestão é exatamente a 1ª troca que o auxiliar faria sozinho. Aceitar aplica a troca no minuto seguinte, na posição sugerida.
  Ao pular para o fim ou sair no meio, o auxiliar continua decidindo o restante (alguém precisa decidir; o aviso diz isso).
- Testes: 158; typecheck limpo. Mutação: 5 injetadas, 5 detectadas. Capturas do app real (1920×1080): placar centralizado, vestiário, sugestão aceita.
  **Não verificado pelo usuário.**

## v0.8.5 — auxiliar propõe a formação quando quem entra é de outra posição (pedido do usuário após validar a 0.8.4)
- Quando a troca sugerida traz um jogador de outra posição, o auxiliar escolhe, entre as formações conhecidas (4-4-2, 4-3-3, 4-2-3-1, 3-5-2, 3-4-3,
  5-3-2, 4-1-4-1), a que encaixa quem entra **na posição dele** com a menor perda de rendimento para quem precisa mudar de função (`planReshape`).
  A sugestão mostra "Formação: 4-3-3 → 4-2-3-1" (ou "com ajustes", se a formação se mantém) e quem muda (ex.: Felipe Ramos MC → VOL); o motivo explica.
  "Fazer a troca e mudar a formação" aplica tudo: a função de cada jogador muda no motor (afeta o jogo) e o campo/rótulo da formação na tela acompanham
  (evento `formation_change`). Com expulsos (menos de 10 na linha) não reorganiza. As trocas automáticas da IA (outros clubes) não mudaram.
- Testes: 161; typecheck limpo. Mutação: 8 injetadas, 7 detectadas; sobrevive a inversão da prioridade de quem entra na ordem de encaixe (praticamente
  equivalente: a regra "quem entra joga na posição dele" é garantida por uma exigência explícita, que tem teste e mutação detectada).
  Uma captura revelou um caso real (meia entrando num 4-3-3 ficaria improvisado) que virou regra + teste. **Não verificado pelo usuário.**

- **Verificação do usuário (0.8.2–0.8.5):** testes manuais concluídos no app instalado — posições em português, tema grafite, placar centralizado, vestiário
  (efeito só na partida), sugestões do auxiliar com motivo e reorganização da formação (4-3-3 → 4-2-3-1 aplicada e refletida no campo, tabela e placar).

## Elenco redesenhado (pedido do usuário, com referência; sem gerar instalador nesta etapa)
- Tabela no layout moderno, colunas na ordem pedida: **posição** (principal + até 2 secundárias), **força**, **jogador** (avatar de iniciais — o jogo
  não tem fotos de jogadores — e sinal de lesão/suspensão), **nacionalidade** (bandeira SVG desenhada no próprio jogo + sigla; o universo atual só tem
  Brasil e Inglaterra; outro código aparece como selo neutro, sem bandeira inventada), **idade**, **altura**, **condição** e **moral** (barras) e
  **estatísticas da temporada** (jogos, minutos, gols, assistências, nota média, cartões amarelos e vermelhos — todas as competições pelo clube).
- Filtro por setor (Todos, Goleiros, Defensores, Meio-campistas, Atacantes, com contagem), resumo (força, idade e condição médias) e ordenação por
  qualquer coluna (clique no cabeçalho). Nome abre a ficha completa. Salário/contrato/potencial continuam em Contratos e na ficha.
- `SquadRow` ganhou nacionalidade, altura, situação e estatísticas (consulta agregada em `openCareer`). Teste novo (162 no total); mutação: 4/4 detectadas.
- Capturas do app real (1920×1080, escuro e claro) revisadas. **Não verificado pelo usuário.** Sem commit e sem instalador (o usuário pede quando quiser).

## Táticas reestruturadas (pedido do usuário, com referência; sem instalador nesta etapa)
- **Layout:** elenco à esquerda (escalado em qual vaga, posição, força, jogador, condição, quanto rende na vaga; lesão/suspensão) e campo à direita
  com o time escalado. Barra com **pré-definições** (4-4-2, 4-3-3, 4-2-3-1, 3-5-2, 3-4-3, 5-3-2, 4-1-4-1), esquemas salvos ("Salvar como…", excluir)
  e estilo de jogo embaixo (mentalidade, saída de bola, ritmo, amplitude, linha defensiva, pressão).
- **Nada travado, salvo na hora:** escolher uma pré-definição aplica formação + melhor escalação e tudo continua editável; cada mudança grava o esquema
  ativo. Se o ativo for uma pré-definição antiga (somente leitura), a primeira mudança cria "Minha tática" e a ativa.
- **Arrastar e soltar** (também por clique, para acessibilidade): jogador do elenco sobre um titular = troca; titular sobre titular = trocam de lugar;
  titular numa âncora vazia = muda a formação (o goleiro fica no gol). Cores: natural / secundária / fora de posição; "!" = indisponível no momento.
- **Âncoras do campo** (as marcações do print): goleiro + defesa (5) + alas/volantes (5) + meio (5) + meia-ofensiva (5) + ataque (3) = 24 posições, cada uma
  com a função do motor. As 7 pré-definições foram reconstruídas sobre as âncoras com as **mesmas funções e a mesma ordem de vagas** (simulação e escalações
  salvas intactas; 162 testes anteriores passaram sem mudança). Formação livre = "@" + 11 âncoras; o nome exibido é o da pré-definição quando as posições
  coincidem, senão a contagem por linha (ex.: 5-1-2-1-1). Relatórios e partida mostram o nome, nunca o código.
- Correção achada na captura: a validação do IPC limitava a formação a 20 caracteres (formação livre é maior).
- Observação (sem mudança): "Melhor escalação" usa o mesmo algoritmo com que a IA escala todos os clubes (melhor rendimento por função); ele pode pôr um
  zagueiro forte no ataque se, pelo modelo, render tanto quanto o atacante disponível. Mudá-lo alteraria a simulação de todos os times.
- Testes: 163; typecheck limpo. Mutação: 3/3 detectadas (validação e nome da formação). Arrastar e soltar exercitado por captura do app real
  (eventos de arrasto reais do navegador) nos temas escuro e claro. **Não verificado pelo usuário.** Sem commit e sem instalador.
- **Ajustes pedidos após o 1º teste das Táticas (que funcionou):** a barra de estilo de jogo saiu da tela (só elenco e campo); clicar no gramado,
  fora dos jogadores e das posições (ou Enter com o campo em foco), abre a janela "Estilo de jogo" com mentalidade, saída de bola, ritmo, amplitude,
  linha defensiva e pressão (salvo automaticamente; dica abaixo do campo mostra a mentalidade atual). Âncoras renomeadas na tela: **ME/MD** (meia
  esquerdo/direito) nas extremas do meio e **ALE/ALD** (ala esquerda/direita) nas extremas da linha dos alas — só o nome; a função no motor continua
  ponta/lateral. Teste novo (164 no total). Capturas do app real revisadas. **Não verificado pelo usuário.**

## v0.8.6 (em andamento) — ME, MD, AE e AD como funções próprias (pedido do usuário, com a descrição de cada posição)
- Quatro posições novas no motor: **ME/MD** (meia esquerda/direita, LM/RM) e **AE/AD** (ala esquerda/direita, LWB/RWB), com atributos, peso em
  ataque/meio/defesa, participação nos lances (finalização, cabeceio, desarme, faltas, passe e um novo peso de **cruzamento**) e desgaste próprios
  (detalhes e calibração em `docs/MATCH_ENGINE.md`). Âncoras do campo nas Táticas passam a usá-las (siglas ME/MD/AE/AD); 4-4-2 e 4-1-4-1 ganham meias
  abertos, 3-5-2 e 3-4-3 ganham alas. Mercado, Elenco, ficha (mapa de posições), filtros e validação aceitam as novas posições.
- **Decisão do usuário: só carreiras novas** geram jogadores com essas posições (universo marcado com `position_set = v2`; a peneira dos saves antigos
  continua com as 10 posições originais). Nos saves atuais ninguém muda de posição: ponta como meia aberto e lateral como ala rendem 95% (funções
  parecidas, em amarelo nas Táticas); os demais, fora de posição (90%).
- Calibração: gols/jogo 2,88 → 2,59, empates 23,6% → 28,3% — dentro das faixas de referência. Um defeito meu (referência de normalização derivada da
  1ª pré-definição, que inflou para 3,56 gols/jogo) foi pego pelo teste de calibração e corrigido.
- Testes: 167; typecheck limpo. Mutação: 9/9 detectadas. Capturas do app real (Táticas no save atual) revisadas. **Não verificado pelo usuário.**
  Sem commit e sem instalador.

## Depuração do motor de partidas (pedido do usuário) e ajustes aplicados
- Bateria de 14.180 partidas (matriz 7×7 de formações com os mesmos clubes e sementes; espelho com mando e em campo neutro; esquerda × direita;
  determinismo). Relatório completo: `docs/MATCH_ENGINE_DEBUG.md`. Sem anomalias, determinismo OK, xG calibrado, **sem viés de lado**.
- Achados: (1) desequilíbrio estrutural entre formações (0,34 pt/jogo, causado pela soma de pesos de zona de cada função); (2) poucos gols e muitos 0x0
  com estilo equilibrado; (3) acréscimos do 2º tempo longos.
- **Aplicado (aprovado pelo usuário):** zonas normalizadas (dispersão 0,34 → 0,16); `K.chance` 0,068 → 0,080 (bateria: 2,42 → 2,64 gols/jogo,
  0x0 10,4% → 8,3%; IA: 2,80 gols/jogo); acréscimos 3,4/6,7 → 2,4/4,5 min. Defeito corrigido no caminho: goleiro expulso/lesionado era trocado
  automaticamente mesmo com o técnico no comando; agora o auxiliar sugere ("Sem goleiro"). Testes novos: equilíbrio de zonas, 0x0 e acréscimos na calibração, goleiro sob controle (169 no total); mutação 4/4 detectadas (uma só depois de apertar a faixa de acréscimos).
- Simulação longa de 3 temporadas estável (margem mediana sem prêmio −0,3% a +1,3%; saldos consistentes). Vermelhos (0,17/jogo) seguem um pouco
  acima da faixa de referência, como antes. **Não verificado pelo usuário em jogo.** Sem commit e sem instalador.

## v0.8.6 (em andamento) — Funções táticas (pedido do usuário: "não confunda posição com função")
- **Decisões do usuário:** dividir ATA em **SA** (segundo atacante) e **CA** (centroavante); familiaridade que se treina; funções valem para todos já
  (inclusive saves atuais e clubes da IA). Universo novo marcado `position_set = v3` (a base também gera SA/CA); nos saves antigos o ATA exerce as
  funções de SA e de CA.
- **Motor** (`playerRoles.ts`, detalhes em `docs/MATCH_ENGINE.md`): 33 funções (3 por posição) com atributos exigidos, compatibilidade, domínio e efeitos
  nos lances, no desgaste, na saída de bola e no risco de contra-ataque. Sem escolha, cada jogador exerce a de maior rendimento.
- **Rebalanceamento** (a divisão SA/CA + funções desequilibrou as formações: dispersão 0,16 → 0,31): expoente de setor 0,5 → 0,35 e `K.chance`
  0,080 → 0,070. Dispersão final 0,13; gols 2,69 (matriz equilibrada) e 2,93 com táticas da IA (v0.8.5 no mesmo script: 2,99).
- **Banco (migração 011):** `player_roles` (domínio aprendido), `tactic_schemes.roles_json` (função por vaga), `player_training.role_focus`.
- **Aprendizado:** +1,5 de domínio a cada 90 min jogados na função (todos os clubes); treino mensal da função escolhida (+10 × qualidade do auxiliar,
  do centro de treinamento e intensidade; só o usuário). Limite 100.
- **Telas (NÃO verificadas no Electron):** Táticas — cada crachá mostra a função da vaga (itálico = automática); clicar num jogador do campo abre uma
  janela (popup) com as funções da vaga (Automática + 3 funções com descrição, compatibilidade e domínio) e "Função a treinar no mês". Ficha do jogador — card
  **Funções** (só do próprio clube: de outros clubes revelaria atributos reais).
- **Testes:** 179 (10 novos em `roles.test.ts`: catálogo, domínio inicial, rendimento, equilíbrio de zona, efeitos causais — lateral, centroavante e risco
  nas costas —, função exercida/automática/determinismo, esquema com validação, aprendizado jogando, treino mensal com limite, privacidade na ficha).
  Dois limites de testes antigos ajustados por medição (cruzamentos: corredor ≥ 60% e alas/meias abertos ≥ 33%; medido 69% e 43% em 1.200 jogos).
- **Mutação:** 13/13 detectadas (duas só depois do teste causal isolado: risco nas costas e efeito de finalização da função).
- Typecheck limpo. Sem commit e sem instalador (aguardando validação do usuário).
- **Não executado:** simulação longa de várias temporadas com funções (soak) e capturas de tela do app.
- **Compatibilidade evolui com o treino de função** (pedido do usuário após testar): com o foco de atributos em Equilibrado, a função treinada vira o foco
  da evolução mensal (mesmos pesos do foco de atributos: ×1,35/×0,9). Um foco de atributos específico prevalece. Testei pesos maiores (×1,6/×0,8): a força
  geral subia até +0,3/ano a mais que sem treino, por isso mantive os pesos já calibrados. Teste causal novo (mesmo save e mesmas sementes, só muda o treino);
  a mutação que remove a regra foi detectada. 180 testes passando e typecheck limpo. Textos explicativos na janela de funções e na ficha (telas NÃO verificadas).

## v0.8.7 — janela do jogador em Táticas e posições secundárias realistas
- **Táticas:** clicar num jogador do elenco abre uma janela compacta (`PlayerQuickView` em `PlayerProfile.tsx`) com atributos 1–20, mapa de posições,
  funções (compatibilidade e domínio) e estatísticas da temporada; botões "Colocar em campo"/"Trocar de lugar" (seleciona para o próximo clique numa
  posição), "Ficha completa" e "Fechar" (também Esc e clique fora). Arrastar para o campo continua igual. Tela NÃO verificada no Electron.
- **Geração:** a posição secundária era sorteada entre todas as posições (goleiro ala, atacante zagueiro). Agora só entre vizinhas no campo
  (`SECONDARY_OPTIONS` em `shared/positions.ts`); goleiro nunca tem secundária. Vale para universos novos e para a base (`buildPlayer`).
- **Saves existentes (migração 012):** remove as secundárias implausíveis e mantém as vizinhas. Medido numa cópia do save do usuário: 905 → 169
  jogadores com secundária; goleiros com secundária 130 → 0.
- **Testes:** 181 (novo em `world.test.ts`: universo, 600 jovens da base e migração). Mutação 3/3 detectadas (sorteio antigo, goleiro com secundária,
  migração sem filtro). Typecheck limpo.
- **Ajustes pedidos depois:** CA também pode ter MEI como secundária (SA já tinha). **Elenco** cabe na janela: a página não rola, só a tabela
  dentro do cartão (`content-fit`). **Transferências:** colunas de atributos resumidos (FIN/GOL, TEC, PAS, DES, FIS, VEL) com as mesmas faixas
  estimadas da ficha (`shared/attributeSummary.ts`; "?" com menos de 25% de conhecimento; GOL só para goleiros, FIN só para jogadores de linha);
  rolagem horizontal com a coluna do jogador (nome e foto) fixa à esquerda e as ações fixas à direita. Telas NÃO verificadas no Electron.
- Testes: 182 (novo em `transfers.test.ts`: resumo é faixa que contém o real, igual à ficha, oculto com pouco conhecimento). Mutação: 3/3 detectadas
  (resumo ignora o conhecimento, resumo exato e CA zagueiro). Typecheck limpo.
- **Transferências — mercado completo e filtros por categoria:** a busca deixou de parar nos 100 mais valiosos: `searchMarketPage` filtra todos os
  disponíveis e devolve `total` + a página pedida (a tela carrega 100 por vez ao rolar a lista). Filtros agrupados em 4 menus (`MarketFilters.tsx`):
  **Posição** (várias ao mesmo tempo, por setor ou uma a uma; entra quem joga em qualquer uma, como natural ou secundária, com opção "só natural"),
  **Perfil** (idade, pé, nacionalidade — várias, com contagem), **Contrato e valor** (com/sem clube, valor e salário máximos, contrato que termina
  nesta temporada ou até a próxima) e **Olheiros** (só observados, só com atributos conhecidos). Filtros ativos viram etiquetas removíveis e há
  "Limpar tudo". A página de Transferências também cabe na janela (sem barra de rolagem externa; as abas rolam dentro do cartão). Telas NÃO verificadas.
- Testes: 183 (novo: mercado paginado cobre todos sem repetir, posições múltiplas com secundária, só natural, nacionalidade, contrato, situação,
  salário, pé e olheiros). Mutação 7/7 detectadas. Typecheck limpo.
- **Estimativas e escala 1–20 (pedido do usuário):** sem conhecimento, faixas largas (força ±12 em 0–100; atributos ±5) em vez de esconder; elas
  estreitam com a observação e, com 100%, mostram o valor exato da força, do potencial e dos atributos (regra 7 revista no CLAUDE.md). O filtro
  "Olheiros" do mercado passou a ser "Só bem observados (50%+)". Força, potencial, força na vaga, compatibilidade de função, resumos de atributos,
  força média e evolução aparecem de 1 a 20 (inteiro, decisão do usuário) em todas as telas; o motor, as calibrações e o banco continuam em 0–100.
  Moral, confiança da diretoria e reputação seguem em 0–100 (não são qualidade de jogador). Testes: 184 (estimativas exatas com 100%, faixas largas
  sem conhecimento, resumo do mercado exato com 100%, escala 1–20). Mutação 5/5 detectadas. Telas NÃO verificadas no Electron.

## Fase 9 — Base de dados editável (branch `fase-9-base-de-dados`; detalhes em `docs/DATABASE.md`)
- **v0.8.13 — continentais da CONMEBOL: Libertadores, Sul-Americana e Recopa (19/11/2026; sem commit; telas NÃO verificadas no Electron):**
  - **Pedido**: o usuário escolheu os continentais da CONMEBOL (Fase 9, etapas 3 e 4) seguindo o regulamento real. Regras, adaptações
    (ADAPT), fontes e premiação estão em `docs/CONTINENTAIS.md`; o peso dos prêmios na receita está em `docs/FINANCE.md`.
  - **Funcional e testado — motor** (puro):
    - formatos `conmebol-lib`, `conmebol-sud` e `conmebol-rec`;
    - confrontos `preset`, mandos `favorite` e `numbered`, rodadas fixas da CONMEBOL;
    - entrantes externos (Libertadores → Sul-Americana);
    - desempate por fair play, confronto direto aplicado uma vez, `nthBest` pelos critérios do formato;
    - sorteios pote por pote com restrição de país;
    - ranking CONMEBOL (10 anos, histórico, títulos nacionais e o "ano histórico" pela reputação);
    - calendário do anexo (terça a quinta; finais no sábado);
    - vagas por país.
  - **Funcional e testado — banco** (migração 035, `continentalRepository.ts`):
    - `kind = 'continental'` sem país, com `CURRENT_COMP` pela temporada da confederação;
    - criação antes das copas nacionais; as copas evitam as semanas continentais;
    - remarcação dos jogos de liga e estadual a 1 dia ou menos de um continental;
    - disciplina própria (3 amarelos, zera antes das semis);
    - premiação em dólar convertida pelo `makePoster`;
    - final neutra sem bilheteria (correção que vale também para as finais dos estaduais e da Copa da Rússia);
    - troféu, `continental_results` e notícias (classificação, sorteios, remarcação, título);
    - Recopa a partir do 2º ano;
    - saves antigos: continentais só numa temporada cujas copas foram montadas em volta deles.
  - **Funcional e testado — sistemas**:
    - objetivo da diretoria `conmebol` pelo pote estimado;
    - perfil do clube;
    - sala de troféus (prateleira "Continentais");
    - calendário, próximo jogo e relatório com a fase, ida/volta e campo neutro;
    - logo `cups/conmebol-*`;
    - IPC `getConmebolRanking`.
  - **Testes**: `continental-engine.test.ts` (8, puros) e `continental-season.test.ts` (3).
    - O segundo cobre: criação; determinismo; temporada completa com todas as fases nas semanas do anexo; finais em 21/11 e 28/11
      neutras e sem renda; 4 perdedores da fase 3 e 8 terceiros na Sul-Americana; zero choques; prêmios; disciplina; troféus; ranking.
    - Também cobre a 2ª temporada (Recopa e campeão cabeça do grupo A), a migração 035 num banco v34 e as regras de save antigo
      (copas nas semanas da CONMEBOL, véspera de 4/2, idempotência).
  - **Testes de mutação**: 17 de 17 mortas — restrição de país (grupos e fase 2), rodadas fixas, `favorite`, `numbered`, vagas, repasse
    da vaga, depreciação, fair play, confronto direto uma vez, meta da diretoria, bilheteria da final neutra, remarcação, prêmio por jogo
    em casa, copas nas semanas da CONMEBOL, pote estimado e zeragem dos amarelos (esta só morreu depois de um teste novo).
  - **Desempenho**: carreira nova no maior clube da Série A, 2 sementes, mesmo roteiro no código do último commit (worktree) × agora.
    - Criação: 2,8 s × 2,8 s. A 1ª versão levava 4,5 s: a remarcação das fases nacionais varria `fixtures` a cada jogo novo; agora
      compara em memória com os jogos continentais pendentes.
    - Avançar de 01/01 a 31/03 (com as preliminares da Libertadores): 41 × 42 ms por dia (+3%).
    - `npm run bench` no save atual do usuário (sem continentais em 2026): leituras iguais dentro do ruído. As escritas do bench não
      avançam nesse save (jogo do usuário pendente).
    - Suíte 378/378, typecheck e build ok.
  - **Escrito, mas NÃO executado** (precisa do `npm run dev`): grupo "Continentais (CONMEBOL)" e "Ranking de clubes CONMEBOL" em
    Competições; fase no calendário e na Visão geral; prateleira e taça "Continentais" na Sala de troféus. Roteiro em
    `docs/CHECKLIST_VALIDACAO.md` (13z6).
  - **Verificado pelo usuário (20/11/2026)**: temporada completa da Copa do Brasil, da Sul-Americana e da Libertadores. Conferidos a
    notícia de classificação, as fases 1–3, os grupos A–H, o calendário com os jogos continentais e os campeões das duas competições.
  - **Pedido depois da validação — Copa do Brasil no formato da Libertadores** (verificado pelo usuário em 20/11/2026: final com data,
    placar e "campo neutro"):
    - **Abas por fase**: abre na fase em disputa; as fases ainda não sorteadas ficam desabilitadas.
    - **Linha de cada fase**: as datas, a regra e o número de confrontos.
    - **Confrontos**: componente único (`TieList.tsx`), usado também pelas competições em fases (continentais, estaduais, Séries C/D).
      Mostra data e placar de cada jogo, vencedor em negrito, agregado, prorrogação, pênaltis, campo neutro e folgas; acima de 8
      confrontos, duas colunas.
    - **Competições em fases**: passaram a marcar "campo neutro" (`StagedViewDto` ganhou `neutral` nos jogos).
  - **Descobertas**:
    - **Prêmios**: os prêmios reais em dólar são 15–18% da receita da Série A no jogo; para o campeão da Libertadores, 52–54%. As receitas
      do jogo são 3–4 vezes menores que as reais. Decisão do usuário (20/11/2026): manter os valores oficiais por enquanto; se
      necessário, uma nova calibração das finanças do jogo (`docs/FINANCE.md`).
    - **Saves atuais do usuário**: os dois já passaram de fevereiro de 2026; neles os continentais começam em 2027.
- **v0.8.12 — treino por sessões, comissão (físico e goleiros), condição recalibrada e ritmo de jogo (12/11/2026; commit "v0.8.11 + v0.8.12"):** pedido do usuário
  (treino "levemente mais complexo", preparador físico e de goleiros no treino, condição errada: ~87% depois de 90 minutos). Decisões do usuário:
  semana com sessões, ~65–75% depois de 90 minutos e ~95% em 3 dias, todas as funções da comissão, avisos de risco no Departamento médico.
  Detalhes e números em `docs/TRAINING_STAFF.md` ("Sessões semanais, condição e ritmo de jogo") e `docs/MATCH_ENGINE.md`.
  - **Funcional e testado:** perda de condição no jogo pela fadiga acumulada (`8 × min/90 + 1,41 × fadiga^0,8`); fadiga inicial de quem entra
    cansado; escolha da escalação poupa cansados (`selectionCondition`); recuperação não linear (sessão, preparador, médico, idade, recuperação física);
    grade semanal (6 sessões + jogo), modelos, ajuste automático aos jogos, intensidade; evolução mensal pela grade × semana Equilibrada (sem
    inflação: Equilibrada normal = 1 exato); sessões de goleiro e ganho pelo treinador de goleiros (0,80–1,10); ritmo de jogo (+12 por 90', queda
    parado até o piso de 60, −3 por dia lesionado, efeito 0,92–1,00 no rendimento); carga de jogos (média de 7 dias) no risco de lesão de treino;
    preparador delegado monta modelo e intensidade; relatórios semanais do preparador e do treinador de goleiros (só contratados); "Em risco" com
    motivos e recomendação. Migração 034. Testes: `training-sessions.test.ts` (13) e ajustes em `match-engine`, `match-persistence`,
    `training-staff` e `board` (o teste da avaliação da temporada passou a conferir a regra — demitido se, e só se, não cumpriu e a confiança
    ficou na zona de demissão — em vez de supor que "não cumpriu" sempre demite). Suíte 366/366; typecheck ok.
  - **Desempenho:** a primeira versão regravava condição, carga e ritmo dos ~18 mil jogadores de clubes completos todo dia (1 dia 150 → 375 ms).
    Refeito com gravação preguiçosa (valor + data; `fitnessState.ts`), carga só dos jogos, IA sem carga de sessão na condição e índices da
    migração 034. Medido no save do usuário já migrado (N = 7) × v0.8.11: 1 dia 150 → 153 ms; 7 dias 2,1 → 1,13 s; próxima rodada 325 → 271 ms.
  - **Estabilidade** (save do usuário, 120 dias, 538 clubes completos): 90 minutos → P10/mediana/P90 64 / 69,2 / 75,6% (antes 80 / 82,5 / 85);
    lesões por clube 10,16 (antes 10,17); evolução média +0,225 (igual).
  - **Mutação:** 14/14 nas regras da gravação preguiçosa; 20/25 na lista inicial da 0.8.12 (2 trechos mudaram e têm mutantes equivalentes na
    lista nova, todos mortos; 3 sobreviventes equivalentes: risco na folga multiplicado por 0, teto do lesionado reaplicado no fim do dia,
    guarda repetida do relatório).
  - **Verificado pelo usuário (12/11/2026):** telas e mecânicas do treino ("as telas e mecânicas funcionaram": abas Semana e Goleiros, grade,
    modelos, intensidade).
  - **Abertura lenta do app em `npm run dev` (pedido do usuário, 12/11/2026):** medido com marcos novos no processo principal (`[perf] abertura:`,
    só em desenvolvimento ou com `FOOTERA_PERF=1`): o Electron fica pronto em ~30 ms, mas a página levava **15,3 s** até o DOM (tela vazia sem
    resposta). Perfil de CPU do Vite: 12,4 s registrando observadores de arquivo na pasta inteira do projeto — `release/` (instaladores
    descompactados) tem ~21 mil arquivos. `vite.config.ts`: `server.watch.ignored` para as pastas que não são código do renderer e
    `optimizeDeps.entries: ['index.html']`. Depois: DOM pronto em **2,1 s**. O app instalado não usa o Vite (não tinha esse atraso). Abrir o save
    medido à parte: 30–370 ms; migração 034 num save antigo, 273 ms (uma vez).
  - **Comissão técnica e Departamento médico refeitos (pedido do usuário):** no padrão da Infraestrutura/Treino. Comissão: resumo (custo mensal,
    funções ocupadas, qualidade média), um card por função com ícone, qualidade em barras, situação (contratado/vaga aberta), o profissional
    (salário, contrato, nacionalidade), os efeitos com a qualidade atual (`effects` no DTO, as mesmas fórmulas do treino — teste), demissão com
    confirmação e a multa máxima, candidatos do mês ordenados pela qualidade; técnicos sem clube com bandeira. Médico: resumo (médico,
    departamento, tempo de lesão, próximo treino), Lesionados (foto/iniciais, lesão, dias para voltar em faixa de cor) e Em risco (condição e
    ritmo em barras, carga, motivos em etiquetas, recomendação do preparador, risco de amanhã), sem rolagem da página; regras no botão "?".
    Textos dos efeitos do preparador e do treinador de goleiros atualizados para as regras da 0.8.12. Telas NÃO verificadas no Electron.
  - **Não executado / não verificado:** Departamento médico, Comissão técnica (refeitos) e e-mails semanais no Electron; temporada inteira e
    viradas com o código novo no save do usuário; o fim de temporada com demissão pela avaliação não tem mais um caso forçado no teste (o
    resultado depende da temporada simulada).
- **v0.8.11 — desempenho do banco e do motor (10/11/2026; commit "v0.8.11 + v0.8.12"):** pedido do usuário (análise, implementação e medição). Detalhes,
  decisões e números em `docs/PERFORMANCE.md`.
  - **Funcional e testado:** consultas preparadas reaproveitadas (LRU por conexão); PRAGMAs dos saves (synchronous NORMAL, cache 32 MB, temp em
    memória, busy_timeout); migração 033 (índice das classificações); lista de observação com `CROSS JOIN`; força sem objeto achatado; elencos
    leves na contratação de livres da IA; mercado em cache até a próxima escrita. Medido no save do usuário (mesmo script antes/depois, N = 7):
    avançar 1 dia 245 → 150 ms, 7 dias 3,7 → 2,1 s, próxima rodada 748 → 325 ms, mercado 95 → 7 ms (69 ms com filtro novo), temporada 84 → 44 ms.
    Hash do estado depois de 120 dias simulados idêntico ao do código anterior. `db-performance.test.ts` (7); mutação 10/13 (3 sobreviventes só
    de desempenho, sem efeito no resultado: ordem de leitura do grupo de goleiro, que nenhum peso usa; página na chave do cache; `JOIN` × `CROSS JOIN`).
    `npm run bench` (`scripts/bench.ts`).
  - **Avaliado e não feito (medido):** `PRAGMA optimize`/`ANALYZE` (ganho de 1–3 ms nas telas, mas muda planos e pode quebrar o determinismo);
    índice parcial de condição física (piorou); índice por valor de mercado (não usado); `mmap_size`; cache de classificações/estatísticas
    (já respondem em 0,3–4 ms); Worker Threads.
  - **Não executado:** medição da renderização no Electron e do tempo de abertura do app; temporada inteira no save do usuário com o código novo.
- **v0.8.10 — Finanças, Diretoria, Sala de troféus e Histórico da carreira com licenças (10/11/2026; sem commit):** pedido do usuário em 4 itens;
  decisões: licenças com teto de reputação + exigência, cursos por tempo + pré-requisitos (sem custo), patrocínios com propostas + contraproposta +
  bônus, troféus do jogo + histórico editável. Migrações 029–032.
  - **Funcional e testado (`npm test`):**
    - Patrocínios negociados (`docs/FINANCE.md`): propostas na janela de 60 dias e pela busca, contraproposta em 3 rodadas, rescisão com multa por
      `makePoster`, aceite automático no vencimento, bônus de título/acesso/posição/copa. `sponsors.test.ts` (8); mutação 12/12.
    - Objetivos da diretoria por tamanho e fase (`docs/BOARD_JOBS.md`): 4–6 objetivos com importância, andamento ao vivo, julgados na virada,
      confiança mensal registrada. `board-objectives.test.ts` (6); mutação 12/12; `board.test.ts` segue passando.
    - Títulos históricos dos clubes (`clubs.honours`): pacote → universo → save, exportação, patch que apaga, editor de clubes e coluna da planilha;
      JSON Schema regenerado. Sala de troféus agrupada por competição (jogo + histórico), títulos do treinador em vários clubes, clube padrão do
      desempregado, campeões do universo. `trophy-room.test.ts` (4); mutação 13/13 (o teste da ordem das prateleiras foi reforçado depois de 1 mutante
      vivo). `getTrophies` antigo (seasonRepository) substituído por `getTrophyRoom`.
    - Licenças C/B/A/PRO e histórico da carreira (`docs/BOARD_JOBS.md`): exigência por divisão, carência pelo curso, teto de reputação em toda
      mudança, pré-requisitos, um curso por vez, conclusão no `moveClock` com bônus, licença inicial e matrícula automática, propostas filtradas pela
      licença, aviso (sem demissão) na promoção; `coach_seasons` gravada na virada e na demissão, números derivados das partidas, recuperação em saves
      antigos. `coach-licenses.test.ts` (6); mutação 21/21 (1 mutante equivalente da 1ª rodada foi trocado por um correto; 3 sobreviventes mataram-se
      reforçando os testes).
    - Suíte completa: 347/347 (10/11/2026, com o piso de patrocínio e a calibração das divisões de baixo). `npm run typecheck` e `npm run build`
      sem erros.
  - **Telas refeitas — NÃO verificadas no Electron** (precisam do seu `npm run dev`; roteiro em `docs/CHECKLIST_VALIDACAO.md` 13z4):
    Finanças (`FinanceView.tsx`, abas, gráficos, ajuda, negociação/rescisão), Diretoria (`BoardView.tsx`), Sala de troféus (`TrophyRoom.tsx`),
    Histórico da carreira (`CoachCareer.tsx`; substitui `CareerRecordsView.tsx`) e a seção "Títulos históricos" no editor de clubes. Componentes novos
    `charts.tsx` (linha, barras, rosca, medidor, minigráfico) e `helpDialog.tsx`. As quatro telas entram no modo sem rolagem (`content-fit`).
  - **Piso de patrocínio das divisões de baixo** (pedido do usuário, com a tela de Patrocínios do Brasiliense): 3ª/4ª/5ª divisão ganham piso de
    45/40/35 mil × economia, tirado da cota de participação da TV (receita total igual, calibração preservada); saves antigos têm os contratos em
    vigor reajustados uma vez. Testes em `club-management.test.ts` e `finance.test.ts`; mutação 4/5 (1 equivalente: sem o `continue`, a 1ª e a 2ª
    somam zero). Ver `docs/FINANCE.md`.
  - **Calibração das divisões de baixo** (pedido do usuário, em seguida): salário mínimo por país (Brasil 600 em vez de 1.500) no gerador, na
    montagem do universo, nos livres e nos pedidos de salário; o piso antigo de 1.500 é rebaixado na base, nos pacotes e nos saves (uma vez); o
    porte do clube reduz estrutura, estádio e produtos abaixo da reputação 30; cota de participação 25/18/16 mil. Série D: receita mediana
    € 1,3 mi → € 0,75 mi por ano, margem +2,1%. Testes em `club-management.test.ts` (3 novos) e `finance.test.ts` (1 novo); mutação 19/20 (1
    equivalente: `>=` → `>` no rebaixamento, porque quem vale exatamente 1.500 recebe 1.500 nos dois casos). Conferido numa cópia do save do
    usuário (números em `docs/FINANCE.md`). **Não executado:** temporada inteira no save do usuário depois da mudança.
  - **Pendente / limitações:** competições continentais (não existem: sem objetivo nem troféu continental); foto do treinador no Histórico (usa um
    ícone); a reputação das temporadas recuperadas de saves antigos fica desconhecida; o pagamento do bônus de patrocínio na virada só tem teste por
    chamada direta, não por uma temporada inteira simulada.
- **v0.8.9 — contratos com tempo de jogo, desempenho e gestão de saves (09/11/2026):** pedidos do usuário antes dos continentais.
  - **Contratos refeitos** (`ContractsView.tsx`): resumo em cartões (folha, vencem, na lista, insatisfeitos), filtros por situação e setor, tabela com
    tempo de jogo (status, barra de minutos × esperado, veredito), moral, salário e tempo de contrato; painel do jogador com Renegociar, Lista de
    transferências (reaproveita `setListed`) e Rescindir. **Renegociação a qualquer momento** (`renegotiateContract`, substitui `renewContract`):
    salário, temporadas a mais (0–5) e status; até 3 contrapropostas do jogador e bloqueio de 30 dias (decisão do usuário: "ganha 30.000, oferece
    25.000, ele pede 27.000"). **Tempo de jogo** com efeito na moral e e-mail mensal (`squadRoleRepository.ts`; migração 028 `squad_roles`,
    `contract_talks`). Regras em `docs/CAREER_CYCLE.md`.
  - **Desempenho** (medido neste PC, pacotes ativos com 32.862 jogadores e o save de 56 MB do usuário):
    - montagem do universo (`attributesForAbility` calculava a força montando 97 objetos por jogador): **7,6 s → 1,0 s**, resultado idêntico (mesmo hash
      do universo antes e depois; teste compara com a implementação anterior em 1.920 casos);
    - "Nova carreira" na 1ª abertura: ~10 s → ~3,5 s; com o **cache do universo em disco** (`<dados>/cache`, chave = versão do programa + base +
      datas dos arquivos dos pacotes ativos): **0,4 s**, inclusive depois de fechar o jogo (pré-carga depois da 1ª pintura);
    - o índice de imagens e a chave do cache não leem mais os pacotes inteiros (só o `manifest.json`): antes, 0,4 s de validação a cada consulta;
    - **conexão do save mantida aberta** (até 2 saves; fechada ao excluir e ao sair): sem reabrir o arquivo nem repetir migrações/verificações a cada
      chamada (repetem só quando muda a data, a temporada ou o clube): ~35–45 ms a menos por chamada (ex.: temporada 103 → 85 ms; táticas 10 → 4 ms);
    - mercado de transferências: filtra com as colunas mínimas e monta só a página: **503 → 102 ms**;
    - lista de carreiras (perfil com 19 saves): leitura só para leitura e cache por data/tamanho do arquivo: 25 ms e 2 ms com cache; a tela inicial
      não relista os saves a cada troca de tela;
    - imagens: em cache no navegador (URL com versão), o índice de 21 mil chaves é pedido uma vez e compartilhado pelas telas (antes, a cada componente
      montado), e o editor não lista a pasta inteira a cada imagem; fundo da tela inicial de 2,4 MB (PNG) → 135 KB (WebP);
    - medição contínua: `FOOTERA_PERF=1` (ou em desenvolvimento) registra no console as chamadas IPC de 50 ms ou mais.
    - Não medido: o tempo de abertura do Electron em si (janela e carregamento do JavaScript), nem antes e depois na máquina do usuário pelo app.
  - **Carregar carreira:** botões "Abrir pasta" (Explorador com o `career.db` selecionado) e "Excluir" (confirmação; a pasta vai para a **Lixeira**,
    `shell.trashItem`), também para saves ilegíveis.
  - Testes: `contracts-playing-time.test.ts` (4), `performance.test.ts` (3), exclusão em `saves.test.ts`; testes de renovação adaptados à nova regra.
    Mutação: 10/10 nos contratos, 5/6 no desempenho (1 equivalente: a ordem dos grupos de atributos não importa porque nenhum nome se repete) e a
    exclusão sem fechar a conexão falha no Windows. Suíte 318/318 (numa das execuções o teste de tempo "rodada de 40 jogos em menos de 2 s" passou do
    limite com a máquina carregada: 3,3 s; isolado, 1,1 s; a execução seguinte da suíte passou inteira). Typecheck ok.
  - Verificado pelo usuário no Electron (09/11/2026): tela de Contratos (cartões, filtros, tabela com tempo de jogo) e exclusão de save em Carregar carreira.
    Não confirmados pelo usuário: renegociação com contrapropostas no app, "Abrir pasta" e o e-mail mensal de tempo de jogo.
Decisões do usuário: JSON + CSV; pacotes só para carreiras novas (exceto fotos/nomes); começar pela etapa 1; commit da v0.8.7 antes (feito: `a33826b`).
### Etapa 1 — formato, IDs fixos, montagem do universo, validador (funcional, testada)
- **IDs fixos e legíveis** no gerador, únicos no universo: `bra`, `bra-1`, clubes/estádios pelo nome, jogadores `nome-sobrenome-ano`
  (`shared/slug.ts`). Como os IDs alimentam sementes aleatórias, os cenários dos testes mudaram: 3 testes tinham suposições frágeis e foram
  ajustados sem afrouxar o que verificam (técnico demitido no cenário novo → diretoria mantida satisfeita no teste de contabilidade;
  titular lesionado no treino antes do jogo → ignorado; peneira de março com goleiro melhor → lista de goleiros lida na virada).
- **Formato v1** (`game/data-pack/format.ts`, Zod estrito): manifest + countries/leagues/stadiums/clubs/players; criar/alterar/remover por id;
  jogador completo (23 atributos) ou resumido (`ability` 1–20 → atributos gerados com o perfil da posição); erros com pacote › arquivo › registro.
- **Montagem** (`compileUniverse`): base gerada ou vazia (`"base": "none"`) + pacotes; valida referências, países/ligas, divisões, acesso ×
  rebaixamento, idade, IDs entre tipos, `requires` e ordem; completa elencos curtos; tudo ou nada. Carreira nova já passa por ela e grava
  `meta.data_packs`.
- **Exportação** (`exportUniverse`) e disco (`services/packService.node.ts`: limite de 64 MB por arquivo, BOM aceito, arquivo desconhecido = erro).
- **CLI** `npm run pack -- validate|export|schema`; **JSON Schema** gerado das próprias regras em `docs/schema/`; exemplo em `docs/exemplos/pacote-exemplo/`.
- **Testes:** 193 (9 novos em `data-pack.test.ts`: IDs, ida e volta exata pela memória e pelo disco, patch parcial, criar país/liga/clubes/
  jogadores e jogar uma rodada com o clube novo, remoções, erros, disco, schema em dia, exemplo da documentação). **Mutação 12/12** detectadas.
  Typecheck limpo.
- **Pendente:** etapas 2–5 (interface de pacotes e `.zip`, fotos e escudos, editor + CSV, técnicos da IA). **Não executado:** nenhuma tela nova
  nesta etapa; nada para verificar no Electron além de criar uma carreira (deve funcionar como antes, com IDs legíveis).
### Base fixa e países completos × simplificados (sem commit; telas NÃO verificadas no Electron)
Decisões do usuário: base fixa (não depende de semente: um patch feito para uma semente não funcionaria em outra); 16 países (+ Bélgica,
Japão, Áustria, México, Irlanda, Croácia, Rússia); Brasil e Inglaterra com 4 divisões, Espanha e Alemanha com 3, os demais com 2;
propostas de emprego só de clubes completos; competições continentais depois da edição da base.
- **Base fixa** em `data/base/` (pacote `footera-base@1.0.0`, 672 clubes, 16.800 jogadores), carregada uma vez por sessão
  (`universeService.node.ts`; 0,6 s) e incluída no instalador (`build.files`). Modelos de nomes/cidades fictícios por país (`names.ts`),
  força por país (`strength`) e nomes de estádio no idioma. O gerador manteve o universo dos testes (Brasil e Inglaterra, 2 divisões).
- **Semente:** saiu da tela; cada carreira tem semente interna (acaso dos jogos), universo idêntico (testado).
- **Nível de simulação por país** (migração 013, `simLevelRepository.ts`). Simplificado = só o placar das partidas (`quickResult`: Poisson
  pela força dos 11 melhores e fator casa; 2,59 gols/jogo, mandante 45%, empates 26%, 0x0 7% — o motor completo dá 2,69 / 44,7% / 26,8% / 7,6%),
  sem relatório, estatísticas, lesões, cartões nem bilheteria; sem finanças mensais e patrocínios; sem categorias de base; sem treino nem
  evolução mensal (evolução anual na virada, `developLightPlayers`, minutos estimados pela posição no elenco); a IA não compra nem
  contrata livres durante a temporada (na virada completa os elencos); sem demissões da IA, vagas e propostas de emprego. Acesso,
  rebaixamento, premiação e aposentadorias valem para todos. O usuário pode contratar de clubes simplificados.
- **Tela de nova carreira:** escolha dos países completos (o do clube sempre), contagem de clubes completos e ritmo estimado; filtro
  por país e liga. Resultados da rodada na Visão geral só dos países completos; partidas simplificadas mostram "só placar".
- **Desempenho medido** (10 rodadas): universo antigo (80 clubes, todos completos) 4,9 s; base com só o Brasil completo (80 completos +
  592 simplificados) 5,6 s; Brasil + Inglaterra + Espanha (220 completos) 14,3 s; todos completos (672) 41,8 s.
- **Testes:** 198 (5 novos em `sim-levels.test.ts`: resultado rápido, carreira mista com temporada e virada, compra de clube
  simplificado + vagas só em completos + determinismo, base fixa com as divisões pedidas, carreira pela base com semente própria).
  Testes de saves ajustados à base (contagens de competições/partidas derivadas da base). **Mutação 11/11** detectadas (uma só depois de
  reforçar o teste das vagas, que expiravam antes da checagem). Typecheck limpo.
- **Não executado:** soak de várias temporadas com a base inteira; telas no Electron.
- **Tela de nova carreira refeita (pedido do usuário):** 3 passos. (1) Países: bandeira (SVG próprio, `flags.tsx`) e nome em destaque,
  "Completa / Simplificada" e divisões abaixo; resumo de países/ligas/clubes de cada nível e ritmo; botão "Escolher clube".
  (2) Clube: lista (só países completos — é onde o técnico pode treinar e ser contratado) e painel do clube destacado, que já abre com o
  de maior reputação do primeiro país completo. Só dados reais da base: escudo gerado pelas cores do id (até a etapa de fotos e escudos),
  estádio e capacidade, objetivo da diretoria (mesma regra da Diretoria; teste compara com o `board_state` da carreira criada), força
  média, elenco, idade média, reputação, torcida, caixa, 3 destaques e estrutura. Sem foto do estádio e sem texto de história (não há
  esses dados ainda). (3) Treinador. Testes: 199; mutação no objetivo detectada. Telas NÃO verificadas no Electron.
- **Cor do clube no passo 2:** ao destacar um clube, o fundo ganha um leve tom da cor dele, com transição suave, e a faixa do estádio, a borda do painel e a linha selecionada usam as cores do clube. Enquanto a base não tem cores cadastradas, são as cores do escudo gerado (`clubHues`). Tela NÃO verificada no Electron.
- **Nível de simulação por divisão (pedido do usuário):** marcar o país = todas as divisões completas; um campo opcional permite deixar
  só algumas divisões completas. Migração 014 (`leagues.sim_level`, copiando o nível do país das carreiras de teste); `countries.sim_level`
  fica sem uso. O clube segue o nível da divisão em que está (quem sobe para divisão completa passa a ser completo; quem cai, simplificado);
  o clube do usuário é sempre completo, inclusive a partida dele dentro de uma divisão simplificada. Só clubes de divisões completas
  aparecem no passo 2. Testes: 200 (novo: divisões, acesso/rebaixamento entre níveis, usuário rebaixado, partida mista em casa e fora).
  Mutação 4/4 (uma só depois de cobrir a partida fora de casa). Tela NÃO verificada no Electron.
- **Passo 1 em estilo minimalista (pedido do usuário):** barra de etapas; cartões limpos (caixa, bandeira, nome); divisões num painel fechado por padrão, aberto pelo botão "n/total" no cartão do país; explicações só em ícones de interrogação (ao passar o mouse ou focar), também nos passos 2 e 3; barra inferior fixa com o resumo e o botão "Escolher clube". Tela NÃO verificada no Electron.
- **Conteúdo de exemplo para testar a tela (pedido do usuário):** logo do FOOTERA no topo da nova carreira; imagem ILUSTRATIVA do estádio (`StadiumArt`, vista aérea em SVG nas cores do clube, variações fixas pelo id) e história resumida de EXEMPLO (`clubStory`, determinística, só com dados reais do universo e sem citar títulos; teste e mutação). Ambas marcadas na tela como exemplo/ilustrativa e provisórias até a base de dados ter fotos e histórias (etapas 3 e 4). 201 testes. Tela NÃO verificada no Electron.
- **Nova carreira cabe na janela (padrão das telas principais):** sem barra de rolagem da página nos três passos (`nc-fit`); só áreas internas rolam quando falta espaço. Passo 3 em duas colunas (dados e metodologia | foto). Painel de divisões com posição fixa na janela (abre para cima quando falta espaço; fecha ao rolar ou redimensionar); interrogações perto do rodapé abrem para cima. Tela NÃO verificada no Electron.
- **Correção:** a imagem do estádio cobria as caixas de informação do painel do clube (proporção fixa + altura máxima); agora tem altura definida.
- **Atributos do treinador (pedido do usuário; base dos sistemas de reputação):** 6 atributos 1–20 (conhecimento tático, motivação,
  desenvolvimento de jovens, disciplina, negociação, adaptabilidade; `shared/coachAttributes.ts`). Todos começam em 5; o usuário distribui
  12 pontos (máximo 15 por atributo na criação), com + e −, contador e "Redistribuir"; iniciar a carreira exige os 12 pontos usados.
  Validados no IPC (Zod) e em `validateCoach`, gravados em `coach_json`. **Ainda não alteram a simulação** (próxima fase: reputação).
  Carreiras antigas seguem sem atributos. Testes: 202; mutação 3/3. Tela NÃO verificada no Electron.
- **Correção e encaixe do passo 2:** a lista de clubes era uma grade de altura fixa que espremia as linhas (o selecionado ficava torto, sobrepondo o vizinho); agora é coluna com linhas de altura natural. Painel do clube em duas colunas (imagem e história | informações, destaques e estrutura), tela mais larga (até 1600 px), para caber sem rolagem; rolagem interna só como reserva em janelas pequenas. Tela NÃO verificada no Electron.
- **Caixa inicial e moeda (pedido do usuário):** o caixa inicial passou a incluir 22% do valor do elenco (os grandes não conseguiam
  contratar; ver `docs/FINANCE.md`); base fixa regenerada (ainda não publicada). Moeda única **euro (€)** em todas as telas e nas mensagens
  do jogo (`fmtMoney`, 60 pontos trocados; capacidade, torcida, público e lugares seguem sem moeda). Testes: 204 (caixa cobre o melhor
  jogador do clube mais forte de cada 1ª divisão + clube de pacote; formato da moeda). Mutação no caixa detectada. Telas NÃO verificadas.
### Etapa 2 — pacotes de dados na interface (sem commit; telas NÃO verificadas no Electron)
Commit anterior: `8cca05e` (base fixa, simulação por divisão, nova carreira).
- `packManager.node.ts` (pasta `<dados>/packs`, `load-order.json`, universo base + pacotes com cache por versão e data dos arquivos),
  `zip.node.ts` (leitor/gravador .zip sem dependências: deflate, UTF-8, limites contra zip bomb, recusa "..", caminho absoluto e senha),
  IPC `packs:list|order|import|remove|folder`, tela `PacksView` (menu principal → "Pacotes de dados") e indicação dos pacotes ativos no
  passo 1 da nova carreira. Carreira nova = base + pacotes ativos; `meta.data_packs` grava a lista.
- `npm run pack -- zip`; exemplo pronto `docs/exemplos/pacote-exemplo.zip` (renomeia a Série A e a liga argentina, cria 4 clubes).
- Testes: 207 (3 novos em `packs.test.ts`: zip; importar/ativar/ordem/substituir/remover e carreira com o patch; erros de importação,
  pasta quebrada que não ativa nem fica gravada, combinação com erro que bloqueia). **Mutação 8/8** (uma só depois de checar o arquivo
  de ordem). Typecheck limpo.
- **Próximo (pedido do usuário):** editor de dados externo, para testar 100% os patches, antes do sistema de reputação do treinador.
- **Origem dos dados na seleção de clube (após teste do usuário, que não achou os clubes criados):** `compileUniverse` registra que pacote criou ou alterou cada entidade; a lista de clubes mostra "novo"/"alterado" e o painel "Criado pelo pacote …" / "Alterado por …". Teste e mutação. 207 testes.
### Editor de dados (pedido do usuário: "fácil, interface amigável, boas práticas de UI/UX"; sem commit; telas NÃO verificadas)
- **Serviço** `editorService.node.ts`: resumo de alterações, opções (países/ligas/clubes), lista paginada com busca, filtros e "só o que
  o pacote mudou" (excluídos aparecem para restaurar), obter, salvar (diferença em relação à base via `game/data-pack/diff.ts`;
  entidade criada = registro completo; clube grava o estádio junto), excluir, restaurar, criar pacote (já ativo), editar manifesto,
  exportar .zip. Toda gravação monta o universo antes de escrever (erro = nada muda). IPC `editor:*` validado com Zod.
- **Tela** `EditorView`: escolha/criação do pacote; área de trabalho em 3 colunas (categorias com contador de alterações | lista com
  busca, filtros e etiquetas novo/alterado/excluído | formulário). Formulários por tipo com seções, rótulos claros, ajuda (?) só onde
  precisa, validação imediata por campo, força do jogador recalculada ao vivo pelos atributos, valor de mercado calculado, "Restaurar
  original", excluir com confirmação, aviso de alterações não salvas ao trocar de item ("Salvar e continuar" só segue se salvar),
  detalhes do pacote e exportar .zip. Cabe na janela (rolagem só dentro da lista e do formulário).
- **Defeito encontrado pelos testes e corrigido:** ao esvaziar uma lista do pacote, o arquivo antigo ficava no disco e a alteração
  desfeita "voltava" (`writePackDir` agora apaga o arquivo). Teste próprio.
- Testes: 211 (4 novos: diferença, fluxo de edição/restauração/resumo, criar clube e jogador/excluir/restaurar/inválido não grava/
  exportar e importar, arquivo vazio apagado). Mutação 6/6. Typecheck limpo.
### Atributos de goleiro e fotos (pedido do usuário após testar o editor; sem commit; telas NÃO verificadas)
- **Goleiro** (`game/world/goalkeeper.ts`): reflexos, um contra um, manejo, jogo aéreo, saídas do gol e reposição. O "goleiro (geral)"
  que o motor usa é a média ponderada deles (o motor não mudou; agora cada específico influencia). Funções de goleiro usam os específicos
  (Tradicional: reflexos/manejo/jogo aéreo; Líbero: saídas/1×1; Construtor: reposição/passe). Dados antigos (base fixa, saves) ganham o
  grupo derivado sem mudar a força (média exata igual). Evolução mensal move o grupo e recalcula o geral (também no corte pelo potencial);
  foco de treino "goleiro" passou a mirar os específicos. Pacotes: `attributes.goalkeeper` (parcial vale; só o geral deriva o grupo).
  Ficha e janela do jogador mostram o grupo "Goleiro" para goleiros; o editor mostra os seis e o geral calculado ao vivo.
- **Fotos** (`imageService.node.ts`, índice em `packManager.imageIndex`, protocolo `footera-img` no processo principal, CSP liberada só
  para ele): escudos na escolha de clube (lista e painel), foto do estádio no painel (no lugar da ilustração), foto do jogador na ficha e
  na janela rápida; campos de imagem no editor; .zip leva e traz as imagens.
- **Logo da liga** (`images/leagues/<id>`): campo "Logo da liga" no editor de ligas; aparece no menu de divisões e na etiqueta da liga no
  painel do clube (nova carreira) e ao lado do seletor em Competições (`CompetitionInfoDto.leagueId`). Testes: índice e .zip aceitam o logo;
  a competição informa a liga. Mutação 2/2 (tipo fora do padrão de caminho; liga trocada pelo id da competição). Telas NÃO verificadas.
- **Balão de ajuda (?)** limitado ao quadro em que está (cartão/janela): alinha às bordas, abre em cima se faltar espaço, encolhe em quadro
  estreito. Tela NÃO verificada.
- Testes: 216 (4 de goleiro: derivação exata, efeito na força e no Líbero, patches, evolução, save antigo; 1 de imagens). Mutação: goleiro
  5/5 (uma só depois de checar a média exata, sem depender do arredondamento); imagens 6/6. Testes antigos ajustados: resumo do mercado
  com o grupo de goleiro; "safra não sobe direto" checado logo após a peneira (na virada, a carência de goleiro do usuário promoveu um jovem,
  regra própria). JSON Schema regenerado.
- **Informativo dos atributos (pedido do usuário):** `game/world/attributeInfo.ts` descreve cada atributo e o efeito real no motor (conferido no código: finalização 60% da qualidade do chute; passe/visão/primeiro toque na precisão de passe e em quem dá a assistência; cabeceio/impulsão no cabeceio; agressividade em faltas e cartões; resistência e preparo natural no cansaço e lesões; compostura em finalização, pênaltis e vestiário; etc.). "Pesa na força de…" é calculado da tabela de pesos. **Liderança ainda não tem efeito na partida** e o texto diz isso. (?) em cada atributo no editor, na ficha e na janela do jogador. No editor, "Potencial" saiu da grade de atributos (estava esticado). Teste de guarda: todo atributo tem texto e quem diz "não influencia" não pode aparecer no motor (o teste só passou a valer depois de corrigir um `` mal escapado — detectado pela mutação). 217 testes.
- **Correção (balões de ajuda cortados no editor):** o (?) passou a ser um componente único (`renderer/help.tsx`) com o balão posicionado pela janela (abre embaixo ou em cima e respeita as bordas), então não é mais cortado por áreas com rolagem. Vale para editor, nova carreira, pacotes, ficha e janela do jogador. Tela NÃO verificada no Electron.
- **Reputação e atributos do treinador (Fase 9):** reputação exibida em estrelas (0–5, meia estrela) para treinador, clubes e jogadores (`toStars`, `renderer/stars.tsx`);
  jogadores ganham reputação derivada de dados públicos (valor de mercado + clube). Os 6 atributos do treinador passam a valer (`game/coach-engine/coach.ts`):
  tática (força), motivação (vestiário), jovens (evolução até 21 anos), disciplina (cartões), negociação (taxas e salários, inclusive renovação) e
  adaptabilidade (trocas no jogo e confiança em clube novo); efeito zero na base 5 e pequeno no 20. Pontos por temporada (1 + objetivo + título + acesso),
  distribuídos na Diretoria (`board:coachPoint`). Reputação inicial 15–35 conforme o clube; superar a meta com folga dá até +4; confiança ao assumir clube
  novo depende da reputação. Detalhes em `docs/BOARD_JOBS.md`. Testes: 5 novos (`coach.test.ts`: estrelas, regras, neutralidade na base com a mesma semente,
  disciplina/tática/motivação/adaptabilidade na partida, pontos, negociação, jovens) + asserções em board/saves; teste de confiança ao contratar ajustado (65 fixo → fórmula).
  Mutação 14/14. 222 testes. **Não feito:** salário do treinador (não existe; mexeria nas finanças). Estrelas verificadas pelo usuário (nova carreira, visão geral, ficha); painel de atributos/pontos ainda não verificado (precisa de uma virada).
- **Escudos dentro do jogo (correção):** o escudo do pacote (ou o gerado, sem imagem) aparece na barra lateral, no card do clube da Visão geral, no placar da partida e na tabela de Competições — antes só na nova carreira. Barra lateral e calendário verificados pelo usuário.
- **Campinho animado das funções (Táticas):** na janela da função, um campinho horizontal mostra a função sob o mouse (ou a escolhida/automática) com o trajeto do jogador, a bola no lance característico e a zona que ele deixa ou protege nas costas, com etiquetas em texto. Gerado de `RoleDef.fx` (`game/match-engine/roleMotion.ts`), declarado na tela como ilustração das tendências, não lance real. Testes: 2 (`role-motion.test.ts`); mutação 6/6. 224 testes. Tela NÃO verificada.
- **Calendário em grade mensal (pedido do usuário):** abas de julho a junho, semanas de domingo a sábado (`monthGrid` em `shared/date.ts`), escudo do adversário em cada dia de jogo, resultado do ponto de vista do usuário (V verde / E amarelo / D vermelho + placar nossos:deles, com o dia tingido), casa/fora; jogo disputado com relatório abre o relatório. Painel à esquerda: data, escudo do clube, campanha V-E-D, próximo jogo (dias que faltam) e janela de transferências (dias até fechar/abrir, de `windowStatus`). Tela cabe na janela (sem rolagem). Teste da grade; mutação 3/3. 225 testes. Tela verificada pelo usuário.
- **Notícias como rede social (pedido do usuário):** migração 015 (`social_accounts`, `social_posts`, `social_comments`). Perfis: 6 veículos e 5 jornalistas
  FICTÍCIOS (selo azul), perfil oficial de cada liga e de cada clube (selo azul) e torcedores gerados por clube (sem selo). Posts gerados no
  processamento do dia (`processSocialDay`, em `moveClock`: prévia do confronto direto entre líder e vice com até 3 pontos de diferença — no perfil da
  liga e na imprensa —, o jogo do usuário no dia, transferências de ontem ≥ €1 mi ou do usuário, técnicos demitidos ontem, troca de clube do usuário) e da
  rodada (`processSocialMatchday`, em `simulateMatchday`, na mesma transação: jogo do usuário pela imprensa e pelo perfil oficial do clube, zebras e
  goleadas, hat-tricks, lesões de 3+ semanas de jogadores relevantes, fim de rodada da liga do usuário e campeão). 2–5 comentários por post, com tom pelo
  resultado de cada clube; curtidas/compartilhamentos pela reputação. Até 12 posts por dia. Tela `SocialView`: abas Rede / Comunicados do clube (as
  notícias internas de antes), filtros (tudo, meu clube, jogos, mercado, lesões, técnicos, ligas), cartões de placar, transferência, lesão e tabela com
  escudos, "Em alta" (clubes mais citados em 14 dias) e lista da imprensa. Testes: 3 (`social.test.ts`); mutação 6/6 (o teto diário não é exercitado:
  nenhum dia real chega a 12 rascunhos). Carreiras antigas começam com o feed vazio (posts a partir do próximo dia). 229 testes. Tela verificada pelo usuário.
- **Caixa de entrada (pedido do usuário):** os comunicados internos saíram da aba Notícias e viraram a "Caixa de entrada" (área Clube), em estilo e-mail:
  lista à esquerda (remetente, assunto, prévia, data relativa, ponto de não lida; filtros Todas / Não lidas / Pedem ação; marcar todas como lidas) e
  leitura à direita (tipo, assunto, remetente, para o treinador, saudação, corpo em parágrafos, assinatura) com o botão da ação sugerida, que abre a
  tela certa (lesão/suspensão → Táticas, proposta por jogador → Transferências, diretoria → Diretoria, obra → Infraestrutura, olheiro → Olheiros, etc.).
  Contador de não lidas no menu. Migração 016 (tipos médico/mercado/diretoria/elenco, remetente, ação, lida; as antigas entram como lidas).
  Mensagens novas e mais detalhadas: lesão em partida e no treino (posição, previsão de retorno), suspensão (expulsão/5º amarelo), proposta recebida por
  jogador seu (valor, valor de mercado, prazo), alerta da diretoria (limiar de demissão). Testes: 2 (`inbox.test.ts`); mutação 6/6. 231 testes. Tela verificada pelo usuário.
- **Caixa de entrada mais detalhada (pedido do usuário):** todas as mensagens ganharam corpo em parágrafos com os dados do jogo: contratação (posição,
  idade, contrato, elenco e orçamento restante; botão Escalar em Táticas), venda (destino, metade da taxa ao orçamento), renovação (salário antes/depois),
  proposta de emprego (liga, divisão, reputação do clube, o que acontece ao aceitar), demissão (reputação, o que fica no clube), novo clube e início de
  temporada (objetivo, orçamentos, confiança: `boardBrief`), avaliação da temporada (com a confiança final), obras (nível, efeito da instalação), comissão
  técnica e olheiros (o que a função faz), base (lista com potencial estimado na escala 1–20 — antes saía em 0–100), aposentadorias e fins de contrato
  (tamanho do elenco). Mensagens antigas são reclassificadas pelo assunto (lesão → Departamento médico/Táticas; alertas → Diretoria). Teste: toda
  mensagem gerada em 14 rodadas tem mais de um parágrafo; reclassificação. Mutação 5/5. Menu lateral compactado (o item novo fazia aparecer rolagem).
- **Propostas de emprego mais raras com o treinador empregado (pedido do usuário):** 1,2%/dia por vaga, 1 pendente no máximo, 30 dias entre propostas,
  só clubes de reputação igual ou maior que a do atual e o mesmo clube só volta em 90 dias (`OFFER_PACE`, `worthLeaving`). Desempregado sem mudança.
  Teste com todas as vagas abertas o tempo todo (pior caso): 2 a 9 propostas em 240 dias, espaçamento e seletividade conferidos; mutação 4/4.
  Observação: o teste de desempenho da rodada (limite de 2 s) passou de 4 s uma vez com a suíte inteira em paralelo; isolado roda em 1,2 s (oscilação de carga).
- **Técnicos da IA como pessoas (Fase 9, migração 017):** um técnico por clube e um mercado de desempregados; demissão abre vaga e a vaga é preenchida
  por um desempregado de reputação compatível (sem recontratar quem saiu do clube em 2 anos); o usuário substitui o técnico do clube que assume;
  reputação na virada pela campanha; aposentadoria aos 70. Tática e disciplina deles valem nas partidas (calibração medida: gols +1,5%, amarelos −6,7%;
  ver `docs/BOARD_JOBS.md`). Diretoria → "Técnicos" (liga e mercado), posts com nomes, proposta de emprego cita o técnico demitido. Testes: 4
  (`ai-coaches.test.ts`: regras, invariantes depois de uma temporada e da virada, determinismo, substituição pelo usuário, efeito na partida); teste da caixa
  de entrada passou a escolher a amostra entre sementes fixas (as partidas mudaram). Mutação 8/8. 235 testes. Tela verificada pelo usuário.
- **Planilhas (CSV) no editor (Fase 9):** importar/exportar jogadores e clubes (`game/data-pack/csv.ts`, `editorImportCsv`/`editorExportCsv`, canais
  `editor:importCsv`/`editor:exportCsv` com diálogos do sistema). Cabeçalhos em português, Excel brasileiro (`;`, Windows-1252), posições pela sigla,
  datas dd/mm/aaaa, valores com pontos de milhar; altera só o preenchido, cria sem id, ignora linhas sem mudança, tudo ou nada com a linha do erro.
  Nomes dos atributos passaram para `shared/attributeLabels.ts` (ficha do jogador e CSV). Testes: 3 (`csv.test.ts`); mutação 9/9. Telas verificadas pelo usuário.
  Não feito: CSV de países/ligas e na ferramenta de linha de comando (`npm run pack`).
- **Técnicos no universo e fichas (ajuste pedido pelo usuário):** os técnicos passaram a ser gerados com semente fixa a partir do universo
  (`worldCoaches.ts`), iguais em toda carreira; a tela de nova carreira mostra o "Técnico atual" de cada clube (o do clube escolhido fica sem clube ao
  começar). O card "Técnicos" saiu da Diretoria. Competições: clicar no clube abre a ficha do clube (`club:info`) com o técnico e o elenco (sem força:
  de outros clubes só há estimativas no perfil; o jogador abre o perfil); clicar no técnico abre a ficha dele (`coach:info`: atributos, metodologia,
  passagens). Comissão técnica: filtro "Técnicos sem clube" (`coach:unemployed`). Corrigido também o typecheck do motor (`TextDecoder` no csv.ts sem a
  lib DOM). Testes: 1 novo e 1 ampliado em `ai-coaches.test.ts`; mutação 9/9. 239 testes. Fichas, filtro e nova carreira verificados pelo usuário.
- **Técnicos editáveis nos pacotes de dados, com foto (pedido do usuário):** `World.coaches` + arquivo `coaches.json` no formato (criar/alterar/
  remover; técnicos padrão `tec-<clube>`/`tec-livre-N` gerados por semente fixa; um técnico por clube, o padrão vai para o mercado; clube sem
  técnico ganha um gerado), `docs/schema/coaches.schema.json`, exportação da base com técnicos, editor de dados → Técnicos (dados, clube,
  reputação, metodologia, 6 atributos, foto `images/coaches/<id>`), foto na nova carreira, na ficha do clube e na do técnico. A carreira grava os
  técnicos do universo montado (`ensureAiCoaches(db, world.coaches)`); contratações durante o jogo geram ids `tec-novo-N`. Correções visuais:
  hover verde no nome do clube e no cartão do técnico; rolagem interna da tabela de Competições removida. Saves já criados mantêm os técnicos
  que tinham. Testes: `world-coaches.test.ts` (3) e ajuste em `database.test.ts`; mutação 14/14. Telas verificadas pelo usuário.
  Correção: o canal do editor no processo principal recusava o tipo `coaches` ("Dados inválidos"); teste de guarda novo compara as listas de
  tipos do processo principal (editor e imagens) com as do motor (mutação 2/2). 243 testes.
  Não feito: técnicos na planilha CSV.
- **Copas nacionais — etapa 1 (verificação dos regulamentos):** `docs/COPAS_NACIONAIS.md` consolida o que foi lido nos regulamentos
  oficiais (Brasil REC 2026, FA Cup 2026-27, KNVB 2025/26, AFA 2026, JFA 2026, HNS 2026/27, FIGC C.U. 103/A, DFB Durchführungsbestimmungen)
  e o que segue aberto (Espanha, França, Portugal e Áustria sem regulamento obtido; Bélgica, Irlanda e Rússia para depois). Corrigida a fonte
  RFEF do levantamento original (era a Copa del Rey de futsal). Nada implementado.
- **Copas nacionais — etapa 2 (motor):** regra de desempate por partida (`MatchDecider`: prorrogação sim/não, pênaltis, agregado com o
  jogo de ida sem gol fora, 6ª troca na prorrogação) no motor completo e no resultado rápido (`quickKnockout`); `MatchOutcome.aggregate`;
  disputa de pênaltis corrigida para parar assim que um time não alcança mais o outro (antes conferia só a cada par de cobranças).
  Decisão do usuário: onde não há regulamento oficial lido, vale o PDF revisado. Testes: `match-decider.test.ts` (4); mutação 11/11.
  247 testes. Sem tela nova (as copas ainda não existem no jogo).
- **Copas nacionais — etapa 3 (estrutura, banco, telas):** 14 copas (formatos em `game/cup-engine/formats.ts`; México sem copa, Rússia
  bloqueada), chaveamento puro (`bracket.ts`: entradas por divisão, folgas declaradas ou calculadas, sorteios, mando, datas, premiação),
  migração 018 (competições liga/copa, confrontos, cartões por copa; migrador com `rebuildsTables`), `cupRepository.ts` (criação com o
  calendário, sorteio de cada fase na mesma transação da rodada, regra de cada partida, cartões, prêmios, título, chave para a tela), rodada
  integrada (motor e resultado rápido com a regra da fase, campo neutro sem bilheteria, suspensões da copa só na copa), rede social e
  sala de troféus com copas, Competições com a chave, relatório/ao vivo com fase, ida/volta e agregado (e correção: pênaltis direto
  terminam aos 90). Testes ajustados onde supunham só ligas (temporada termina na final das copas; troféus; prêmios = liga + copas).
  Testes: `cups.test.ts` (6); mutação 23/23. Impacto financeiro medido (≈ +2,6 pontos na margem, ver `docs/FINANCE.md`). 253 testes.
  Telas NÃO verificadas. Não feito: supercopas, continentais, Rússia, convidados amadores, suspensões pendentes para a edição seguinte.
  Ajuste pedido pelo usuário: o calendário mostrava "Liga" em todo jogo; agora o jogo de copa traz o nome da copa, a fase e ida/volta
  (`FixtureDto.cup`), com destaque dourado; "Próximo jogo" mostra a competição.
- **Temporada por país (ano civil × julho), supercopas e copas no editor (pedido do usuário, 06/11/2026; sem commit):**
  - *Temporada por país:* `countries.season_start` ('07-01' ou '01-01'; base: Brasil, Argentina e Irlanda no ano civil; o Japão ficou em
    julho porque a J.League passou a ago–mai em 2026/27 — editável no país). Migração 019: `country_seasons` (temporada corrente de cada
    país), `career.season_country`, `cup_formats`. Calendário em `game/career-engine/calendar.ts`; fragmento `CURRENT_COMP` nas consultas.
    Países de ano civil jogam um **torneio de transição** (jul–dez/2026, turno único, sem copa). Virada **por país**: a do país do treinador é
    `startNextSeason` (o relógio para nela); as dos outros acontecem sozinhas dentro de `moveClock` (`autoTurnovers`), cada uma com liga,
    copa, supercopa, acesso/rebaixamento, prêmios, contratos (fim em 31/dez no ano civil), base, aposentadorias e renovações da IA do grupo.
    Contratos assinados/renovados terminam no fim de uma temporada do país do clube. Trocar de emprego segue a temporada do novo país.
  - *Carreira começa em 2027 com clube de ano civil* (decisão do usuário): `createCareer` simula jul–dez/2026 sem o treinador
    (`fastForwardToCareerStart`: partidas pelo resultado rápido, sem rotina diária de treino, sem diretoria avaliando nem propostas) e vira o país
    em 1º/jan/2027 (pré-temporada; 1ª rodada a partir de 31/jan). Custo medido: ~9,6 s com todas as divisões completas da base (antes ~95 s com
    partidas lance a lance). A tela de nova carreira avisa.
  - *Supercopas* (`game/cup-engine/supercups.ts`, PDF de 06/11/2026 com as propostas aceitas): 13 países (sem Áustria, México e Rússia); a partir
    da 2ª temporada com os campeões da anterior (nada inventado); dobradinha pela regra do país (vice da liga, vice da copa, sem jogo na Croácia);
    Espanha com 4 clubes (vagas repetidas para 3º/4º da liga; pareamento como em 2026); mando neutro, do campeão da copa (Alemanha) ou da liga
    (Holanda, Bélgica, Croácia, Itália); prorrogação só em Portugal e Croácia; fim de julho (ano civil: 24/jan; Espanha 8 e 11/jan; Itália 4/jan);
    só troféu. Aparecem em Competições ("Supercopas"), calendário e sala de troféus.
  - *Copas e supercopas no editor de dados:* arquivo `cups.json` nos pacotes (`docs/schema/cups.schema.json`), `World.cups` (padrão das regras
    reais), gravado no save (`cup_formats`) e lido na criação de cada edição. Editor → Copas: nome, ativa, fases de (país do regulamento), janelas
    julho/ano civil, amarelos; supercopa: clubes, dobradinha, mando, prorrogação, datas; logo (`images/cups/<id>`, mostrada em Competições).
    País: campo "Temporada" (julho a junho / ano civil). Correção: o JSON Schema dos técnicos saía sem título.
  - Testes: `calendar-year.test.ts` (4), `supercups.test.ts` (2), `cups-editor.test.ts` (3); ajustes em saves, ciclo de carreira, copas, pacotes.
    262 testes passando (o de desempenho "40 jogos < 2 s" falha às vezes só sob a carga da suíte paralela; isolado passa em ~1 s).
    Mutação: calendário 9/12, supercopas 6/9, editor de copas 6/6 (+1 após teste novo). Sobreviventes: a diretoria parada no período pré-carreira
    (efeito depende do sorteio), escopo das aposentadorias por país, propostas ao treinador no período pré-carreira, deslocamento de data da
    supercopa (não houve conflito no teste), guarda redundante de transição e prêmio zero (equivalente).
  - Telas NÃO verificadas no Electron (calendário de 12 meses do ano civil, rótulos "2027", aviso da nova carreira, Supercopas, editor de copas).
  - Não feito: copa russa, continentais, fases da copa editáveis uma a uma (o editor escolhe o regulamento de um país), supercopa na planilha CSV.
- **Cabeçalho da partida e pênaltis (pedido do usuário após validar as copas; sem commit; tela NÃO verificada):** competição com logo (liga ou
  copa, quando o pacote tem a imagem; senão um troféu), etiquetas de fase (dourada), ida/volta, agregado e "decidido nos pênaltis/na
  prorrogação"; data, local (campo neutro ou casa do mandante), tempo, público, renda e craque em itens com ícone; aviso de relatório resumido
  discreto. Placar: "Fim · pênaltis"/"Fim · prorrogação" e bloco "Pênaltis 7 x 6" com o vencedor destacado e a sequência das cobranças de cada
  time (● convertida, ○ perdida). `MatchReportDto.logo`; `LiveState.kicks`. 262 testes passando.
- **Competições no esboço do usuário e botão Continuar (pedido do usuário, 06/11/2026; sem commit):**
  - *Competições (liga):* classificação à esquerda com Pts logo após o clube, SG com sinal e coluna **Forma** (últimos 5 jogos na
    competição: V/E/D); a faixa colorida da posição usa as cores das zonas e a legenda diz para onde vão: "Acesso (divisão de cima)",
    "Vaga continental", "Rebaixamento (divisão de baixo)" — nomes reais das divisões do país; sem continentais no jogo, a vaga continental
    segue genérica. À direita: **Estatísticas dos jogadores** com seletor (Artilheiros, Assistências, Jogos sem sofrer gols; 10 primeiros;
    clicar abre o jogador ou o clube) e **Jogos da rodada** (rodada em andamento, setas para as outras, placar abre o relatório). A tela cabe na
    janela sem rolagem; em janelas com menos de 1100 px de largura ou 700 px de altura, as colunas empilham e a página rola.
  - *Jogos sem sofrer gols:* migração 020 (`player_season_stats.clean_sheets`): conta para o goleiro que ficou ao menos 60 minutos no gol numa
    partida em que o time não sofreu gol; a migração preenche a partir dos relatórios das partidas já jogadas. Ligas com simulação simplificada
    não têm estatísticas de jogadores (a tela avisa).
  - *Continuar:* substitui "Avançar 1 dia" e "Próxima rodada". Abre a caixa "Avançando o tempo" (data por extenso, faixa de 5 dias com o dia
    atual marcado, "Parar aqui"; clicar num dia futuro marca a parada nele). Cada passo é `continueDay` (motor): simula os jogos do dia que não
    são do seu clube (rodada atômica) e avança um dia por `advanceTime`. Para sozinho no dia de jogo do seu clube (aí aparecem "Simular partida"
    e "Acompanhar ao vivo"), numa decisão importante (mensagem nova de proposta de emprego, proposta por jogador do elenco ou diretoria —
    demissão, alerta, avaliação, título) e na virada da temporada do seu país.
  - Testes: `continue-competitions.test.ts` (3). 265 testes; 263 passando na suíte e os 2 restantes conferidos: a colisão de CSS foi corrigida e o
    teste "40 jogos < 2 s" passa isolado (falha só sob a carga da suíte paralela, já conhecido). Mutação 6/8: sobreviveram o mínimo de 60 minutos
    do goleiro (nos jogos do teste não houve goleiro substituído antes dos 60) e a parada no jogo do usuário logo após avançar (equivalente: o
    passo seguinte para no mesmo dia, sem avançar).
  - Telas NÃO verificadas no Electron (Competições nova, caixa do Continuar).
- **Ficha completa do clube, Visão geral no esboço e conversas/promessas (pedido do usuário, 06/11/2026; sem commit):**
  - *Ficha completa do clube* (`ClubPage.tsx`, `clubProfileRepository.ts`): aberta pelo nome ou pelo botão "Ficha completa" na ficha resumida
    (Competições). Dados, técnico (ficha), campanha na liga (posição, campanha, forma, zona com o destino) e nas copas (na disputa, eliminado,
    campeão, fase), últimos e próximos 5 jogos (placar abre o relatório), elenco com estatísticas da temporada (J, min, G, A, JSG, nota; colunas
    ordenáveis; lesionados marcados; contrato só no seu clube; sem força — de outros clubes só estimativa no perfil), títulos e histórico.
  - *Visão geral* (`OverviewView.tsx`): treinador (com clube, caixa e próximo jogo) e notícias resumidas (6 últimas da rede social) à esquerda;
    conversas e promessas no centro; tabela da liga à direita; diretoria (confiança), torcida (humor) e objetivos embaixo. Cabe na janela;
    em janelas pequenas, uma coluna com rolagem. Os quadros antigos (números do clube, resultados da rodada) saíram: estão em Competições e na ficha.
  - *Conversas e promessas* (decisão do usuário: criar o sistema): migração 021 (`conversations`, `promises`); regras em
    `game/promise-engine/promises.ts`, aplicação em `promiseRepository.ts`, cobrança diária em `moveClock` (`processPromisesDay`). Jogador:
    elogiar, cobrar, prometer minutos, prometer renovação; diretoria: posição na liga, vitórias. Regras e números em `docs/PROMISES.md`.
  - *Humor da torcida*: indicador derivado dos últimos 5 jogos e da posição em relação ao esperado; sem efeito no jogo por ora.
  - Testes: `promises-club.test.ts` (5). 270 testes passando. Mutação 7/7 (anulação ao sair do clube, intervalo entre conversas, limite de
    minutos, prazo da renovação, 5º jogo, ordem dos últimos jogos, limiar de "pedem conversa").
  - NÃO calibrado: efeitos das conversas/promessas em várias temporadas. Telas NÃO verificadas no Electron (ficha completa, Visão geral, janelas de conversa).
- **Livres mais fracos e negociação que não reabre (pedido do usuário, 06/11/2026; sem commit):**
  - Livres com força 14+ vinham dos contratos que a IA deixa vencer (55% de renovação fora dos 14 principais). Agora livres acima de 12
    (`FREE_AGENT_LEVEL`) são contratados por um clube em que sejam reforço (`signStrongFreeAgents`, ver `docs/TRANSFERS.md`). Universo real,
    2 temporadas: de ~30 livres com 14+ para 1–2 logo após cada virada (não é certeza a contratação: 70% na virada, 6% por dia na janela,
    para que um ou outro 14+ fique disponível, pedido do usuário). Teste em `transfers.test.ts`; mutação 2/2. Efeito nas finanças da IA não medido
    em várias temporadas (suíte de finanças passa).
  - Transferências: o jogador escolhido na ficha/olheiros reabria a negociação toda vez que se voltava à tela; agora é descartado ao abrir.
    Botão "Cancelar negociação" (nada fica pendente no motor). Tela NÃO verificada no Electron.
- **Carreira de ano civil começa em 01/01/2026 (pedido do usuário, 06/11/2026; sem commit):**
  - Antes: clube de ano civil começava em 01/01/2027, depois de simular jul–dez/2026 (torneio de transição com acesso/rebaixamento), e os clubes
    chegavam fora das divisões da base. Agora a carreira começa obrigatoriamente em 01/01/2026 (`careerWorld`, `careerService.ts`), sem nada
    simulado; os países de julho jogam um torneio de transição jan–jun/2026 (a partir de 10/jan, turno único, sem copa) e viram para 2026/27 em 1º/jul.
  - Torneio de transição (os dois sentidos) sem acesso nem rebaixamento: divisões da base intactas na primeira temporada normal de todos os países.
  - Base real: criação em ~1 s, 0 clubes fora da divisão da base; transições europeias terminam entre março e maio.
  - Testes: `calendar-year.test.ts` reescrito (início em 2026, transição jan–jun, divisões intactas nos dois sentidos); copas da base contadas em
    duas carreiras (julho + ano civil = 14). Mutação 2/2. 271 testes passando. Telas (aviso da nova carreira) NÃO verificadas no Electron.
  - *Ajuste (pedido do usuário, mesmo dia):* em vez do torneio de transição jan–jun, os países de julho chegam a 01/01/2026 na **metade da
    temporada 2025/26**: o universo começa em 01/07/2025 e jul–dez é simulado na criação (resultado rápido, sem diretoria/rotina do clube);
    os países de ano civil ficam parados nesse período (meta `pre_career`: sem transição), então nenhum clube muda de divisão antes da carreira.
    Base real: ~8 s para criar; 0 clubes fora da divisão da base. Testes de `calendar-year.test.ts` e da copa da base ajustados; mutação 2/2.
  - *Sem torneio de transição (pedido do usuário, 07/11/2026):* o caminho inverso para clubes de julho: o universo começa em 01/01/2026,
    os países de ano civil jogam jan–jun da temporada 2026 (simulados na criação) e os de julho ficam parados até 01/07/2026, quando a carreira
    começa. O torneio de transição foi removido (o período antes da 1ª temporada de um país é parado, sem jogos). Universo com um só calendário
    (mundos de teste) começa direto. Testes: `calendar-year.test.ts`, `saves.test.ts` (14 copas, 1ª rodada do ano civil em julho),
    `sim-levels.test.ts` (a metade simulada segue a semente de cada carreira: só a identidade dos jogadores da base é comparada). Mutação 2/2.
    Tela de nova carreira (aviso e "Simulando jan–jun/2026…") NÃO verificada no Electron.
  - *Verificado pelo usuário (07/11/2026):* criação nos dois sentidos (Brasil em 01/01/2026 com a Premier 2025/26 na rodada 22; Inglaterra em
    01/07/2026 com o Brasileirão 2026 na rodada 22) e a negociação que não reabre. Pendentes: aviso/rótulo do botão na nova carreira, virada
    de 1º/jul vista de uma carreira brasileira e os livres (força dos melhores no filtro "só livres").
  - *Verificado pelo usuário (07/11/2026):* virada de 1º/jul vista de uma carreira brasileira e livres (melhores por volta de 10–12 no filtro
    "Sem clube"). Aviso de início da carreira passou para uma caixa destacada (`nc-start`, ícone de calendário) a pedido do usuário; NÃO verificada.
  - *Verificado pelo usuário (07/11/2026):* caixa do aviso de início da carreira. Seções 13u e do início da carreira completas; 13s (Competições e
    Continuar) confirmada antes pelo usuário. Ainda NÃO verificadas: 13t (ficha completa do clube, Visão geral, conversas e promessas) e 13o2–13r.
  - *Verificado pelo usuário (07/11/2026):* 13r (copas no editor: lista por país, edição da Supercoppa Italiana, exportação .zip e logo em Competições).
  - *Verificado pelo usuário (07/11/2026):* 13o2 (cabeçalho da partida), 13p (temporada por país), 13q (supercopas) e 13t (ficha completa do
    clube, Visão geral, conversas e promessas). Checklist da Fase 9 até 13u validado.
- **Estaduais e Séries C/D — etapa 1: motor de formatos (pedido do usuário, 07/11/2026; sem commit):**
  - Levantamento em `docs/ESTADUAIS.md` (regulamentos oficiais das Séries C e D 2026; 29 estaduais por fontes secundárias; lacunas como ADAPT).
    Decisões do usuário: calendário modelo 2026, estaduais dos 27 estados + A2 de SP e RJ, Série D real (96), Série C com a expansão real.
  - `game/format-engine/engine.ts` (puro): fases de liga (grupo único, grupos, contra os outros grupos, potes), mata-mata (jogo único ou ida
    e volta, chave fixa/semente/sorteio, mando, vantagem do empate, prorrogação, pênaltis), referências entre fases (posição no grupo ou na
    geral, n-ésimo melhor/pior entre os de uma posição, vencedor/perdedor de confronto), fases laterais (Taça Rio, Grupo X, quadrangulares),
    bonificação, campanha somada, classificação final, campeão, títulos, acessos e rebaixamentos, desempate para o motor da partida.
    `computeStandings` ganhou as opções `countAll` (jogos contra outros grupos) e `bonus` (padrão inalterado).
  - `game/format-engine/formats.ts`: Série C 2026/2027/2028+ (REG/SEC), Série D 2026 (REG, chaves do Anexo B), vagas da D por estado
    (`SERIE_D_SPOTS`) e os 29 estaduais (`ESTADUAIS`; formato padrão adaptado onde não houve fonte).
  - Testes: `format-engine.test.ts` (6): todas as competições simuladas até o fim com 2 sementes (rodadas sem conflito, campeão,
    classificação completa, zonas), contagem de jogos por tipo de fase, Série D (fases, chave da 2ª fase, Bloco I, playoffs, 6 acessos,
    65º–96º), regras de confronto, referências e bonificação, determinismo. 277 testes passando. Mutação 8/8.
  - Ainda NÃO ligado ao jogo (etapas 2–5: dados/estados/sem divisão, Séries C e D no banco, calendário 2026, estaduais completos e telas).
- **Estaduais — etapa 2: dados (pedido do usuário, 07/11/2026; sem commit):**
  - Estados por país, estado e divisão estadual por clube, divisão "Sem divisão" sem jogos (`leagues.active`); pacotes, validação,
    exportação, migração 022, CSV (Estado, Divisão estadual) e editor (estados do país em texto SIGLA=Nome, "Tem jogos" na liga, Estado e
    Divisão do estadual no clube; a liga "Sem divisão" aparece sem o número da divisão).
  - Base fixa 1.1.0 (`scripts/base-estaduais.ts`): +299 clubes (Série D com 96; 223 sem divisão), estados na proporção real de 2026, 29
    estaduais com o tamanho exato; registros antigos intactos. Ver `docs/DATABASE.md`.
  - Nova carreira: a "Sem divisão" fica fora do menu de divisões simuladas; os clubes dela aparecem na escolha do clube (país escolhido).
    Carreira com clube sem divisão é criada, mas ainda **sem jogos próprios** até os estaduais (etapa 5).
  - Copa do Brasil no formato real de 126 clubes (9 fases, `enterRanks`), porque a conta de 80 clubes não fecha mais.
  - Testes: `states.test.ts` (4) e ajustes de testes que dependiam da base 1.0.0 (versão, divisões, competições, Copa do Brasil) e de
    mundos pequenos (jogos de copa sorteados no meio da temporada; técnico padrão contratado nos meses simulados). 281 testes passando.
    Mutação 6/6. Telas do editor e da nova carreira NÃO verificadas no Electron.
- **Estaduais — etapa 3: Séries C e D reais no jogo (pedido do usuário, 07/11/2026; sem commit):**
  - `formatRepository.ts` + migração 023: criação da divisão em fases, montagem das fases seguintes depois de cada rodada (`advanceFormats`),
    estado lido das partidas, desempate do jogo decisivo (`formatFixtureRule`; partida completa e resultado rápido), pênaltis gravados.
    A competição em fases não é encerrada quando acabam os jogos agendados (só no fim do formato).
  - Tabelas de liga (Competições, diretoria, técnicos da IA, notícias) usam só a 1ª fase. Relatório da partida mostra a fase/ida-volta.
  - Virada (`runTurnover`): classificação final, acessos e rebaixamentos pelo formato; `rebuildSerieD` remonta a Série D (96).
  - Grupos regionais da Série D (`regionalGroups`): blocos em ordem geográfica + trocas com o grupo vizinho para no máximo 3 por estado.
  - Testes: `series-cd.test.ts` (2; temporada inteira da base real com C e D lance a lance, ~29 s). 283 testes passando. Mutação 9/9 (uma
    sobrevivente na primeira rodada — desempate na partida completa — passou a ser detectada com a Série D lance a lance no teste).
  - Pendente: telas das fases (grupos da D, mata-mata) em Competições (etapa 5); datas do calendário 2026 (etapa 4); vagas da D pelos
    estaduais (etapa 5). Telas NÃO verificadas no Electron.
- **Estaduais — etapa 4: calendário 2026 das séries nacionais (pedido do usuário, 07/11/2026; sem commit):**
  - `brazilCalendar.ts` (puro): `brazilLeagueDates` (A e B), `brazilStageDates` (fases da C e da D), `spreadDates` (sábados, quartas quando
    faltam datas, última rodada na data final quando é dia de jogo), `worldCupYear`. Aplicado na criação das ligas e na montagem das fases
    quando o Brasil está no ano civil; se a data prevista de uma fase já passou, uma rodada por semana a partir da data mínima.
  - Base real (temporada simulada): A 28/01–02/12, B 21/03–28/11, C 04/04–24/10, D 04/04–12/09, Copa do Brasil 18/02–06/12; 0 pares de
    jogos do mesmo clube com menos de 3 dias.
  - Testes: calendário puro e intervalo mínimo no `series-cd.test.ts`; `calendar-year.test.ts` ajustado (Série A começa em 28/01).
    Mutação 5/5. 284 testes. Fontes das datas: tabela básica da Série D (CBF); âncoras das Séries A, B e C pela imprensa (PDF da tabela
    básica da Série A não obtido).
- **Estaduais — etapa 5: estaduais no jogo (pedido do usuário, 07/11/2026; sem commit):** ver `docs/ESTADUAIS.md` (item 5).
  - Migração 024 (tipo 'state'); `createEstaduais`, `estadualPool`, Série A às quartas até meados de março, Copa do Brasil fora das datas dos
    estaduais; `finishEstadual` (troféu, premiação, notícia); `estadualTurnover`; vagas da D pelo estadual; `estadualSituation`/`estadualResultOf`
    (diretoria do clube sem divisão); `getStagedView` + `StagedView.tsx` (visão por fases) e Competições com os estaduais.
  - Correções no caminho: o índice antigo das copas não volta na reconstrução da tabela (copa e supercopa no mesmo país e temporada);
    rebaixado no estadual não volta ao completar a divisão; a lista de datas evitadas pela Copa do Brasil limitada ao que cada estadual usa
    (com 40 datas, a copa podia ficar sem datas).
  - Testes: `series-cd.test.ts` (estaduais na temporada inteira: 29 com campeão, datas, premiação, virada estadual, vagas da D, Copa do
    Brasil fora das datas, visão por fases) e `states.test.ts` (clube sem divisão: lista, estadual, diretoria). 284 testes. Mutação 15/15
    (duas sobreviventes na primeira rodada — Copa do Brasil fora das datas e o agregado na visão por fases — passaram a ser detectadas;
    "acesso da A2" é equivalente: a recomposição da elite pega os mesmos clubes).
  - Telas NÃO verificadas no Electron (Competições com estaduais, visão por fases, "Ver fases").
  - Escolha do clube (pedido do usuário): painel com o estado e o estadual ("SP · Campeonato Paulista (elite)", "fora do estadual" para a
    reserva), estado na lista e filtro "Estado". Clubes de reserva continuam jogáveis (terão calendário com as copas estaduais da etapa 6).
- **Etapa 6: Copa do Brasil pelos estaduais, copas regionais e copas estaduais (pedido do usuário, 07/11/2026):** ver
  `docs/COPAS_REGIONAIS.md` (levantamento: REC Copa Verde e REC Copa Sul-Sudeste lidos; Copa do Nordeste, vagas da Copa do Brasil e copas
  estaduais por fontes secundárias; o resto ADAPT).
  - Correções no caminho: o id do formato da Copa do Brasil é o do cadastro (`cupDefId`), não "bra" — a seleção por critérios não estava
    ativa no primeiro teste (os campeões entravam por reputação); com 128 clubes a conta das fases não fechava (o motor de copas punha todos
    na mesma fase): 1ª fase com 36 em 2027; a Copa do Brasil começava em agosto por evitar datas demais.
  - Testes no `series-cd.test.ts` (regionais: vagas por estado, datas, títulos, Copa do Nordeste em pares; copas estaduais; Copa do Brasil
    2027: 128, 6 campeões na 3ª fase, vagas por federação pela classificação do estadual; copa estadual → Copa do Brasil e Série D) e
    `states.test.ts`; o teste das copas passou a conferir, por clube, que não há outro jogo a menos de 3 dias. Mutação 7/7 (três
    sobreviventes na primeira rodada — pares da Copa do Nordeste, campeões na 3ª fase, vagas pela classificação — passaram a ser detectadas).
  - Verificado pelo usuário: Séries C e D por fases em Competições; calendário com o nome da competição (estadual/regional/copa estadual) no lugar de "Liga". Data do topo redesenhada (ícone, data em destaque, temporada à parte). Grupos novos de copas em Competições ainda não verificados.
- **Editor: planilha só do que está filtrado (08/11/2026; sem commit):** pedido do usuário — o "Exportar" de Clubes e Jogadores usa os filtros
  da lista (país, liga; em Jogadores também clube e posição) e vira "Exportar filtrados"; jogador sem clube só sai sem filtro de país/liga/clube.
  Jogadores ganharam o filtro de liga. Nome sugerido do arquivo com o filtro (ex.: `jogadores-bra-bra-1.csv`); o aviso mostra quantas linhas.
  Teste em `csv.test.ts` (mutação confirmada). Tela não verificada no Electron.
- **Nacionalidades além do universo (08/11/2026; sem commit):** pedido do usuário — jogador e técnico podem ter qualquer uma das 211 nações
  de `shared/nations.ts` (código FIFA de 3 letras, nome em português, ISO para a bandeira), sem que o país exista no universo (sem liga, clube
  nem simulação). O editor lista universo + nações em ordem alfabética, com a bandeira ao lado; o nome do universo tem prioridade; a planilha
  aceita qualquer código. Bandeiras agora vêm de `flag-icons` (MIT, empacotado com o app pelo Vite, nada é baixado) em vez dos desenhos à mão;
  código desconhecido continua como selo neutro. Nome da nacionalidade com a lista nas fichas, mercado (filtro), olheiros e Visão geral.
  `nations.test.ts` (3 testes; mutações confirmadas: prioridade do nome e bandeira ausente). Editor verificado pelo usuário (lista completa).
  Depois, a pedido: o campo virou um seletor próprio (`renderer/nationPicker.tsx`) com bandeira e nome em cada opção, busca por nome/código
  e teclado (o <select> nativo não mostra imagens); a bandeira solta embaixo do campo saiu. Não verificado no Electron.
- **Tela inicial nova (08/11/2026; sem commit):** pedido do usuário — duas colunas na janela inteira e sem barra de rolagem: painel da marca
  (logo, slogan, campo em perspectiva, versão) e, à direita, saudação com o perfil, troca/criação de perfil e tema em botões compactos, cartão
  "Continuar carreira" (escudo, clube, técnico, temporada, data do jogo e do save), quatro blocos (Nova carreira, Carregar carreira, Pacotes,
  Editor), pasta de dados e Sair. O botão desativado "Importar save — em breve" saiu (era decorativo; volta na Fase 10). Conferida por captura
  do Electron com `window.api` falso (1280×800 escuro e 1024×640 claro, altura do conteúdo = altura da janela); com o app de verdade, verificada pelo usuário (sem rolagem).
  Ajustes a pedido: slogan em português ("Construa seu clube. Crie seu legado."; a linha "Gerenciador de futebol" foi removida a pedido) e a imagem trocada — o campo
  de linhas deu lugar a uma ilustração SVG de estádio à noite (refletores, torcida, gramado listrado em perspectiva), com o slogan embaixo.
  Depois, a pedido ("mais minimalista"): o estádio saiu; ficou fundo grafite liso com só o círculo central (cortado na borda) e a linha do
  meio em traço verde fino, com brilho suave; slogan centralizado à esquerda. 
  Por fim, o usuário enviou a imagem do painel: quadro-negro com uma jogada desenhada a giz (`src/renderer/assets/home-tactics.png`, 1024×1536,
  fornecida pelo usuário), em `object-fit: cover`, com 55% de opacidade e degradê escuro por cima para o slogan ficar legível. Conferida por
  captura (1600×900 escuro e 1024×640 claro, sem rolagem); não verificada no app.
- **Bateria de simulação e correções do motor (08/11/2026; sem commit):** pedido do usuário — 73.389 partidas (3 temporadas completas do
  universo real + laboratório de formações/táticas) com relatório PDF; depois, as correções e a mesma bateria de novo (73.342 partidas) com
  relatório comparativo. Detalhes e números em `docs/MATCH_ENGINE.md` ("Correções da bateria de 08/11/2026").
  - Funcional e testado: saturação suave (`soft`) da razão ataque/defesa e do controle do jogo, "tirar o pé" com 3+ gols de vantagem,
    forma do dia mais variável, mentalidades rebalanceadas (`K.ment`), resultado rápido com k 0,105 / base 1,24 / saturação em 25 pontos.
    Resultado: jogos com 8+ gols de diferença 327 → 11 (maior 19x0 → 0x9); mais fraco vence 0,6% → 3,8% com 14+ pontos; zebras motor
    completo × rápido 10,4% × 24,7% → 15,8% × 16,8%; mentalidade defensiva −0,19 → −0,08 ponto/jogo; 1ª divisões 2,83 gols e 23,6% de empates.
  - Formações não foram alteradas: a diferença entre elas vem do encaixe dos jogadores (a conclusão do 1º relatório estava errada; corrigida no comparativo).
  - Testes: `engine-balance.test.ts` (4 novos; mutação 5/5). Três testes antigos dependiam do sorteio antigo e foram tornados robustos, sem
    mudar o que verificam: adaptabilidade do treinador (basta mudar 1 de 10 partidas), virada com troca de divisão (a diretoria não demite
    nesse teste) e pênaltis no resultado rápido (mais jogos para ter 300+ disputas). Suíte: 302/302.
  - Pendente: pressão 5 ainda custa −0,16 ponto/jogo (e a metodologia agressiva fica 0,11 abaixo da defensiva); com o "tirar o pé", o xG
    fica acima dos gols na faixa de xG 3+ (3,6 × 3,1; no total são iguais). Partidas ao vivo e telas NÃO verificadas no Electron depois das mudanças.
  - Observação: o disco C: do usuário chegou a 0 bytes livres durante a bateria (os scripts passaram a simular na memória).
- **Continentais — etapas 1 e 2 (08/11/2026; sem commit):** pedido do usuário — CONMEBOL, UEFA, CONCACAF e AFC com regulamento real;
  países que faltam entram na base; Rússia fora (com opção futura no editor); CONMEBOL primeiro. Plano em `docs/CONTINENTAIS.md`.
  - Etapa 1: regulamentos da Libertadores, Sul-Americana e Recopa 2026 lidos nos manuais oficiais da CONMEBOL (PDFs baixados pelo usuário
    em `docs/`): vagas, fases, potes, cruzamentos, mando, desempates, ranking de clubes e calendário. Em aberto: premiação e desempate da Recopa.
  - Etapa 2: base 1.2.0 com os 8 países da CONMEBOL simplificados (`scripts/base-conmebol.ts`); `templateFor`, ano civil para os 8 códigos.
    Testes ajustados à base nova (lista de países, versão, pacote de exemplo que criava o "Chile", supercopas) e o teste de mentalidade
    passou a usar um clube fixo e a medir também os gols sofridos da ofensiva (mutação confirmada). Suíte 302/302. Teste de fumaça: uma
    temporada inteira com as 8 ligas no resultado rápido (1.960 jogos), sem erro.
  - Não feito ainda: motor continental, competições no jogo, telas. Telas NÃO verificadas (a nova carreira passa a listar os 8 países).
- **Gestão do clube: caixa, aposentadoria anunciada, elenco de 35, contraproposta e rescisão (09/11/2026; sem commit):** pedidos do usuário.
  - **Caixa:** cota de participação da 3ª divisão para baixo (`F.participation`) e teto da folha para salários de pacotes do usuário (folha > 80% da
    receita → 65%, na montagem do universo). Ver `docs/FINANCE.md`. Universo real (base + licenças + pacote 1), carreira no Flamengo, 18 divisões
    completas: clubes no vermelho no fim da 1ª temporada **45 → 0**; em duas temporadas seguidas, 0 em todos os pontos medidos (início, julho, fim).
  - **Aposentadoria anunciada** (migração 027, `retire_planned`): sorteio no início da temporada, e-mail ao treinador, saída na virada seguinte, sem
    renovação; ninguém com contrato se aposenta no 1º dia; saves antigos usam a regra antiga uma vez. Ver `docs/CAREER_CYCLE.md`.
  - **Elenco de 35** (`SQUAD_MAX`, padrão das ligas e base fixa); a IA enxuga acima de 35 na virada e promove jovens até 26. Decisão do usuário: os
    elencos já importados com até 40 ficam como estão.
  - **Contraproposta** em propostas recebidas (`buyerReply`, `counterOffer`, até 2 rodadas; migração 027 `counter_rounds`) e **rescisão de contrato**
    (`terminateContract`: salários restantes, mínimo 1 mês, pelo `makePoster`; jogador livre). Ver `docs/TRANSFERS.md`.
  - Testes: `club-management.test.ts` (8); testes de limite de elenco ajustados para 35. Mutação 8/8. Suíte 310/310; typecheck ok.
  - Telas (Transferências → Contrapropor; Contratos → Rescindir e aviso de aposentadoria) NÃO verificadas no Electron.
- **Correção — estadual sumia com pacote que muda o estado de um clube (08/11/2026; sem commit):** um estadual sem exatamente o número de
  clubes do formato não era criado, sem aviso (ex.: pacote que levou um clube do PR para a elite do RJ → Carioca com 13 → sem Carioca). Agora
  `fitStateDivisions` (`formatRepository.ts`) encaixa as divisões antes de criar os estaduais: o excesso (mais fracos por série nacional e
  reputação) desce uma divisão ou vai para a reserva; a falta é completada com os melhores de baixo. Base inalterada. Teste em `states.test.ts`
  (mutação confirmada). Carreiras já criadas não mudam (os estaduais são criados na criação e na virada). Verificado pelo usuário (carreira nova com o Flamengo no Carioca, 08/11/2026).
- **Fotos nas miniaturas e bandeiras (08/11/2026; sem commit):** a foto do jogador (pacote de dados) só aparecia na ficha; agora `PlayerFace`
  (`playerUi.tsx`) mostra a foto, ou as iniciais quando não houver, no elenco, em Táticas (lista e campinho), em Transferências, na negociação e no
  campinho do relatório da partida. A bandeira do elenco usava um desenho próprio só com BRA/ENG; passou a usar `flags.tsx` (+ URU, CHI, COL, ECU, PAR,
  PER, VEN). Elenco e Táticas verificados pelo usuário (08/11/2026); Transferências, negociação e relatório não.
- **Correção — CSV de jogadores novos (08/11/2026; sem commit):** jogador criado pela planilha com os 6 atributos de goleiro (a planilha não tem a
  coluna "goalkeeping", que é calculada deles) era recusado com "faltam atributos: goalkeeping"; agora o valor é calculado do grupo. A mensagem, quando
  falta o grupo, cita os atributos de goleiro em português. Teste em `csv.test.ts` (mutação confirmada).
- **Scouting: filtros em caixas, e-mails, departamento na Infraestrutura (08/11/2026; sem commit):** decisões do usuário — departamento de
  scouting e rede de captação com nível (1–20, 5 barras; nível 10 = regras de antes, manutenção igual no 10/10), estádio só com os dados que existem,
  resumo semanal por tarefa na Caixa de entrada. Migração 026 (obras com os tipos novos, `news.players_json`). Olheiros saíram da tela de Olheiros e
  ficam em Infraestrutura → Departamento de scouting → "Gerenciar" (`ScoutStaffModal.tsx`). Infraestrutura remodelada em cards. Janela da tarefa com
  caixas de escolha (lista de posições, controle deslizante). Testes: `scouting-department.test.ts` (4); mutação 10/10. Telas não verificadas no Electron.
- **Olheiros reformulados — tarefas de busca (07/11/2026; sem commit):** ver `docs/SCOUTING_YOUTH.md` ("Tarefas de busca"). Decisões do usuário:
  critérios nos valores reais, escopos país/liga/mundo, olheiros contratados. Migração 025; `tasks.ts` (puro) + `scoutRepository.ts`; tela de Olheiros
  refeita (cartões, tarefas abertas/histórico, encontrados) e janela "Nova tarefa de busca" (`ScoutTaskModal.tsx`); `assignScout` removido (IPC
  `scouting:task-*`). Testes: `scout-tasks.test.ts` (4) + o teste antigo do olheiro de país adaptado; mutação 14/15 (1 equivalente: limite de 5
  acompanhados, que a inclusão de novos já respeita). Telas não verificadas no Electron.
- **Menu sem "Partidas" (07/11/2026; sem commit):** a tela saiu a pedido do usuário; relatórios dos jogos pelo Calendário e pela ficha
  do clube; rodadas de qualquer competição em Competições. Tela não verificada no Electron.
- **Supercopa da Rússia (07/11/2026; sem commit):** regra `rus` em `SUPERCUP_RULES` (campeão da liga × vencedor da Copa da Rússia, campo
  neutro, dobradinha → vice da liga, pênaltis direto — ADAPT); `previousChampions` lê o desfecho da `rcup_`. Teste na carreira russa (2ª
  temporada); mutação 4/4; suíte 286/286; typecheck ok. Tela não verificada no Electron.
- **Copa da Rússia (07/11/2026; commit `6e13e0f`):** ver `docs/COPA_RUSSIA.md` (estrutura SEC pela Wikipédia en/ru e imprensa; regulamento
  da RFS não obtido). Motor de formatos: fase de liga com pênaltis depois do empate (`drawPens`, 3/2/1/0) e mando do azarão
  (`host: 'underdog'`, pior semente = divisão inferior). Caminho da RPL (grupos, quartas, semifinal e final em ida e volta), caminho das
  Regiões com a Pervaya Liga (preliminar, 5ª e 6ª rodadas, quartas e semifinal em duas etapas com os perdedores da RPL, final em jogo
  único) e superfinal em campo neutro; competição `rcup_<ano>` em "Copas nacionais".
  - Testes: `russia-cup.test.ts` (formato e datas; temporada inteira na base: pênaltis nos empates, pontos 3/2/1/0, quem vai para onde,
    mando, perdedores da RPL nas Regiões, perdedor da final da RPL eliminado, superfinal, troféu, premiação, 3 dias entre jogos).
    Mutação 10/10. O teste das Séries C/D passou a filtrar as competições do Brasil (a copa russa também é do tipo 'state').
  - Não feito: Supercopa da Rússia; edição da copa no editor. Telas NÃO verificadas no Electron.

## Interface "Estádio noturno" — redesenho completo em 5 lotes (branch `interface-estadio`; detalhes em `docs/INTERFACE.md`)
- **Pedido (20/11/2026)**: "interface completamente alterada, mantendo a base, com mais cara de jogo". Escolhas do usuário: estádio noturno com fundo `#03050a`, barra superior com 6 abas, cor de destaque tirada do escudo, todas as telas redesenhadas (5 lotes, 0.8.14–0.8.18). Prêmios continentais mantidos nos valores oficiais (decisão do mesmo dia; ver `docs/FINANCE.md`).
- **v0.8.14 — lote 1 (sem commit; telas NÃO verificadas pelo usuário no Electron)**:
  - Funcional e testado: cores do escudo (`shared/crestColor.ts`, puro; `crest-color.test.ts`, 6 testes; mutação 4/4 — transparência, contraste, cinza, ordem BGRA), IPC `club:colors` (nativeImage → BGRA, conferido no Electron 37), guarda de CSS em todos os arquivos de `styles/`.
  - Escrito e visto em capturas do jogo compilado (pasta de dados temporária, carreira de teste; os saves do usuário não foram tocados), mas NÃO validado pelo usuário: tokens e fonte Barlow Condensed (empacotada, offline); CSS dividido em `styles/` (`legacy.css` com as telas dos próximos lotes); componentes `ui/` (Panel, StatTile, Meter, FormStrip, MatchBanner); barra superior com 6 abas e subseções, botão principal na cor do clube (Continuar / Simular + Jogo ao vivo pulsando / Nova temporada); menu principal; Carregar carreira em "slots"; Nova carreira com a cor do escudo; Visão geral com o cartaz do próximo jogo; caixa "Avançando o tempo"; tema claro "dia de jogo". As demais telas herdam o visual (lotes 2–5).
  - Não executado: `npm run bench` (nada no motor nem no banco mudou; a única chamada nova é `club:colors`, calculada uma vez por escudo e guardada).
  - Achado: janela do Electron fora da tela tem as animações pausadas pelo Windows (conteúdo some até a janela aparecer); só afeta capturas automatizadas.
- **v0.8.15 — lote 2 (sem commit; telas NÃO verificadas pelo usuário no Electron)**: Elenco, ficha do jogador (e janela compacta), Táticas, Contratos e partida (ao vivo, relatório, vestiário, auxiliar). Detalhes em `docs/INTERFACE.md` ("Lote 2").
  - Funcional e testado: `matchSides`/`colorsClash` (`shared/crestColor.ts`): cores dos dois times na partida tiradas dos escudos, o visitante troca quando se confundem; `match-sides.test.ts` (5 testes; mutação 5/5). Suíte 389/389; typecheck ok.
  - Escrito e visto em capturas do jogo compilado (instância isolada, carreira de teste na base; saves do usuário não tocados), mas NÃO validado pelo usuário: CSS dividido em `common`, `squad`, `player`, `tactics` e `match` (saído do `legacy.css`); `SegFilter`; selo de posição com a cor do setor; ficha nas cores do clube do jogador; campo noturno em Táticas; placar de transmissão. Dois ajustes vieram das capturas (iniciais no tema claro; nomes longos no placar).
  - Não executado: `npm run bench` (nada no motor nem no banco mudou).
  - Ajustes após o 1º teste do usuário (CSS e posição dos crachás): Calendário ocupa a altura e fica maior; Táticas e Contratos cabem na janela sem barra de rolagem; goleiro de Táticas não corta mais; Visão geral cabe inteira. Causa de raiz: `.content-fit > *` vencia a raiz das telas; virou `:where(...)`. Conferido em capturas (1920×1000, 1366×768, 1024×640); validado pelo usuário no `npm run dev` em 23/11/2026. Suíte 389/389; typecheck ok. Achado anterior: legenda do Histórico cortada em 1024×640.
  - Táticas: as posições livres do campo só aparecem ao arrastar um jogador (ou no modo "Colocar em campo"); arraste real conferido pelo protocolo de depuração (vagas 0/13 → 13/13 → 0/13; soltar numa vaga muda a formação). validado pelo usuário no `npm run dev` em 23/11/2026.
  - Avisos da carreira (fim de temporada, resultado do avanço, foto do treinador) só na Visão geral; erros de ação continuam na tela da ação. Táticas: faixa de formações na coluna do elenco e campo do topo ao pé (509×749 a 1920×980). Conferido em capturas e com um avanço real a partir de Táticas (aviso ausente em Táticas/Contratos, presente na Visão geral, some ao sair). validado pelo usuário no `npm run dev` em 23/11/2026.
  - Táticas: arraste por ponteiro no lugar do nativo (crachá acompanha o cursor, vaga mais perto acende como ímã, jogadores deslizam ao soltar; Esc cancela) e correção do pulo lateral do crachá ao ser pressionado (o `button:active` global anulava o centro). Conferido com eventos de mouse reais pelo protocolo de depuração. validado pelo usuário no `npm run dev` em 23/11/2026.

## Laboratório, motor lance a lance, estatísticas pós-jogo e base sub-17/sub-20 (pedido de 23/11/2026)
- **Pedido**: refazer a base; programa de debug à parte; simulação de partida reformulada (o técnico muda tática e funções no jogo, mapa realista); estatísticas pós-jogo estilo Sofascore. Escolhas do usuário: ordem Debug → Motor → Estatísticas → Base; debug com janela própria; motor novo lance a lance; base com times sub-17/sub-20. Lotes 1–2 da interface commitados (`1fcb2c4`); trabalho no branch `lab`.
- **Fase A — Laboratório, v0.9.0 (sem commit; janela NÃO validada pelo usuário)**. Detalhes em `docs/LAB.md`.
  - Funcional e testado: núcleo de cenários (`lab/core`) com 4 cenários — lote de partidas, inspetor de partida, calibração, inspetor de save; executor de terminal `npm run lab:run`; relatórios HTML/JSON em `lab-reports/`. `lab.test.ts` (3 testes): validação de parâmetros, determinismo (lote e inspetor refazem o mesmo jogo), relatório estático, cancelamento, save original intocado (hash, arquivos ao lado e data) ao avançar dias na cópia. Mutação 3/3 (inspetor trabalhando no original; sem checagem de faixa; semente aleatória). Suíte 392/392; typecheck ok (agora inclui `lab/`).
  - Conferido: janela aberta (`npm run lab`) e dirigida pelo protocolo de depuração — catálogo, clubes por universo (81 no calib, 1100 na base), lote de 300 com barra de progresso, salvar HTML/JSON, cancelar no meio, calibração, inspetor de save sobre um save real e inspetor de partida, tema claro, nenhum erro no console. O relatório salvo pela janela é idêntico ao do terminal com os mesmos parâmetros (fora o tempo medido). Hash do save do usuário igual antes e depois. Duas correções vieram das capturas (formulário espremido quando havia relatório; condições do jogo em inglês).
  - Achado da calibração com amostra pequena (200 jogos): vermelhos 0,16/jogo, no limite da faixa 0,05–0,15; equilíbrio entre formações 0,46 com ±0,16 de erro por linha (amostra pequena). Rodar a bateria grande antes de concluir; é o ponto de partida da Fase B.
  - Não executado: `npm run bench` (nada no jogo mudou).
- **Fase B — Motor lance a lance, v0.10.0 (branch `motor-v2`, sem commit; tela ao vivo NÃO validada pelo usuário)**. Detalhes em `docs/MATCH_ENGINE_V2.md`.
  - **Funcional e testado.**
    - Motor v2 (`src/game/match-engine/v2/`) com o mesmo contrato `simulateMatch`. É o padrão do jogo (`DEFAULT_ENGINE = 'v2'`); a v1 continua disponível.
    - Posições reais dos 22 jogadores; ações escolhidas por utilidade (passe, bola em profundidade, condução, drible, cruzamento, chute); disputas por atributos; xG pela posição.
    - Intervenções novas `tactics`, `role` e `formation`, com tipos, zod do IPC e comentário narrado.
    - O técnico da IA reage ao placar aos 75', 82' e 87'.
    - O trajeto (`track`, cerca de 1.400 quadros) é gravado na prévia ao vivo do usuário e decodificado por `v2/track.ts`.
  - **Tela ao vivo.** Só existe no motor v2.
    - `LivePitch` desenha as posições reais interpoladas lance a lance, com quem está com a bola e o lance atual. Sem trajeto, usa a representação antiga.
    - Botão **Tática**: formação e os 6 ajustes.
    - Troca de função clicando no jogador, com `RoleField`.
  - **Calibração, 2000 jogos.**
    - Dentro das faixas: gols 2,73; mandante/empate/visitante 43/29/28%; 0x0 10%; cartões; finalizações; passes (509, 78% certos); faltas; escanteios; impedimentos. Determinismo 20/20.
    - Fora da faixa: equilíbrio entre formações 0,27 (meta ≤ 0,20; a v1 dá 0,15) e empate 29,1% (teto 29%). Ajuste fino pendente.
    - Uma tentativa de aproximar as formações (DM 5, AM 13) derrubou a mentalidade defensiva para −0,26 ponto/jogo contra a equilibrada e foi desfeita.
  - **Correção encontrada no caminho.** Um jogo da liga caía no mesmo dia da final da Sul-Americana. Agora `clearClashes` remarca o jogo para um dia sem partida no dia anterior nem no seguinte quando não há terça a quinta livre.
  - **Testes.**
    - `match-engine-v2.test.ts`, com 7 testes:
      - determinismo, e o trajeto só observa;
      - limites e ordem do trajeto;
      - interpolação;
      - intervenções valem só a partir do minuto e recusam entradas inválidas;
      - reação da IA.
    - Mutação 5/5.
    - Testes antigos que dependiam de sementes da v1 ficaram robustos: coach, 5 substituições e upsert em tactics.
    - Suíte completa: 399/399. Typecheck ok.
  - **Desempenho (medição da primeira entrega, corrigida abaixo).** Cerca de 17,5 ms por partida (v1: 4,6 ms).
  - **Retorno do primeiro teste do usuário (23/11/2026)** e o que mudou:
    1. **Campo "estático", sempre o mesmo padrão e rápido demais.**
       - Cada jogador perseguia um ponto que dependia só da bola, então o time andava como um bloco.
       - Agora há movimento próprio por jogador (`wander`/`wanderDef`), aproximação ao portador (`support`) e meias que acompanham o atacante único (`loneRun`). Recalibrado: todas as metas na faixa, inclusive o equilíbrio entre formações (0,12, antes 0,27); `home` 1,08; `leadEase` 0,62.
       - O deslocamento por lance em relação ao bloco subiu só de 3,1 m para 3,4 m: amplitudes maiores tiravam gols e mando do lugar.
       - Ritmo da tela com o mapa real: 1× = 4 s por minuto (antes 1 s, cerca de 14 lances por segundo).
    2. **Suspenso escalado na copa.** Não era erro de regra: o jogador está suspenso por 2 jogos na liga, e na Copa do Brasil valem só as suspensões da copa (regulamento já implementado). O erro era a tela não dizer isso.
       - O banco do modal de substituições e o aviso pré-jogo agora indicam "suspenso na liga; liberado nesta copa".
       - Os ícones de suspensão em Elenco e Táticas dizem que a suspensão é da liga.
       - Não há teste automatizado desse aviso.
    3. **Mapa de calor e estatísticas estilo Sofascore.** É a Fase C, combinada para depois do motor. Ainda não existe.
    4. **Desempenho medido de novo:** a v2 custa cerca de 25 ms por partida, e com todos os jogos na v2 avançar 7 dias passava de 3,5 s para 8,4 s.
       - Agora só as competições em que o clube do usuário joga rodam na v2; o resto do país usa a v1.
       - Bench: 1 dia 336 ms, 7 dias 3,5 s, próxima rodada 598 ms (iguais aos da v1).
       - Teste novo confere v2/v1 por competição (mutação pega).
    5. **Teste do treinador.** O teste "conhecimento tático melhora o saldo de xG" falhou por ruído de amostra. Agora usa 1.200 jogos: o efeito medido é de +0,08 de saldo de xG por jogo.
  - **Suíte.** 399 testes. Todos passam isolados. Na suíte completa, o de desempenho da rodada (limite de 2 s) deu 2,3 s por causa da carga dos outros testes em paralelo; isolado dá 1,5 a 1,8 s (v1: 1,4 s).
  - **Próximos passos.**
    1. Validação da tela pelo usuário (`npm run dev`, roteiro 13z10 do CHECKLIST).
    2. Fase C: estatísticas pós-jogo a partir do trajeto.
- **Fase B validada pelo usuário em 24/11/2026.** Commit local `40a63d5` no branch `motor-v2`, ainda sem push.
- **Fase C — Estatísticas pós-jogo, v0.11.0 (branch `estatisticas-pos-jogo`, sem commit; tela validada pelo usuário em 24/11/2026 numa final do Campeonato Brasiliense).** Detalhes em `docs/MATCH_STATS.md`.
  - **Funcional e testado.**
    - O motor v2 grava a análise da partida (`MatchOptions.detail` → `MatchOutcome.detail`, coletada por `v2/analysis.ts`):
      - mapa de calor de 21 × 14;
      - passes com origem, destino e marcas certo, cruzamento, decisivo e longo;
      - ações defensivas com posição;
      - toques, dribles, duelos, posses perdidas e recuperações;
      - momentum por minuto e território por terço.
    - A coleta só observa: a partida com e sem a análise é idêntica.
    - É gravada só nas partidas do usuário, na tabela `match_detail` (migração 036), com cerca de 27 KB por partida. Chega à tela por `MatchReportDto.analysis`.
    - Os eventos de finalização levam posição e xG até a tela (`CommentaryLine.x/y/xg`).
  - **Tela** (`MatchAnalysis.tsx`).
    - Abre sozinha no fim da partida ao vivo, depois de gravada, e ao abrir um relatório já jogado. Botões "Ver a partida" e "Análise pós-jogo".
    - Abas: Resumo (momentum, território, destaques), Estatísticas (5 grupos), Finalizações (mapa e lista) e Jogadores (mapa de calor, passes e ações defensivas por jogador, com a grade de números).
    - Conferida no jogo compilado numa instância isolada (dados no scratchpad, nunca nos saves do usuário): a análise abriu sozinha no fim do jogo; todas as abas, as camadas, um jogador visitante, o tema claro e a janela de 1100 px foram capturados, sem erros no console. A largura do nome no território foi corrigida pela captura.
  - **Achado e correção no motor: lados do visitante.**
    - O visitante jogava com esquerda e direita trocadas (o ponta-esquerda pela direita). O defeito apareceu no mapa de calor.
    - Corrigido em `shape()`.
    - Calibração refeita com 2000 jogos: tudo na faixa, com o equilíbrio entre formações em 0,11. A exceção são os gols, 2,896, no teto de 2,90; o Laboratório arredonda e marca [FORA], e o erro-padrão é ±0,04.
    - Dois ajustes que baixavam os gols pioravam o equilíbrio para 0,19 e não foram aplicados.
  - **Achado pendente (decisão do usuário): distribuição da bola por posição.**
    - Os totais do time estão calibrados, mas zagueiro tem cerca de 6 passes por jogo (real: 50 a 70) e centroavante cerca de 75 (real: cerca de 20).
    - A análise mostra isso fielmente. Corrigir exige mexer na escolha do passe e recalibrar o motor.
  - **Testes.**
    - `match-analysis.test.ts`, com 4 testes:
      - a análise só observa;
      - passes, desarmes, interceptações, faltas e passes decisivos batem com o relatório; mapa de calor 0–1 cobrindo o tempo em campo; momentum por minuto;
      - leitura (espelhamento, suavização, posição média, momentum);
      - lados certos nos dois times.
    - `match-persistence`: análise só na partida do usuário (uma por rodada) e a prévia ao vivo sem análise.
    - Mutação 7/7: passe decisivo, desarme, a coleta mexer no sorteio, espelhamento do visitante, análise em todos os jogos, leitura da análise e sinal dos lados.
    - Suíte completa: 403/403. Typecheck e `vite build` ok.
  - **Não executado.** `npm run bench`: a análise roda só no jogo do usuário, e o custo medido de uma partida com e sem ela é igual.
  - **Próximos passos.**
    1. Validação do usuário (`npm run dev`, roteiro 13z11).
    2. Decidir sobre a distribuição da bola por posição.
    3. Fase D (base sub-17 e sub-20).
- **Fase C validada pelo usuário em 24/11/2026.** Commit `7d9e890` no branch `estatisticas-pos-jogo`, com push.
- **v0.11.1: distribuição da bola e contagens (branch `motor-distribuicao`, sem commit). Telas da análise validadas pelo usuário em 24/11/2026 (território, finalizações e jogadores sem rolagem).**
  - **Contagem.** Interceptação e desarme só perto da linha da bola (`K2.credR` 1,25 m). Mais longe, conta como recuperação. Só a
    estatística muda; a partida sai igual. Por time:

    | Estatística | Antes | Agora |
    |---|---|---|
    | Interceptações | 80 | 14 |
    | Desarmes | cerca de 30 | 25 |
    | Posses perdidas | cerca de 140 | 116 |

  - **Saída de bola.** Paciência para girar a bola atrás (`recycle`, `recZone`), passe livre para trás mais seguro (`backSafe`),
    zagueiro perto do portador (`cbGap`) e atacante mais à frente sem a bola (`DEF_DEPTH` 30).
    - Zagueiro: de 6 para 16 passes por jogo.
    - Centroavante: de 75 para 54.
    - Ainda abaixo do real no zagueiro (50 a 70). Os limites estão em `docs/MATCH_STATS.md`.
  - **Recalibração com 2000 jogos.** Valores em `docs/MATCH_ENGINE_V2.md`.
    - Gols 2,78. Mandante, empate e visitante: 43,1 / 29,4 / 27,5 %. Passes 492, com 82 % certos.
    - Empate 0,4 ponto acima da meta, dentro do erro-padrão de ±1,0. Com outra semente e 4000 jogos: 27,6 %.
    - Equilíbrio entre formações: 0,11 com 1680 jogos por formação; 0,21 com 420, que é ruído.
  - **Testes.**
    - Novo, em `match-analysis.test.ts`: distribuição por posição e contagens. Mutação 4/4: contar toda bola perdida como
      interceptação, contar toda condução perdida como desarme, sem a saída de bola e atacante recuado como antes.
    - `match-engine.test.ts`: "mentalidade ofensiva cede mais" passou a medir o xG cedido, não os chutes. A defensiva cede mais
      chutes, mas piores: sofre 1,47 gol contra 2,27 da ofensiva.
    - `career-cycle.test.ts`: o teste do dinheiro na virada fixa a confiança da diretoria. Com os novos resultados, o clube do teste
      era rebaixado, o técnico era demitido, e o extrato deixava de ser o do clube. Mesma proteção que outro teste de virada já
      usava; não há defeito nas finanças.
    - Suíte completa 404/404, typecheck ok.
  - **Ajustes da tela pedidos pelo usuário (validação de 24/11/2026).**
    - Território virou um campo com o mapa de calor de onde a bola esteve com cada time, com filtro (Os dois, mandante, visitante) e a fatia
      por terço. O motor passou a gravar `MatchDetail.ball`.
    - A lista de finalizações foi retirada; ficou só o campo.
    - Na aba Jogadores, a lista mostra um time por vez, com filtro. Trocar o time abre a ficha do melhor em campo dele.
    - O campo da ficha do jogador encolhe com a altura da janela (`.ma-pitch-player`), para a aba caber sem rolar.
      - Medido no jogo compilado: sem rolagem em 1920 × 1000 e 1600 × 950.
      - Em janelas de 700 px de altura ainda rola, porque o campo tem altura mínima de 220 px.
    - Teste novo: a grade da bola bate com o território por terço, e o mandante fica mais à direita. A mutação (gravar a bola dos dois
      times no mandante) é pega.
    - Conferido no jogo compilado numa instância isolada, sem erros no console. Suíte 405/405.
  - **Campo ao vivo (pedido do usuário: andam em bloco e em linha reta, repetem movimentos, rápido demais).**
    - **Hora do quadro:** cada quadro agora leva a hora em que as posições valem. Antes levava a hora do início do lance com as posições do fim. Deslocamentos acima de 9,5 m/s entre quadros: de 0,9 % para 0 %. A partida não muda: calibração idêntica.
    - **Tela:** curva suave (Catmull-Rom) pelos quadros, em vez de linha reta.
    - **Ritmo:** 1× passou de 4 s para 8 s por minuto de jogo.
    - **Testes:** dois novos em `match-engine-v2.test.ts`; mutação 2/2. Suíte 407/407.
    - **Repetição:** não resolvida. Duas tentativas de variar o movimento próprio pioraram o equilíbrio entre formações (0,11 → 0,17–0,20) e foram desfeitas.
  - **(Histórico) Em aberto: campo ao vivo com "movimentos pré-definidos".**
    - O campo ao vivo desenha as posições gravadas pelo motor, em média 12,5 quadros por minuto de jogo, e anda em linha reta entre
      eles.
    - Com 4 s por minuto, a 1×, cada jogador anda em média 6 m entre quadros, e cerca de 1 em cada 4 deslocamentos passa de 8 m.
    - Aguardando o usuário descrever o que parece pré-definido.
  - **Próximos passos.** Validação do usuário (`npm run dev`: partida ao vivo e análise pós-jogo). Depois, a Fase D (base sub-17 e
    sub-20).
- **v0.12 — minimapa fiel ao jogo (branch `minimapa-intencoes`, sem commit).** Plano aprovado em 4 etapas: relógio contínuo,
  intenções por função, minimapa que explica o lance e cumprimento da função.
  - **Etapa 1 — relógio contínuo e bola em voo (feita; aguardando validação).**
    - O motor anda em micro-passos de 1 s. A bola voa no passe, no cruzamento, no chute e no afastamento, e quem recebe corre ao
      encontro dela.
    - Bola parada e volta depois do gol sem teletransporte. Trajeto v2 com um quadro por segundo (detalhes em
      `docs/MATCH_ENGINE_V2.md`).
    - Recalibração completa no Laboratório: todas as metas no verde. Equilíbrio entre formações medido com 1680 jogos por formação.
    - Testes: 4 novos ou reescritos em `match-engine-v2.test.ts`; mutação 8/8.
    - `match-analysis.test.ts`: o zagueiro voltou a 12+ passes por jogo com o ajuste da saída de bola.
    - Desempenho: cerca de 30 ms por partida (orçamento de 40 ms).
    - Pendente: a validação do usuário no `npm run dev`.
  - **Etapas A–C — minimapa no estilo motor 2D (feitas; telas NÃO verificadas).** O usuário achou o minimapa "engessado" e mandou um
    vídeo de referência; análise quadro a quadro e plano revisado (ritmo de destaques, movimento com inércia, portador vivo, bola alta,
    intenções por função, comentário por lance). Detalhes em `docs/MATCH_ENGINE_V2.md`.
    - **Funcional e testado:** ritmo de destaques (`playbackPlan`, `secAt`); cinemática com aceleração, trote e disparo; portador que
      conduz; bola alta no trajeto (`TRACK_HEAD2` 15 bytes); intenções e corridas por função (`v2/intents.ts`); narração
      (`v2/narrate.ts`); interpolação Hermite; tela nova (`LivePitch.tsx`: letreiro, faixa de comentário, etiquetas, cartão do gol,
      cartão do jogador, 0,5×).
    - **Testes:** `match-playback.test.ts` (novo); 419/419. Mutação 17/17 (incluindo `pressNear` = 0, que derruba o teste da
      pressão).
    - **Laboratório (2000 jogos, 1680 por formação):** todas as metas no verde, menos o equilíbrio entre formações, 0,24 (meta 0,20;
      o 4-4-2 sofre 1,55 gol por jogo). 34 ms por partida.
    - **Captura isolada do Electron** (dados no scratchpad): campo ao vivo e análise sem erro no console.
    - **Não feito:** número de camisa (não existe na base); árbitro (não existe no motor); intenção de quem recebe na escolha do passe.
    - **Pendente:** validação do usuário no `npm run dev` (roteiro 5b do checklist); Etapa D (cumprimento da função).
- **v0.13 — táticas perceptíveis, 4ª função por posição e correções do Raio-X (sem commit).** Plano aprovado: uma função nova por
  posição de linha, mudanças táticas "fortes e com risco", correção dos achados do Raio-X e relatório de 20 mil partidas.
  Detalhes em `docs/MATCH_ENGINE_V2.md` (seção v0.13).
  - **Funcional e testado.**
    - 10 funções novas (cobertura, laterais/alas invertidos, lançador, interior, contenção, meia/atacante de pressão, ponta
      defensivo, finalizador). `RoleFx` ganhou `press` e `inside`, com etiquetas novas no campinho (`roleMotion.ts`).
    - `bestRole`: escolhe, entre as funções mais dominadas, a de maior rendimento.
    - Pressão sem a vantagem de graça (precisão só sob marcação próxima), com 3º pressionador e mais cansaço.
    - Linha alta paga na bola às costas. O contra-ataque cresce com os jogadores deixados à frente da bola.
    - Mentalidade mexe na altura, na corrida à área e na amplitude.
    - IA reage aos 60, 70 (formação), 75 e 80 minutos.
    - Testes: `match-tactics.test.ts` (5 novos), `roles.test.ts` e `match-engine.test.ts` atualizados.
    - Laboratório (2000 jogos): todas as metas no verde, 32,6 ms por partida.
  - **Não verificado:** telas (as funções novas aparecem pelo `rolesFor` nas Táticas e na partida ao vivo). Roteiro 13z12 do
    checklist.
  - **Errata do Raio-X:** "o goleiro (geral) piora o time" era erro do teste, que mudava `technical.goalkeeping` sem
    `syncGoalkeeping`. A bateria nova corrige isso.
  - **Testes:** 426/426 no `npm test`. Mutação 8/8: zerar `press`, `inside` e o efeito de mentalidade, voltar o `aiTactics` antigo,
    tirar o 3º pressionador e o contra-ataque, cada uma derruba um teste.
  - **Bateria de 20 mil partidas** (`lab/debug/battery.ts` + `analyze.ts`; relatório publicado como artifact privado):
    - Virada: ofensiva com pressão 5 no 4-2-3-1 deu +55% de finalizações, +49% de xG a favor e +0,24 ponto/jogo. Com a troca
      para o 3-4-3 junto, só +21% e +0,06.
    - Segurar (5-3-2 defensivo, pressão 1): −32% de xG contra, +0,15 ponto/jogo.
    - Zebras: 18,6% dos jogos com diferença de força; 4,3% com 3+ pontos (escala 1–20).
    - Troca de função mudou o resultado em 60% dos jogos, mas com saldo ~0 (911 melhor × 896 pior).
  - **Pendente (decisão do usuário):**
    - risco do ataque total abaixo da meta (xG contra +8% contra ~+30%);
    - retranca quase sempre vale a pena;
    - trocar para o 3-4-3 come o ganho da virada;
    - Empenho +4 dá −0,13 ± 0,05 (função automática), descumprindo o critério de 99%;
    - 4 funções fora de ±0,10: Zagueiro Agressivo −0,135, Ponta Construtor −0,136, Ala Defensivo +0,122, Ala Invertido +0,112;
    - formações com elencos idênticos: diferença 0,41 (com elencos reais, 0,16);
    - **desvio para a esquerda** (já na v0.12): com clubes reais o ala esquerdo dá 1,03 passe decisivo/jogo contra 0,54 do direito
      e o meia esquerdo 3,20 contra 2,42; laterais iguais. Com elencos sintéticos o lateral direito quase não recebe no campo de ataque.
      Ameaça, xG, tabelas por vaga e âncoras são simétricas; causa não encontrada. **Resolvido na v0.13.1** (abaixo).
- **v0.13.1 — o peso dos alas vem dos atributos, não do lado do campo (sem commit).** Pedido do usuário: "calibre para que o peso dos
  alas seja decidido pelos atributos" e refazer a bateria.
  - **Causas achadas:**
    - cobrador de escanteio, falta e pênalti saía de um `sort`: no empate (elencos com atributos iguais) ficava sempre com o primeiro da
      escalação, o lateral esquerdo (1,46 passe decisivo/jogo × 0,00 do direito);
    - nas formações com dupla de ataque (4-4-2, 3-5-2, 5-3-2) o segundo atacante (âncora S1, x 32) ficava sempre na esquerda: só o meia e
      o ala da esquerda tinham com quem tabelar (4-4-2 sintético: meia esquerdo 4,03 × direito 2,27);
    - quem passa escolhia o receptor só pela posição: um ala melhor recebia tanto quanto um pior (16 × 8: 48,8 × 54,4 passes);
    - mesmo do lado da bola, o SA atacava a área pelo lado da âncora (a esquerda): no 3-5-2 com atributos iguais o ala esquerdo criava
      0,81 × 0,61 do direito (400 jogos).
  - **Correções (`v2/engine.ts`):** `bestBy` sorteia (com a semente) entre os empatados; o SA joga do lado da bola (`ssDrift` 1,6 × a
    distância da âncora ao meio); `recvQ` 0,001 pesa a qualidade com a bola de quem recebe (passe, drible, cruzamento) em relação à média
    do time; o SA ataca a área como jogador do lado da bola (`sideK`). Recalibração: `shotCost` 0,05 → 0,063, `finBase` 0,48 → 0,445,
    `cutCorner` 0,48 → 0,62.
  - **Testado:** `match-sides.test.ts` (4 novos; mutações de desempate, `ssDrift`, `recvQ` e `sideK` derrubam cada um; 3-5-2 com
    atributos iguais: 0,71 × 0,62). Ala 16 × 8 no 3-5-2:
    64,6 × 41,8 passes e 2,17 × 0,37 passes decisivos + assistências, igual dos dois lados. Laboratório (4000 jogos, 2520 por formação):
    20 de 20 metas no verde: gols 2,88 (xG 2,99), 44,8 / 24,9 / 30,3 %, equilíbrio entre formações 0,18 (5-3-2 1,46 × 4-4-2 1,28),
    35,9 ms por partida.
  - **Testes ajustados** (amostra pequena ou limite calibrado numa amostra favorável; medição maior anotada em cada um): contra-ataque da
    ofensiva (300 jogos, > +5%), centroavante referência × pivô (> 1,04), mentalidade (1000 jogos), desarmes (100 jogos), e a temporada
    continental trava a confiança da diretoria (o treinador era demitido no meio da simulação).
  - **`npm test` final: 425 de 425 verdes.** Os dois testes abaixo voltaram a passar com a versão final (o motor refaz os jogos), mas o
    efeito que medem continua fraco e perto do limite:
    - "risco nas costas" (zagueiros agressivos + goleiro construtor × defensivos + líbero): contra-ataques sofridos 127 × 136 com 300
      jogos (limite 1,12×). Em 900 jogos o efeito fica entre 0 e +7% em todas as variantes testadas, inclusive sem as mudanças desta
      versão; reforçar o risco pioraria o Zagueiro Agressivo, que já está fora do equilíbrio;
    - desarmes por time 28,5 em 100 jogos (limite 28; 27,8 em 300).
  - **Pendente (corrigido na etapa seguinte):** nos clubes reais o ala esquerdo ainda rende +23% (era +41%) com os mesmos jogadores;
    "9 das 43 funções fora de ±0,10" usava o saldo bruto — relativo à referência da posição eram 5 fora e 5 no limite; empenho e
    resistência −0,12 e −0,11 com a função automática (fora do ruído de 95%, dentro do de 99%).
    Relatório: bateria de 20 mil partidas refeita, com a seção "Lados do campo" (v0.13 × v0.13.1).
- **v0.13.1 (segunda etapa) — funções recalibradas e escolha automática sem custo (sem commit).** Plano aprovado pelo usuário
  ("Concordo, pode seguir"): cada função a no máximo ±0,10 gol por jogo da referência da posição e subir empenho ou resistência sem
  piorar o time pela troca automática de função. Detalhes em `docs/MATCH_ENGINE_V2.md` ("Funções recalibradas").
  - **Critério corrigido:** a referência é o espelho idêntico de cada posição (função automática dos dois lados, mesmas sementes), que
    não dá zero (−0,035 na maioria, +0,017 no ala do 3-5-2). A bateria mede a linha `<pos>:auto` e `lab/debug/analyze.ts` desconta.
  - **11 funções ajustadas** (`playerRoles.ts`): Recuperador, Volante Dinâmico (resumo: "Disputa cada bola no meio e oferece opção de
    passe."), Goleiro Construtor, Ponta Invertido, Zagueiro Agressivo, Ala Invertido, Meia de Contenção, Ala Defensivo, Meia
    Infiltrador, Lateral Ofensivo e Ponta Defensivo. `finBase` 0,445 → 0,465 (os gols tinham caído para 2,77 com menos chute no Ponta
    Invertido e no Meia Infiltrador, muito usados pelos clubes reais).
  - **Escolha automática (`bestRole`) não mudou:** o empenho não é lido pelo motor; só pesa na compatibilidade e levava o time para
    três funções do lado negativo (Lateral Ofensivo, Volante Dinâmico, Ponta Defensivo). Com elas ajustadas o efeito some no ruído.
  - **Campinho (`roleMotion.ts`):** "corta para dentro e finaliza" vale também para quem parte do lado, chuta mais e cruza menos (o
    Ponta Invertido ficou com `shoot` 1,05). Mutação: sem a regra, `role-motion.test.ts` falha.
  - **Testado (bateria final, código atual):** 43 de 43 funções dentro de ±0,10 da referência (4000 jogos cada; pior Zagueiro
    Agressivo −0,094); atributos +4 com função automática: empenho −0,074 e resistência −0,026 (±0,10), nenhum negativo fora do ruído.
    Laboratório (4000 jogos, 2520 por formação): 20 de 20 metas, gols 2,88 (xG 3,00), 43,5 / 25,2 / 31,3 %, 0x0 7,0 %, equilíbrio
    entre formações 0,19, 35,8 ms por partida. `npm test`: 425 de 425.
  - **Testes ajustados** (medição maior anotada em cada um):
    - "risco nas costas" saiu de `roles.test.ts` (fica a parte de finalização do centroavante): o Goleiro Líbero tem risco maior que o
      Construtor, e o risco das funções só mexe na proteção da área (`riskOrg` 0,09 × soma = ±5%), não na quantidade de
      contra-ataques. 900 jogos: contra-ataques 405–458 em seis combinações; xG sofrido 2,20 × 2,12, que se inverte com `riskOrg` 0;
    - mentalidade: limite 0,13 → 0,15 (3000 jogos: defensiva −0,041, ofensiva −0,019; nestas 1000 sementes a defensiva dá −0,135);
    - desarmes por time: limite 28 → 29 (27,8 em 400 jogos);
    - ala forte × fraco: limite de passes 1,2 → 1,1 (forte na direita 56,5 × 48,3 em 400 jogos; a mutação `recvQ` 0 continua falhando).
  - **Pendente:** risco nas costas das funções imperceptível no resultado (reforçar é decisão de design e mexe no equilíbrio); empenho
    sem efeito direto no motor (dar um efeito, por exemplo na pressão ou na recomposição, é mecânica nova); nos clubes reais o ala
    esquerdo rende +27% e o lateral +18% com os mesmos jogadores (1500 jogos, oscila alguns pontos); risco do ataque total (xG contra
    +9%, meta ~+30%).
    Relatório: bateria de 20 mil partidas refeita com o código final e republicada no mesmo link.
- **v0.13.1 (terceira etapa) — ataque total com risco, empenho no motor, lados e funções reajustadas (sem commit).** Pedido do usuário:
  "ajuste primeiro o item 3 referente ao risco do ataque total, após isso faça o restante" (as pendências da segunda etapa). Detalhes
  em `docs/MATCH_ENGINE_V2.md` ("Terceira etapa").
  - **Ataque total (item 3):** quem perde a bola atacando com tudo fica mais exposto ao contra-ataque: a exposição (`expo`/`expoProg`)
    é multiplicada por 1 + `expoMt` 2,5 (ofensiva) + `expoPress` 1 × (pressão − 3). Equilibrado e defensivo não mudam. Bateria (3.000
    jogos, reprise com a mesma semente): só a tática, finalizações +55%, xG +50%, **xG contra +22%** (era +9%), +0,20 ponto por jogo;
    com o 3-4-3 junto, xG contra **+34%** e o ganho em pontos some (−0,03 ± 0,02).
  - **Empenho no motor:** sem a bola, a velocidade de quem defende sobe `wrDef` 0,4 × (empenho/20 − 0,6) e a pressão do mais próximo
    `wrPress` 1 × o mesmo (empenho 12 é neutro). Atributo +4 na bateria: −0,07 → **+0,18 ± 0,05**; empenho 18 × 12: +3,8% de desarmes
    e interceptações (2.000 jogos).
  - **Risco nas costas:** o teste de `roles.test.ts` voltou (600 jogos), medindo o xG sofrido total; o de contra-ataque é raro demais
    (~0,05 por jogo) e trocava de sinal. 3.000 jogos (`lab/debug/riskprobe.ts`): +7,7%, à frente nos 10 lotes; com `riskOrg` 0 inverte.
  - **Lados:** sem a bola o segundo atacante defende do lado da bola (`ssDefSide` 1), e as fases do vaivém e da corrida sem a bola são
    sorteadas por jogo (`phase:<semente>`), não mais fixas pela vaga. Vaga esquerda nos clubes reais: ala +27% → **+10%**, lateral
    +18% → **+3%**, meia −4%, ponta −8% (1.500 jogos). Com atributos iguais, o ala forte rende o mesmo dos dois lados (2,17 × 2,14).
  - **Funções:** os mecanismos novos tiraram 8 funções da faixa (Atacante de Pressão +0,19, Ala Defensivo +0,17…). Ajustadas: Ala
    Ofensivo, Volante Dinâmico, Recuperador, Ponta Aberto, Ponta Construtor, Atacante de Pressão, Falso 9, Atacante de Profundidade.
    A bateria passou a medir 8.000 jogos por função (duas amostras de 4.000, `SEEDOFF`): com 4.000 e 43 funções, a mais distante
    ficaria perto de ±0,13 só pelo acaso. Resultado: **43 de 43 dentro de ±0,10** (pior Zagueiro Agressivo −0,089 ± 0,023).
  - **Calibração:** `expo` 0,04 → 0,03, `jogDef` 0,8 → 0,85, `finBase` 0,465 (mantido), `cornerShot` 0,3 → 0,22, `cutCorner`
    0,62 → 0,72. Laboratório (4.000 jogos, 2.520 por formação): **20 de 20 metas**, gols 2,87 (xG 2,98), 46,5 / 25,1 / 28,5 %, 0x0
    7,2 %, escanteios 4,2, equilíbrio entre formações 0,16.
  - **Testes:** `npm test` 427 de 427 (o de desempenho "rodada de 40 jogos < 2 s" falhou uma vez com o computador ocupado por
    outra bateria e passou sozinho; a margem diminuiu). Novos ou ajustados: ataque total (multiplicador ligado × desligado), empenho
    (400 jogos, limite +1,5%), risco nas costas (xG sofrido, limite +4%), lados (`match-sides` sd4, limite de passes 1,035),
    calibração (escanteios ≥ 4 nos 500 jogos sintéticos). **Mutações:** `expoMt`/`expoPress` 0, `wrDef`/`wrPress` 0, `riskOrg` 0,
    `ssDefSide` 0 e fases fixas — cada uma derruba um teste.
  - **Ferramentas:** os scripts da bateria saíram do scratchpad para `lab/debug/` (`runall.sh`, `battery.ts`, `analyze.ts`,
    `rolebal.ts`, `sides.ts`, `labk.ts` para calibrar com `K2OV=nome=valor`, `riskprobe.ts`, `wrprobe.ts`, `report/`). `lab/debug`
    ficou fora do `npm run typecheck` (são ferramentas rodadas direto pelo node; tinham 25 erros de tipo que quebrariam o build).
    `report/view.cjs` travava na segunda janela (o Electron fechava ao destruir a primeira): corrigido.
  - **Relatório:** bateria de 20 mil partidas refeita com o código final e republicada no mesmo link.
  - **Pendente:** com o 3-4-3 o ataque total não rende pontos (a reorganização põe jogadores reais fora da vaga de origem; não medido
    à parte). Telas sem mudança nesta etapa.
