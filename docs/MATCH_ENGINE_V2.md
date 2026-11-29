# Motor de partida v2: lance a lance (v0.10.0)

O placar nasce do que acontece no campo. Os 22 jogadores têm posição o tempo todo. Quem está com a bola escolhe a próxima ação, e o sucesso dela é uma disputa entre os jogadores envolvidos. O xG vem do lugar do chute.

O contrato não mudou: `simulateMatch(home, away, opts)` devolve o mesmo `MatchOutcome`, então carreira, copas, continentais e relatórios seguem iguais. `MatchOutcome` ganhou dois campos: `engine` (`'v1' | 'v2'`) e `track`, o trajeto da partida. Cada partida grava a versão no relatório, e os relatórios antigos continuam abrindo.

A versão padrão é `DEFAULT_ENGINE = 'v2'`, em `src/game/match-engine/engine.ts`. A v1 continua disponível pela opção `engine: 'v1'` e no Laboratório (`engine=v1`).

**Onde cada motor roda no jogo** (`runFixture`, em `matchRepository.ts`):
- **v2:** todas as competições em que o clube do usuário joga (liga, copas, continentais), inclusive os jogos entre outros clubes nelas.
- **v1:** os demais jogos do país do usuário. A v2 custa cerca de 25 ms por partida, contra 4,6 ms da v1. Com todos os jogos na v2, avançar 7 dias passava de 3,5 s para 8,4 s (`npm run bench`). As duas versões são calibradas para as mesmas metas.
- **`quickResult`:** os países com simulação simplificada, como antes.

## Arquivos
| Arquivo | O que faz |
|---|---|
| `src/game/match-engine/v2/engine.ts` | O motor. Também tem as tabelas de forma do time (`DEF_DEPTH`, `DEF_WIDTH`, `ATT_PUSH`, `RUN`) e as constantes calibradas (`K2`). |
| `src/game/match-engine/v2/pitch.ts` | Geometria pura: campo de 105 × 68, `depthOf`, xG pela posição (`xgAt`), ameaça da posição (`threat`) e base64. |
| `src/game/match-engine/v2/track.ts` | Leitura do trajeto: `decodeTrack`, `framesByTick` e `sceneAt` (interpolação). Usado pela tela ao vivo e pelos testes. |
| `src/game/match-engine/common.ts` | Partes que a v1 e a v2 compartilham, como `MatchInterventionError`. |

## Modelo
- **Coordenadas.** O campo mede 105 × 68 m. O mandante ataca para a direita: x = 0 é o gol dele. A "profundidade" de cada time é a distância até o próprio gol, no sentido em que ele ataca.
- **Posições.** Cada jogador parte da âncora da formação (`formations.ts`), inclinada pela função (`RoleDef.fx`).
  - **Com a bola:** o time sobe conforme a bola, a linha e a mentalidade. Meias abertos e alas sobem mais (`ATT_PUSH`). Quem tem `RUN` alto ataca a área no último terço.
  - **Sem a bola:** o time recompõe em linhas, a `DEF_DEPTH` metros à frente da linha defensiva, e fecha por dentro (`DEF_WIDTH`). A dupla de zaga numa linha de 4 fica mais junta (`CB_PAIR_WIDTH`). Há marcação individual (gulosa) e pressão sobre o portador pelos dois mais próximos.
  - **Um atacante só:** quando o time tem só um atacante, os meias atacam mais a área (`loneRun`). Sem isso, a 4-1-4-1 ficava 0,2 ponto/jogo abaixo das outras formações.
  - **Movimento próprio:** cada jogador oscila em torno do seu alvo, procurando espaço em ciclos de 25 a 60 s, em fase diferente dos companheiros (`wander`; sem a bola, `wanderDef`, que não mexe na linha de defesa). Quem está perto do portador se aproxima para dar opção de passe (`support`).
    - É determinístico: não consome sorteio.
    - Por lance, o deslocamento de cada jogador em relação ao bloco subiu de 3,1 m para 3,4 m. Amplitudes maiores tiravam a calibração do lugar: o movimento livre aumenta os gols, e a aproximação ao portador os diminui.
- **Ações.** A ação sai de um softmax sobre a utilidade de cada opção: ameaça do destino, avanço, manter a bola e risco de perdê-la.
  - As opções são passe curto, passe longo, bola em profundidade (corrida entre atacante e zagueiro), condução, drible, cruzamento, chute e afastar.
  - Pesam os atributos de quem age, a pressão, as linhas de passe fechadas, a função e a tática (saída curta ou direta, ritmo).
  - **Saída de bola (v0.11.1).** Três regras fazem a bola passar pela defesa:
    - **Paciência (`recycle`).** Quando não há passe bom para frente, o melhor passe seguro para trás ou para o lado ganha um bônus.
      - Vale só com o portador a até `recZone` (50) m do próprio gol.
      - Só a melhor opção de recuo recebe o bônus. Com o bônus em todas, os três zagueiros do 5-3-2 giravam a bola sem fim, e o
        5-3-2 caía para 1,0 ponto/jogo.
      - Saída curta: × 1,5. Saída longa: × 0,4.
    - **Passe livre para trás (`backSafe`).** O erro do passe para trás a um companheiro livre cai à metade.
    - **Zagueiro perto (`cbGap`).** No ataque, o zagueiro fica a no máximo 8 m atrás do portador, para ser opção de passe.
  - **Atacante.** Sem a bola, o centroavante fica mais à frente (`DEF_DEPTH` 30, antes 22; segundo atacante 25, antes 19). Antes
    ele voltava até o meio-campo e virava o principal passador do time.
- **Disputas.** `duel()` compara os atributos dos dois jogadores e satura em `duelCap`. A saturação evita goleadas absurdas quando o desnível é grande.
- **Finalização.** O xG da posição (`xgAt`) é multiplicado por quatro fatores:
  - a pressão sobre o chute;
  - a qualidade de quem chuta;
  - o goleiro (`gkMod`);
  - a proteção da área: um bloco recuado protege a área (`mtOrg`), e o time que vence por 3 ou mais relaxa (`leadRelax`).
- **Interceptação, desarme e recuperação (v0.11.1).** A contagem só muda as estatísticas, não o jogo.
  - Quem fica com um passe errado ganha uma interceptação só se estava a menos de `credR` (1,25 m) da linha do passe.
  - Quem fica com uma condução que falhou ganha um desarme só se estava a menos de `credR` do caminho da bola.
  - Mais longe, a bola sobrou e conta como recuperação, que aparece só na análise pós-jogo.
- **Relógio contínuo e bola em voo (v0.12, Etapa 1 do minimapa).** O tempo anda em micro-passos de `sub` (1 s), alinhados aos
  segundos inteiros do relógio (`advance`).
  - A cada passo a bola anda, a forma dos dois times é refeita com a bola onde ela está (no máximo uma vez por segundo de jogo, e
    sempre no início de cada lance) e cada jogador anda até a sua velocidade (`spd`, atualizada a cada 10 s) em direção ao alvo.
  - **A bola voa** (`launch`). Passe, bola em profundidade, cruzamento, chute, rebote e afastamento têm tempo de voo
    (`flyMin` 0,3 s + distância / `ballV` 18 m/s no passe). Durante o voo, quem recebe corre para o ponto de chegada: no passe
    ele vem ao encontro da bola pelo caminho em que já ia (`meetAt`). Quem intercepta, desarma ou disputa a sobra também corre
    até a bola, em vez de aparecer nela.
  - Na condução, quem conduz anda com a bola. O chute voa até onde termina: dentro do gol, nas mãos do goleiro, no defensor que
    bloqueia ou pela linha de fundo.
  - **Bola parada sem teletransporte** (`walk`). Antes da cobrança, os jogadores andam até as posições e quem cobra vai até a
    bola. No escanteio, quem vai cabecear entra na área durante a espera. Depois do gol, os dois times voltam andando para o
    pontapé inicial (12 s, a comemoração). O defensor driblado fica para trás correndo, não aos saltos.
  - O resultado de cada lance continua sorteado na hora da decisão, como antes: só a geografia passou a ser contínua.
  - Quem estava a mais de 6 m da linha do passe não ganha mais o bônus de "fim da linha" na interceptação. Antes, um goleiro a
    37 m podia ficar com a bola.
- **Bolas paradas, cartões e escanteios.** Faltas viram cartões conforme a agressividade. Escanteios também saem de chute defendido, bloqueado ou na trave.
- **Moldura igual à da v1.** Ficaram iguais:
  - minutos registrados, fadiga, lesões, cartões e substituições da IA;
  - sugestões do auxiliar, vestiário, linha do tempo e acréscimos;
  - prorrogação, pênaltis e determinismo pela semente.

## Técnico durante o jogo
O técnico tem três intervenções novas (`Intervention` em `types.ts`). Elas valem a partir do minuto registrado `tick`, e o jogo antes disso é idêntico.

| Intervenção | Efeito | Evento |
|---|---|---|
| `{ kind: 'tactics', settings }` | Troca mentalidade, ritmo, amplitude, linha, pressão e saída de bola. Valores fora de 1–5 são recusados. | `tactics_change` (detalhe `coach`) |
| `{ kind: 'role', playerId, role }` | Troca a função de um jogador em campo. A função precisa servir para a posição dele, e o jogador precisa estar em campo. | `role_change` |
| `{ kind: 'formation', formation }` | Reorganiza o time. Quem já tem lugar fica, e quem muda de posição perde um pouco de rendimento até se adaptar. Com expulsos, a formação não muda. | `formation_change` |

Erros viram `MatchInterventionError` e aparecem na tela.

O IPC (`previewLiveMatch` e `finishLiveMatch`) aceita as três formas, validadas pelo zod de `main.ts`, até 60 decisões por partida.

**Técnico da IA.** Reage aos 75', 82' e 87':
- perdendo por 1 ou 2 gols, passa para a mentalidade ofensiva e sobe a pressão aos 87';
- vencendo por 1 gol a partir dos 87', baixa o ritmo.

Cada mudança vira o evento `tactics_change` com detalhe `ai`, e o comentário narra a mudança.

## Trajeto (`track`)
**Trajeto v2 (v0.12).** Um quadro a cada segundo de jogo e mais um em cada lance, com as posições reais do motor naquele instante.
- Quadros por partida: cerca de 8.000 (antes, 1.400).
- Tamanho: cerca de 1,3 MB em base64 (antes, cerca de 145 KB). O trajeto só existe na prévia da partida ao vivo e não é gravado
  no banco.
- **Cabeçalho (`TRACK_HEAD2`, 13 bytes):**
  - minuto registrado (2 bytes);
  - segundo × 100 (2 bytes);
  - tipo do quadro (`TRACK_KIND`; entraram `receive` (domínio) e `rebound`);
  - time com a bola (no passe no ar, o time que passou);
  - quem está com ela (no quadro da saída do passe ou do chute, quem passou ou chutou);
  - bola x e y;
  - estado da bola (`BALL_STATE`: no pé, passe, chute, sem dono, parada);
  - a quem o passe se destina;
  - destino da bola em voo, x e y.
- **Corpo:** trios (x, y, intenção) dos 18 lugares de cada time. Intenção: `INTENT` de `v2/intents.ts` (Etapa B).
- **Etapa B: `TRACK_HEAD2` passou a 15 bytes:** byte 13 = altura máxima do voo × 8; byte 14 = progresso do voo × 250 (255 = não é
  um voo alto). `decodeTrack` devolve `peak` e `flight`; `sceneAt` devolve também `height`.
- **Interpolação (Etapa B):** nos quadros densos do v2, os jogadores andam por Hermite (posição e tangente tirada dos quadros
  vizinhos), sem quina a cada segundo.
- O lance que passa do fim do minuto continua no minuto seguinte (a sobra que ele já desconta). No fim de cada tempo, a sobra é
  descartada.
- `decodeTrack` lê v1 e v2. `sceneAt` anda em linha reta entre quadros v2 e mantém a curva (Catmull-Rom) só para o v1.

(Formato v1, até a v0.11.1, ainda decodificado.) Grava-se um quadro por ação com bola, só quando `opts.track` é verdadeiro. Hoje isso acontece na prévia da partida ao vivo do usuário. O trajeto só observa: não muda nenhum sorteio, e um teste confere isso.

**Hora do quadro (v0.11.1).** O quadro sai na hora em que as posições valem: o início do lance mais o tempo de movimento já passado nele (`motion`). Os segundos nunca voltam dentro do minuto.
- Até a v0.11.0, o quadro levava a hora do início do lance com as posições do fim. Na tela, os jogadores andavam fora do tempo, e 0,9 % dos deslocamentos entre quadros passavam de 9,5 m/s.
- Agora são 0 %, e há teste.
- A partida não muda: a calibração saiu idêntica (gols 2,78, 43 / 29 / 27 %, 492 passes).

Formato (`MatchTrack`):
- `ids[time]` lista os jogadores na ordem em que entraram. Os que entram de substituição vão para o fim da lista.
- `data` é base64 de quadros de `TRACK_HEAD + 4 × TRACK_SLOTS` bytes cada.
- **Cabeçalho do quadro:**
  - minuto registrado (2 bytes): o mesmo índice da `timeline` e do passo da tela;
  - segundo × 4;
  - tipo da ação (`TRACK_KIND`);
  - time com a bola (2 = ninguém);
  - índice de quem está com a bola (255 = ninguém);
  - bola x e y.
- **Corpo do quadro:** os pares (x, y) dos 18 lugares de cada time, em meio metro. 255 indica fora de campo.

Uma partida típica tem cerca de 1.400 quadros, 14 por minuto, e cerca de 145 KB em base64.

## Tela ao vivo
- **Ritmo de destaques (v0.12, Etapa A; `playbackPlan` em `v2/track.ts`).** Cada minuto vira uma lista de trechos com ritmo próprio
  (`PACE`): tempo real × 3 nos lances (`live`), × 20 entre eles (`fast`) e × 60 com a bola parada (`cut`, campo escurecido).
  - Destaques (`HIGHLIGHT`): finalização (12 s antes, 5 s depois), ataque perigoso no terço final (4 / 3), bola parada (1 / 8),
    comemoração do gol (5 s). As janelas atravessam a virada do minuto.
  - A tela (`TrackPitch`) comanda o relógio: soma ms × velocidade e avisa o fim do minuto (`onDone`). Velocidades 0,5×, 1×, 2× e 4×.
    Uma partida a 1× leva cerca de 10 min (mostrado no card: "posições reais · N min a 1×").
- **Visual (Etapa C).** Letreiro do ritmo, faixa de comentário na cor do time com a bola (`narrate` em `v2/narrate.ts`: uma frase por
  ação, só com o que o motor gravou), etiqueta com o sobrenome dos jogadores do lance, bola maior quando alta, cartão do gol (autor e
  assistência) e cartão do jogador ao clicar (função, intenção atual e "Mudar função" nos seus).
  - Os círculos mostram as iniciais: a base de dados não tem número de camisa. O árbitro não é desenhado: o motor não o tem.
- **`LivePitch.tsx`.** Com trajeto, desenha as posições reais dos 22 jogadores e da bola, interpoladas quadro a quadro no ritmo da tela.
  - Destaca quem está com a bola e mostra o lance atual (passe, desarme, finalização…).
  - Sem trajeto (motor v1 ou partida antiga), usa a representação ilustrativa de antes.
  - Se o auxiliar decide o fim da partida, o trajeto da prévia deixa de valer e não é mostrado.
  - **Movimento (v0.11.1).** Os jogadores andam numa curva suave que passa pelos quadros (Catmull-Rom com os quadros vizinhos, em `sceneAt`), sem a quina a cada lance. A bola anda em linha reta (passe, chute).
  - **Ritmo (v0.11.1).** Com o mapa real, 1× = 8 s por minuto de jogo, 2× = 4 s e 4× = 1,6 s. Antes eram 4 s, 2 s e 0,8 s, rápido demais para acompanhar, segundo a validação do usuário. Uma partida inteira a 1× leva cerca de 12 min. Sem trajeto, os tempos continuam 1 s, 0,5 s e 0,22 s.
  - **Rótulo do lance (v0.12).** Mostra o último lance, não o quadro de movimento de cada segundo.
  - **Repetição dos movimentos (em aberto; resolvida pela Etapa 2, que troca o movimento próprio por intenções de cada função).**
    - O movimento próprio usa só 3 ou 4 períodos por time, e o desenho volta a cada meio minuto.
    - Dar um período a cada jogador, ou somar dois ritmos, piorou o equilíbrio entre formações de 0,11 para 0,17–0,20 (com 1680 jogos por formação). Ficou como estava.
    - Resolver isso pede outra forma de movimento sem a bola, com a calibração refeita.
  - Na copa, o banco do modal de substituições e o aviso pré-jogo indicam quem está suspenso na liga mas pode jogar (as suspensões valem só na competição em que foram recebidas).
- **`MatchReport.tsx` e `LiveDecisions.tsx`.**
  - O botão **Tática** abre o modal com a formação e os seis ajustes.
  - Clicar num jogador seu no campo abre a troca de função, com a animação da função (`RoleField`).
  - As duas coisas só existem no motor v2.

## Táticas perceptíveis e 4ª função por posição (v0.13)
Pedido do usuário: mudar a tática durante o jogo tem que mudar o jogo de verdade ("começa no 4-2-3-1, toma um gol, vai para o 3-4-3
ofensivo com pressão 5 e passa a atacar bem mais"; o mesmo vale para a retranca), com a intensidade "forte e com risco". Também pediu
uma função nova por posição de linha (goleiro continua com 3) e a correção dos problemas do Raio-X.

**Medição antes de mexer.** Reprise com a mesma semente, mudando no minuto seguinte ao gol (`scratchpad`, 300 jogos por cenário,
elencos sintéticos iguais):
- os efeitos já eram grandes, mas no sentido errado;
- a **pressão 5** sozinha levava o time que perdia de 0,56 para 1,60 ponto e cortava 50 % dos chutes adversários;
- a **linha 5** levava de 0,56 para 1,20 ponto;
- a **pressão 1**, a retranca e a troca de formação só pioravam o time.

A causa da pressão: `pressAcc` e `pressNear` tiravam precisão de **todo** passe do adversário, em qualquer lugar do campo. Zerando os
dois, a pressão 5 caía de +1,04 para −0,02 ponto. A causa da linha alta: o time inteiro jogava 3 m mais à frente com a bola
(`lineAtt`) sem pagar nada ao perdê-la (cada ação dura ~4,6 s e dá tempo de todos voltarem).

**O que mudou no motor:**

| Peça | Antes | Agora | Por quê |
|---|---|---|---|
| precisão sob pressão | `pressAcc × (pressão − 3)` em todo passe | `× press` (só quem está marcado de perto) | a pressão 5 era vantagem sem custo |
| `press3` (novo) | — | 0,08 por nível acima de 3 | pressão 4–5: um 3º jogador sobe na saída de bola |
| `pressTry` | 0,12 fixo | 0 | o bote a mais da pressão alta era o resto da vantagem |
| `pressLoad` | 0,06 fixo | 0,15 | quem pressiona cansa (custo real) |
| `lineAtt` (novo) | 3 m fixo | 1 m | a altura com a bola é papel da mentalidade |
| `lineDefDown` (novo) | 4 m | 2 m | a linha baixa recuava demais e só piorava o time |
| `lineTurn` (novo) | — | 0,3 s por nível | zagueiro de linha alta demora a virar na bola às costas |
| `lineOrg` / `lineOrgDown` (novos) | — | 0,03 / 0,06 | linha baixa protege a área; alta, menos |
| contra-ataque (`expo`, `expoN`, `expoProg`, `expoT`, novos) | — | 0,04 / 3 / 0,15 / 15 s | quem perde a bola com mais de 3 jogadores à frente dela cede, por jogador a mais, +4 % de xG e +15 % de avanço a quem recuperou, por 15 s |
| `mtAtt` | 3 | 1,5 | altura com a bola na ofensiva (o que mais rende chutes) |
| `mtAttDown` | 1,5 | 1 | idem, defensiva |
| `mtLineUp` | 8 | 5 | linha sem a bola na ofensiva |
| `mtRun` / `mtRunDown` (novos) | 0,1 | 0,15 / 0,08 | mais gente entra na área na ofensiva (visível no campo) |
| `mtWidth` (novo) | — | 0,05 | a ofensiva abre o time |
| `mtOrgUp` (novo) | 0,32 (igual à defensiva) | 0,30 | a área desprotegida da ofensiva |
| `fxExp` (novo) | chute (fx)^1,5, cruzamento (fx)^1 | (fx)^0,6 | a função fazia o jogador escolher lances piores |
| `shootRun` (novo) | 0,6 | 0,3 | a função finalizadora puxava pontas e laterais para dentro da área |
| corrida e `tilt.def` negativo | aumentava a corrida à área | só o `tilt.def` positivo segura a corrida | o lateral ofensivo entrava na área como centroavante |
| `longFx` (novo) | — | 0,005 | jogo longo da função (`fx.long`: lançador, construtores) prefere o lançamento |
| `cross` | 0,7 | 0,8 | escanteios voltaram à faixa depois do `fxExp` |
| `finBase` | 0,5 | 0,48 | gols voltaram à faixa depois do contra-ataque |

**IA (`aiTactics`).** Até a v0.12 reagia só aos 75, 82 e 87 minutos, só mudava a mentalidade e nunca a formação. Agora:
- **perdendo por 1–2:** ofensiva aos 60 minutos; aos 70, formação mais ofensiva uma vez por jogo, via `reorganize`
  (`AI_MORE_ATTACKING`: 4-2-3-1/4-1-4-1/4-4-2 → 4-3-3, 4-3-3 → 3-4-3, 5-3-2 → 3-5-2, 3-5-2 → 3-4-3; com expulso não muda);
  pressão +1 dos 75 em diante;
- **vencendo por um dos 80 em diante:** defensiva e ritmo −1.

**Funções.** `RoleFx` ganhou `press` e `inside`:
- `press`: o jogador conta como mais perto da bola na escolha de quem pressiona, e o alcance da pressão cresce `pressRoleReach` m por 1,0
  de fx;
- `inside`: fração da largura que o jogador troca pelo meio com a bola no time.

| Posição | Função nova | Efeito |
|---|---|---|
| ZAG | Zagueiro de Cobertura | `tilt.def`, menos faltas, `risk` −0,3 |
| LAT | Lateral Invertido | `inside` 0,35, passe, saída de bola |
| ALA | Ala Invertido | `inside` 0,15, passe |
| VOL | Volante Lançador | `long` 1,15, saída de bola, passe |
| MC | Meia Interior | chute, cruzamento, `tilt.att` |
| ME/MD | Meia de Contenção | `tilt.def`, desarme, `risk` −0,15 |
| MEI | Meia de Pressão | `press` 1,4, desarme, cansaço |
| PE/PD | Ponta Defensivo | `tilt.def`, `press` 1,2, desarme |
| SA | Atacante de Pressão | `press` 1,5, desarme, cansaço |
| CA | Finalizador | chute, impedimento, passe baixo |

`roleMotion` ganhou as etiquetas "Fecha por dentro" e "Pressiona a saída de bola". `bestRole` passou a escolher, entre as funções que o
jogador mais domina (até 10 pontos abaixo do maior domínio), a de maior rendimento: o domínio é estável, a compatibilidade mudava a
função automática a cada ponto de atributo.

**Equilíbrio das funções** (`scratchpad/dbg/rolebal.ts`: cada função nas vagas da sua posição contra o espelho, mesma semente, 4000
jogos; ver o relatório da bateria de 20 mil partidas para a tabela final). Várias funções antigas foram recalibradas; o Raio-X mediu:
Goleiro Líbero +0,47, Lateral Ofensivo −0,42, Ponta Invertido −0,28, Zagueiro Agressivo −0,26. O ruído de caos entre duas condições com
1500 jogos é ~0,06 de saldo; só com 4000 jogos (~0,035) a meta de ±0,10 é mensurável.

**Calibração depois da v0.13** (`npm run lab:run -- calibracao engine=v2 n=2000 perFormation=1680 --sem-arquivos`): gols 2,86 (xG
2,91), mandante / empate / visitante 44,0 / 25,4 / 30,6 %, 0x0 7,1 %, finalizações 13,5 por time (5,2 no gol), passes 415 (83 %),
faltas 10,2, escanteios 4,3, impedimentos 1,7, amarelos 3,25, vermelhos 0,11, equilíbrio entre formações 0,16, 32,6 ms por partida.
Tudo dentro das metas.

**Bateria de 20 mil partidas (v0.13).** Intervenção com a mesma semente no minuto seguinte ao 1º gol, 3000 jogos por cenário:
ofensiva + pressão 5 (mesma formação) ×1,55 finalizações, ×1,49 xG a favor, ×1,08 xG contra; com troca para o 3-4-3 ×1,21 / ×1,21 /
×1,08. Retranca (5-3-2, defensiva, pressão 1) ×0,62 finalizações e ×0,68 xG contra. O risco ficou abaixo da meta (+30%). Funções:
39 de 43 dentro de ±0,10. Desvio para a esquerda conhecido e não resolvido (ver `docs/PROGRESS.md`, v0.13).

## Lados do campo e peso dos alas (v0.13.1)
- **Bola parada:** `bestBy` escolhe o cobrador (escanteio pelo cruzamento, falta pelo chute de longe, pênalti pela finalização) e sorteia
  entre os empatados com a semente; só gasta sorteio quando há empate.
- **Segundo atacante (SA):** com o time no ataque joga do lado da bola, a `ssDrift` (1,6) × a distância da sua âncora ao meio
  (`tanh((bola.y − meio) / 6)`); a âncora S1 continua em x 32 (a tela não muda). Com 1,0 as formações de dois atacantes ficavam fracas
  (3-5-2 1,28 ponto/jogo); com o deslocamento linear antigo, fortes demais (3-5-2 1,53). Na corrida à área (5 m a mais para quem
  está do lado da bola) o SA conta como jogador do lado da bola (`sideK`); pelo lado da âncora, o ala esquerdo do 3-5-2 criava 1,33×
  o direito com atributos iguais (agora 1,15×). Sem a bola o SA segue na sua faixa: deslocá-lo também não mudou o desvio.
- **Receptor:** `recvQ` 0,001 × (qualidade com a bola − média do time) / 0,1 na utilidade de cada passe; qualidade = passe 0,45 +
  drible 0,35 + cruzamento 0,2. Em elencos iguais não muda nada.
- **Calibração:** `shotCost` 0,063, `finBase` 0,445 (0,465 depois da recalibração das funções, abaixo), `cutCorner` 0,62. Laboratório (4000 jogos, 2520 por formação): gols 2,88
  (xG 2,99), 44,8 / 24,9 / 30,3 %, 0x0 6,8 %, escanteios 4,1, finalizações 13,3, equilíbrio entre formações 0,18 (5-3-2 1,46 ×
  4-4-2 1,28), 35,9 ms por partida.

### Funções recalibradas (v0.13.1, segunda etapa)
- **Critério:** saldo de gols por jogo de cada função relativo à **referência da posição** = espelho idêntico (função automática dos dois
  lados, mesmas sementes). O saldo bruto do espelho não é zero (mando e sementes: −0,035 em GK/ZAG/LAT/MC/PE/CA no 4-3-3, +0,017 no ala do
  3-5-2, −0,010 em VOL/MEI do 4-2-3-1, −0,032 no ME/MD do 4-4-2, −0,002 no SA do 5-3-2). O relatório anterior usava o saldo bruto.
  A bateria (`rolebal`) mede a linha `<pos>:auto` e a análise (`lab/debug/analyze.ts`) desconta a referência. Ruído com 4000 jogos: ±0,06.
- **Ajustes de `fx` (`playerRoles.ts`):**

  | Função | Antes | Depois |
  |---|---|---|
  | Recuperador | `tilt.def` 0,15, `tackle` 1,15 | 0,08, 1,08 |
  | Volante Dinâmico | `press` 1,08, `pass` 1,1, `shoot` 1,05, `fatigue` 1,05 | `tackle` 1,1, `pass` 1,1, `shoot` 1,05 |
  | Goleiro Construtor | `risk` 0,3 | 0,5 |
  | Ponta Invertido | `shoot` 1,15 | 1,05 |
  | Zagueiro Agressivo | com `foul` 1,1 | sem `foul` |
  | Ala Invertido | `pass` 1,3 | 1,15 |
  | Meia de Contenção | `tilt.def` 0,15 | 0,1 |
  | Ala Defensivo | `fatigue` 0,95 | 1,05 |
  | Meia Infiltrador | `tilt.att` 0,1, `shoot` 1,35, `cross` 0,8, `offside` 1,25 | 0,03, 1,15, 0,9, sem `offside` |
  | Lateral Ofensivo | `fatigue` 1,1 | sem `fatigue` (o `risk` 0,1 fica: é a marca da função e o campinho desenha a zona nas costas) |
  | Ponta Defensivo | `tilt.def` 0,15, `shoot` 0,85 | 0,1, 0,95 |

- **Resultado (bateria final, código atual, 4000 jogos por função):** as 43 funções a no máximo ±0,10 da referência (pior: Zagueiro
  Agressivo −0,094, Atacante de Pressão +0,088, Zagueiro Construtor +0,087); antes eram 5 fora (Meia Infiltrador −0,19, Recuperador +0,16, Volante Dinâmico −0,14,
  Ala Defensivo +0,12, Goleiro Construtor +0,10). O comportamento de cada uma continua visível nas estatísticas do jogador.
- **Campinho (`roleMotion.ts`):** com `shoot` 1,05 o Ponta Invertido não passava mais do limite de 1,15 do desenho "corta para dentro e
  finaliza"; agora vale também para quem parte do lado, chuta mais que o normal e cruza menos (o Volante Dinâmico, também 1,05, não é aberto).
- **Atributos +4 com a função automática** (1500 jogos cada): resistência −0,11 → −0,03; empenho −0,12 → −0,07 (±0,10, dentro do
  ruído de 95%). O empenho levava o time para Lateral Ofensivo, Volante Dinâmico e Ponta Defensivo, três funções do lado negativo.
  **O motor não lia o empenho diretamente** (ele só pesava na compatibilidade das funções; desde a terceira etapa, abaixo, pesa sem a bola).
- **Recalibração:** os clubes reais usam muito o Ponta Invertido e o Meia Infiltrador; com menos chute nessas funções os gols caíram
  para 2,77 (xG 2,95, dif. 0,18, fora da meta). `finBase` 0,445 → 0,465 (0,475 também passava: gols 2,87). Laboratório final (4000
  jogos, 2520 por formação, com o `risk` do Lateral Ofensivo de volta): 20 de 20 metas, gols 2,88 (xG 3,00, dif. 0,12), 43,5 / 25,2 /
  31,3 %, 0x0 7,0 %, equilíbrio entre formações 0,19, 35,8 ms por partida.
- **Testes:** a parte "risco nas costas" saiu de `roles.test.ts`: o risco das funções só mexe na proteção da área (`riskOrg` 0,09 ×
  soma = ±5%), não na quantidade de contra-ataques, e o efeito fica abaixo do ruído (900 jogos: xG sofrido 2,20 × 2,12, invertido com
  `riskOrg` 0). Na terceira etapa o teste voltou medindo o xG sofrido total (abaixo).

### Terceira etapa (v0.13.1): ataque total com risco, empenho, lados e funções reajustadas
- **Ataque total:** em `giveBall`, quem perde a bola guarda `caughtK` = 1 + `expoMt` (2,5) × mentalidade ofensiva + `expoPress` (1) ×
  (pressão − 3, se acima de 3). Ele multiplica a exposição do contra-ataque (`expo` no xG, `expoProg` no avanço) enquanto o
  contra-ataque está aberto. Equilibrado e defensivo dão 1. Bateria (reprise com a mesma semente, 3.000 jogos): só a tática, xG contra
  +22% e +0,20 ponto por jogo; com o 3-4-3 junto, +34% e −0,03 ponto por jogo.
- **Empenho:** sem a bola, a velocidade máxima de quem defende é × (1 + `wrDef` 0,4 × (empenho/20 − 0,6)) e a força da pressão do mais
  próximo (`k1`) é × (1 + `wrPress` 1 × o mesmo). Empenho 12 é neutro (o jogo fica idêntico com o efeito ligado ou desligado).
  `jogDef` 0,8 → 0,85 compensa o empenho médio dos titulares do universo (11,64, abaixo do neutro).
- **Lados:** sem a bola o segundo atacante também desloca para o lado da bola (`ssDefSide` 1, a mesma forma de `ssDrift`). As fases do
  vaivém (`wanderPh`) e da corrida (`runPh`) sem a bola saem de `createRng('phase:<semente>')` por jogo; antes eram fixas por vaga
  (`ti × 2,399 + idx × 1,7`) e davam um viés constante ao mesmo lado em todos os jogos.
- **Funções reajustadas (`playerRoles.ts`):**

  | Função | Antes | Depois |
  |---|---|---|
  | Ala Ofensivo | `tilt.att` 0,05, `fatigue` 1,08 | sem `tilt`, 1,04 |
  | Volante Dinâmico | `tackle` 1,1, `pass` 1,1 | 1,2, 1,15, `risk` −0,2 |
  | Recuperador | `tackle` 1,08, `risk` −0,1 | sem os dois |
  | Ponta Aberto (referência do PE/PD) | `cross` 1,4 | 1,3 |
  | Ponta Construtor | `pass` 1,35, `shoot` 0,9, `tilt` meio 0,08 / ataque −0,04 | 1,2, sem `shoot`, meio 0,05 |
  | Atacante de Pressão | `press` 1,5, `tackle` 1,2 | 1,25, 1,1 |
  | Falso 9 | `tilt.att` −0,06, `shoot` 0,9 | sem os dois (`tilt.mid` 0,15 fica: só o campinho o lê) |
  | Atacante de Profundidade | `offside` 1,5 | 1,3 |

  O motor v2 só lê `tilt.att` e `tilt.def`; `tilt.mid` vale para o campinho (`roleMotion.ts`: recua com `mid` ≥ 0,15).
- **Ruído do equilíbrio:** com 4.000 jogos o erro-padrão do saldo relativo é ~0,03 e, com 43 funções, a mais distante ficaria perto de
  ±0,13 mesmo com todas iguais. A bateria roda duas amostras independentes (`SEEDOFF` 0 e 4000) e a análise junta: 8.000 por função,
  erro ~0,023. Resultado final: 43 de 43 dentro de ±0,10 (pior Zagueiro Agressivo −0,089).
- **Calibração:** `expo` 0,04 → 0,03, `finBase` 0,465, `cornerShot` 0,3 → 0,22 e `cutCorner` 0,62 → 0,72 (mais escanteios, menos
  cabeçadas de escanteio, que têm xG alto e conversão baixa e afastavam o xG dos gols). O `expo` não baixou mais para não enfraquecer o
  risco do ataque total. Laboratório (4.000 jogos, 2.520 por formação): 20 de 20 metas, gols 2,87 (xG 2,98), 46,5 / 25,1 / 28,5 %,
  0x0 7,2 %, escanteios 4,2, finalizações 13,3, equilíbrio entre formações 0,16.
- **Ferramentas:** `lab/debug/labk.ts` (o Laboratório com `K2OV=nome=valor,...` aplicado às constantes, sem copiar o projeto),
  `riskprobe.ts` (risco nas costas) e `wrprobe.ts` (empenho), além da bateria (`runall.sh`).

## Calibração (Laboratório, 2000 jogos, universo `calib`)
`npm run lab:run -- calibracao engine=v2 n=2000 --sem-arquivos`. O mesmo comando com `engine=v1` serve de comparação.

**v0.12 (relógio contínuo e bola em voo): recalibração completa.**
- **Antes do ajuste:**
  - gols 3,37 (xG 3,20);
  - mandante 50 %;
  - escanteios 7,4 por time;
  - equilíbrio entre formações 0,30.

  Com o relógio contínuo, alas e laterais chegam de fato às posições de ataque. As finalizações de cruzamento foram de 6,9 para
  11,4 por jogo, e as de pênalti de 0,2 para 0,5.
- **Constantes:**

  | Constante | Antes | Agora | Motivo |
  |---|---|---|---|
  | `cross` (novo) | 1,15 fixo | 0,7 | peso do cruzamento |
  | `boxTry` (novo) | 0,75 fixo | 0,45 | bote dentro da própria área |
  | `passT` | 3,7 s | 4,4 s | menos ações por jogo |
  | `home` | 1,097 | 1,06 | mando de campo |
  | `recycle` | 0,08 | 0,14 | o zagueiro voltou a participar da saída |
  | `cbGap` | 8 | 6 | idem |
  | `pressAcc` (novo) | 0,012 fixo | 0,025 | pressão alta tira precisão do passe adversário |
  | `mtOrg` | 0,25 | 0,32 | o bloco baixo da defensiva protege a área |
  | escanteio no cruzamento cortado | 34 % | 42 % | escanteios por time na faixa |

  Sem `recycle` e `cbGap`, o zagueiro caía de 16 para 9 passes por jogo. Com a saída de bola mais segura, a pressão alta
  perdia efeito (precisão do adversário −0,8 ponto, antes −2,0), e a defensiva sofria 82 % dos gols da equilibrada (teste: < 78 %).
- **Resultado (2000 jogos):**
  - gols 2,68 (xG 2,62);
  - mandante / empate / visitante 46,9 / 25,8 / 27,2 %;
  - 0x0 8,4 %;
  - finalizações 11,4 por time, 4,5 no gol;
  - 422 passes por time, 83 % certos;
  - faltas 10,1, escanteios 4,6, impedimentos 1,5 por time;
  - todas as metas no verde.
- **Equilíbrio entre formações (1680 jogos por formação):**

| Formação | Pontos/jogo |
  |---|---|
  | 3-4-3 | 1,44 |
  | 3-5-2 | 1,41 |
  | 4-2-3-1 | 1,40 |
  | 5-3-2 | 1,35 |
  | 4-3-3 | 1,35 |
  | 4-1-4-1 | 1,34 |
  | 4-4-2 | 1,32 |

  Diferença 0,13, meta até 0,20 (v0.11.1: 0,11). Erro-padrão ±0,03 por formação.
- **Desempenho:** cerca de 30 ms por partida, contra 25 ms antes. A forma passou a ser refeita uma vez por segundo de jogo.
  - Para caber no orçamento de 40 ms, o que a forma usa de cada jogador e só muda com a posição ou a função fica pré-calculado
    (`ShapeParams`).
  - O seno da oscilação foi trocado por uma aproximação (erro < 0,1 %).
  - Antes desses ajustes, eram 84 ms.

**v0.12, Etapas A–C (minimapa no estilo motor 2D): cinemática, portador vivo, bola alta, intenções por função.**
- **Cinemática (`advance`).** Cada jogador tem velocidade (`Live.vel`) e aceleração limitada (`accel` 5 m/s², `runAccel` 7 m/s²
  em corrida).
  - Trota (`jog` 0,55 da velocidade máxima com a bola no time, `jogDef` 0,8 sem ela) e dispara quando tem pressa: quem corre
    para a bola, quem infiltra, quem está a mais de `hurry` (12 m) do alvo. Freia ao chegar (`arrive` 0,8 m).
  - Quem pressiona o portador dispara com pressão média ou alta (≥ 3) ou com a bola a menos de 40 m do próprio gol; com pressão
    baixa só fecha, trotando.
  - O corredor que ficaria atrasado em relação à bola ganha a velocidade que falta, até 1,15 × a sua (sem teletransporte).
  - `runT` e `meetAt` contam a aceleração no tempo de chegada (passe em profundidade, interceptação).
- **Portador vivo (`holdPlan`).** Quem domina não fica mais parado: conduz para a frente, para longe do marcador mais próximo
  (até 12 m) e um pouco para o meio, entre `carryTight` (0,9 m/s, marcado a 4 m) e `carryOpen` (2,6 m/s, livre a 10 m). O alvo
  não passa de `carryFwd` (0,8 m) além da profundidade em que ele dominou: cada metro a mais de condução vale cerca de +0,3 gol
  por jogo. O plano é refeito a cada 1,5 s; depois de 6 s com a bola a condução cai a 30 %.
  - O tempo de decisão depende da profundidade (`dwellAt`: 1,15 − 0,004 × profundidade, entre 0,85 e 1,3) e entra no tempo do
    passe completo: `passT` (4,6) × `dwellAt` + distância / 14.
- **Bola alta.** O quadro grava a altura máxima do voo (`peak`) e o progresso do voo. Passe longo: `loftOf(d)` (rasteiro até 28 m,
  depois até 12 m de altura; 0,7 × no passe em profundidade); cruzamento 3 + 0,04 × d; escanteio 4; afastamento 6–10; chute 1,2
  (2,6 para fora, 0 bloqueado); rebote 1,5. A tela desenha a parábola 4 × pico × f × (1 − f).
- **Intenções (`v2/intents.ts`).** Cada jogador tem uma intenção a cada segundo, gravada no byte de intenção do trajeto:
  - com a bola no time: apoio, amplitude, infiltração, ataque à área, recuar para receber, ultrapassagem, oferecer-se (zagueiro na
    saída);
  - sem a bola: manter a linha, bloco, marcação, pressão, cobertura, recomposição;
  - outros: goleiro, com a bola, correndo para a bola.
  - **Corridas da função** (`runKind`, tirado de `role.fx`): o atacante de profundidade ataca as costas da linha, o falso 9 e o
    meia que recua vêm buscar, o lateral ofensivo ultrapassa, o meia que chega na área entra atrasado. Cada jogador faz a sua corrida
    em janelas de `runLen` (3 s) a cada `runCycle` (20 s), com fases diferentes, e só quando a bola está na zona certa. Força:
    `runBehind` 1, `runDrop`, `runOverlap` e `runLate` 0,5 (com 1, o equilíbrio entre formações ia a 0,43).
- **Bola parada.** A espera da cobrança (o time andando até as posições) agora acontece antes do chute: pênalti 55 s, escanteio
  28–30 s, falta direta 35 s, falta 19–29 s, lateral 9–17 s, tiro de meta 18–28 s.
- **Pressão (`pressNear` 0,03).** O peso do marcador colado no passe cresce 0,03 por nível de pressão acima de 3 (e cai abaixo):
  quem pressiona chega com mais força. Sem isso, a cinemática nova fazia a pressão alta tirar só 1,3 ponto da precisão do adversário
  (teste: > 1,5); com ele, 2,2.
- **Constantes alteradas:**

  | Constante | Etapa 1 | Agora | Motivo |
  |---|---|---|---|
  | `passT` | 4,4 | 4,6 | o portador conduz em vez de parar; ações por jogo na faixa |
  | `home` | 1,06 | 1,05 | vitória do visitante na faixa |
  | `recycle` | 0,14 | 0,17 | o zagueiro com 12+ passes |
  | `tackleTry` | — | 0,62 | desarmes por jogo ≤ 28 |
  | `foul` | — | 0,18 | amarelos ≥ 3 |
  | `shotCost` | — | 0,05 | gols na faixa com a condução |
  | `finBase` (novo) | fixo no código | 0,5 | xG próximo dos gols |
  | `cutCorner` (novo) | 0,42 | 0,48 | escanteios por time na faixa |
  | `wander` / `wanderDef` | — | 2,2 / 1,2 | oscilação de posição |

- **Resultado (2000 jogos, 1680 por formação):** gols 2,62 (xG 2,59); mandante / empate / visitante 43,8 / 27,8 / 28,4 %;
  0x0 9,2 %; amarelos 3,21; finalizações 12,2 por time (4,7 no gol); 423 passes, 83 % certos; 34 ms por partida. Todas as metas no
  verde, **menos o equilíbrio entre formações: 0,24 (meta ≤ 0,20; Etapa 1: 0,13)**.

  | Formação | Pontos/jogo | Gols pró | Gols contra |
  |---|---|---|---|
  | 3-5-2 | 1,46 | 1,37 | 1,23 |
  | 4-3-3 | 1,40 | 1,37 | 1,29 |
  | 3-4-3 | 1,40 | 1,43 | 1,36 |
  | 5-3-2 | 1,38 | 1,24 | 1,20 |
  | 4-2-3-1 | 1,34 | 1,32 | 1,36 |
  | 4-1-4-1 | 1,32 | 1,22 | 1,25 |
  | 4-4-2 | 1,22 | 1,34 | 1,55 |

  O 4-4-2 sofre gols demais. Testado sem resolver: tirar ou reduzir cada corrida da função, trote defensivo mais rápido, menos
  oscilação defensiva, recuo do atacante e dupla de volantes mais recuada. Sem a entrada atrasada do meia (`runLate` 0) o equilíbrio
  fica em 0,17–0,18, mas a função perde a corrida; ficou como está. Erro-padrão ±0,03 por formação.

(Valores abaixo: v0.11.1.)

| Meta | v2 | v1 | Faixa |
|---|---|---|---|
| Gols por jogo | 2,78 | 2,72 | 2,50–2,90 |
| xG − gols | 0,10 | 0,00 | ≤ 0,15 |
| Mandante / empate / visitante | 43,1 / 29,4 / 27,5 % | 45 / 24 / 31 % | 43–48 / 23–29 / 27–32 % |
| 0x0 | 8,9 % | 6,7 % | 6–10 % |
| Amarelos / vermelhos | 3,23 / 0,11 | 3,24 / 0,15 | 3–4,5 / 0,05–0,15 |
| Finalizações / no gol por time | 12,3 / 4,6 | 12,8 / 4,8 | 10–15 / 3,5–5,5 |
| Passes por time / certos | 492 / 82 % | 429 / 84 % | 380–560 / 76–86 % |
| Faltas / escanteios / impedimentos por time | 10,2 / 5,2 / 1,7 | 11,3 / 5,4 / 2,0 | 9–15 / 4–6,2 / 1,2–2,8 |
| Determinismo | 20/20 | 20/20 | 20/20 |
| Equilíbrio entre formações (maior − menor pontos/jogo) | 0,11 com 1680 jogos por formação (0,21 com 420) | 0,15 | ≤ 0,20 |

Valores da v0.11.1, depois da saída de bola por trás (acima).

**Duas metas aparecem [FORA] por pouco na bateria padrão. As duas estão dentro do ruído:**
- **Empate: 29,4 %, meta até 29 %.** O erro-padrão é ±1,0 ponto. Com outra semente e 4000 jogos (`seed=outra`), deu 44,9 / 27,6 /
  27,5 %, tudo na faixa.
- **Equilíbrio entre formações: 0,21 com 420 jogos por formação.** Com 7 formações e ±0,06 em cada uma, só o ruído já dá perto de
  0,2. Com 1680 jogos por formação (`perFormation=1680`, ±0,03) deu 0,11:

  | Formação | Pontos/jogo |
  |---|---|
  | 4-4-2 | 1,43 |
  | 4-3-3 | 1,41 |
  | 3-5-2 | 1,36 |
  | 4-1-4-1 | 1,35 |
  | 3-4-3 | 1,33 |
  | 4-2-3-1 | 1,33 |
  | 5-3-2 | 1,32 |

(v0.11.0: gols 2,90, 45 / 27 / 28 %, 509 passes com 79 % certos, faltas 12,0, equilíbrio 0,11. v0.10.0: gols 2,86, equilíbrio 0,12.)

**Histórico do ajuste:**
- **v0.11.1, saída de bola por trás.** A análise pós-jogo mostrou que o zagueiro dava cerca de 6 passes por jogo (real: 50 a 70) e o centroavante cerca de 75 (real: cerca de 20).
  - **Causa.** Todo passe acertava cerca de 80 %, inclusive o passe livre para trás, e o avanço dominava a utilidade. Com `beta` 300, o passe para trás quase nunca era escolhido.
  - **Ajuste.** Entraram `recycle` 0,08, `recZone` 50, `backSafe` 0,5, `cbGap` 8 e `DEF_DEPTH` do atacante 30 (detalhes em Modelo).
  - **Recalibração:**

    | Constante | Antes | Agora |
    |---|---|---|
    | `val` | 1,0 | 1,3 |
    | `prog` | 0,2 | 0,22 |
    | `shot` | 1,65 | 2,0 |
    | `shotCost` | 0,045 | 0,038 |
    | `passT` | 3,4 s | 3,7 s |
    | `home` | 1,08 | 1,097 |

  - **O que não funcionou:**
    - O bônus em todas as opções de recuo, ou com o portador até 60 m: o 5-3-2 caiu para 0,74 a 1,08 ponto/jogo, e os gols para 2,0.
    - A paciência mudar com a mentalidade (a ofensiva girando menos): a defensiva caiu 0,20 ponto/jogo contra a equilibrada.
  - **Resultado (titulares com 80 min ou mais, 200 jogos):**

    | Posição | Antes | Agora |
    |---|---|---|
    | Zagueiro | 6 | 16 |
    | Volante | 26 | 25 |
    | Lateral | 30 | 38 |
    | Meia | 88–95 | 77–82 |
    | Centroavante | 75 | 54 |

    Ainda longe do real no zagueiro, e o meio-campo continua concentrando a bola (ver `docs/MATCH_STATS.md`, achado 2).
  - **Teste:** `match-engine.test.ts` — "mentalidade ofensiva cede mais" passou a medir o xG cedido, não o número de chutes. O bloco baixo da defensiva cede muitos chutes de longe e bloqueados (15,8 contra 15,0 da ofensiva), mas sofre menos gols (1,47 contra 2,27).
- **v0.11.0, lados do visitante.**
  - A largura da âncora (0 = esquerda de quem ataca) virava o mesmo `y` do campo para os dois times. O visitante, que ataca para
    o outro lado, jogava com os lados trocados: o ponta-esquerda pela direita, de frente para o lateral-esquerdo do mandante.
  - O defeito foi descoberto pelo mapa de calor da análise pós-jogo (`docs/MATCH_STATS.md`).
  - Corrigido em `shape()` com o sinal `sy`; há teste em `match-analysis.test.ts`.
- Uma tentativa de equilibrar as formações com DM mais recuado e AM mais perto da linha (5 e 13) piorou a mentalidade defensiva: −0,26 ponto/jogo contra a equilibrada. Foi desfeita, e os valores voltaram a 7 e 16.
- O que equilibrou as formações foi `loneRun`, com o movimento próprio (`wander` 3, `support` 0,05). Para manter o mando de campo na faixa, `home` passou de 1,065 para 1,08. Para conter a maior goleada em jogos muito desiguais (máximo de 9 de saldo), `leadEase` passou de 0,72 para 0,62.
- **Atenção:** o equilíbrio entre formações é sensível a mudanças pequenas na dinâmica. Recalcular a oscilação só uma vez por segundo de jogo, em vez de continuamente, levou o equilíbrio para 0,35. Depois de qualquer mudança no motor, rode a calibração completa com formações.

**Desempenho:** cerca de 25 ms por partida, contra 4,6 ms da v1, porque recalcular a forma do time a cada ação é o maior custo. No jogo, só as competições do usuário rodam na v2, e `npm run bench` dá: avançar 1 dia 336 ms, 7 dias 3,5 s, próxima rodada 598 ms. Com a v1 em tudo: 361 ms, 3,5 s e 744 ms.

## Testes
- **v0.12, Etapa 1:**
  - o trajeto v2 tem um quadro por segundo (nunca mais de 1 s sem quadro), estado da bola coerente e destinatário em campo;
  - ninguém se teletransporta entre quadros, bola parada e gol incluídos;
  - a bola voa em linha reta no tempo de voo e chega a quem estava na mira;
  - a cena v2 é linear.
  - Mutação, 8 de 8 pegas: tempo de voo errado; passe que teletransporta a bola; escanteio e volta do gol sem andar; segundo
    decodificado errado; passos fora do segundo inteiro; destinatário errado no quadro; quem recebe não corre para a bola.
- **`src/tests/match-engine-v2.test.ts`** (7 testes até a v0.11.1):
  - determinismo, e o trajeto não muda o jogo;
  - o trajeto decodifica dentro do campo e na ordem do relógio;
  - a interpolação da cena;
  - tática, função e formação valem só a partir do minuto escolhido e recusam entradas inválidas;
  - a IA só ataca quando está perdendo, e a partir dos 75'.
- **Mutação, 5 de 5 pegas:**
  - intervenção aplicada um minuto atrasada;
  - função sem validar a posição;
  - coordenadas sem o meio metro;
  - jogador que sai continua desenhado;
  - segundos decodificados errados.
- **Suítes que já existiam** (`match-engine`, `engine-balance`, `coach`, `tactics`) rodam com a v2 como padrão.
  - O teste do treinador (conhecimento tático melhora o saldo de xG) passou de 300 para 1.200 jogos. Na v2 cada jogo diverge logo nos primeiros lances, e o efeito de +2,5% de força só aparece numa amostra grande: +0,08 de saldo de xG por jogo em 1.500 jogos.
- **`match-persistence.test.ts`** confere que a competição do usuário grava `engine: 'v2'` e que as outras gravam `'v1'` (mutação “tudo na v2” pega).
