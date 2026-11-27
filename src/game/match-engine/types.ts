import type { Attributes, Position } from '../../shared/types.ts';
import type { TalkTone } from './teamTalk.ts';
import type { CoachAttributes } from '../../shared/coachAttributes.ts';

export interface MatchPlayer {
  id: string; name: string; position: Position; secondaryPositions: Position[];
  attributes: Attributes;
  /** 0..100 (prontidão física no início da partida) */
  condition: number; morale: number; form: number;
  /** ritmo de jogo 0..100 (v0.8.12); ausente = 100 */ sharpness?: number;
  /** domínio aprendido de cada função (id → 0–100); ausente = domínio inicial pelo perfil */ roleFamiliarity?: Record<string, number>;
}

export type Mentality = 'defensive' | 'balanced' | 'attacking';
export type BuildUp = 'short' | 'mixed' | 'long';
export interface TeamTactics {
  mentality: Mentality;
  tempo: number; width: number; defensiveLine: number; pressing: number; // 1..5
  buildUp: BuildUp;
}

export interface LineupSlot { slot: Position; x: number; y: number; player: MatchPlayer; /** função escolhida para a vaga (ausente = a melhor para o jogador) */ role?: string }

export interface TeamSheet {
  clubId: string; name: string; formation: string;
  lineup: LineupSlot[]; bench: MatchPlayer[];
  tactics: TeamTactics;
  /** 0.95..1.03 — entrosamento (estabilidade da escalação). */
  cohesion: number;
  /** atributos do treinador (só o time do usuário; ausente = sem efeito, como a IA) */
  coach?: Partial<CoachAttributes>;
}

export interface MatchConditions { weather: 'clear' | 'rain' | 'heat' | 'cold'; pitch: 'good' | 'poor' }
export interface MatchOptions {
  seed: string; knockout?: boolean; neutral?: boolean; conditions?: MatchConditions;
  /**
   * Como o confronto se decide no empate (copas). Ausente com `knockout` = prorrogação e pênaltis (regra antiga do motor).
   * Com `decider`, a partida é de mata-mata mesmo sem `knockout`.
   */
  decider?: MatchDecider;
  /** registra a linha do tempo minuto a minuto (só observa: não muda nenhum sorteio nem o resultado) */ timeline?: boolean;
  /**
   * Partida acompanhada pelo técnico: até o minuto registrado `until` (índice da linha do tempo, exclusivo) o time `team`
   * não faz substituições automáticas (nem por lesão) — quem decide é o técnico, pelas intervenções. Depois, o auxiliar assume.
   */
  control?: { team: 0 | 1; until: number };
  /** decisões do técnico, aplicadas no início do minuto registrado `tick` (o que veio antes não muda) */
  interventions?: Intervention[];
  /** versão do motor (ausente = `DEFAULT_ENGINE`): 'v1' estatística por fases; 'v2' lance a lance no campo (docs/MATCH_ENGINE_V2.md) */
  engine?: EngineVersion;
  /** só v2: grava o trajeto da bola e dos 22 jogadores (`MatchOutcome.track`) para o campo ao vivo; só observa */
  track?: boolean;
  /** só v2: grava a análise da partida (`MatchOutcome.detail`: mapa de calor, passes, ações defensivas, momentum); só observa */
  detail?: boolean;
}
export type EngineVersion = 'v1' | 'v2';

/**
 * Regra de desempate de uma partida de copa (por competição e por fase; ver docs/COPAS_NACIONAIS.md).
 * - Jogo único: `extraTime` (2×15) e/ou `penalties`; os dois falsos = o empate fica (não use num jogo que precisa de vencedor).
 * - Jogo de ida de um confronto de ida e volta: não passe `decider` (o empate é resultado válido).
 * - Jogo de volta: `firstLeg` = placar da ida do ponto de vista dos times DESTA partida ([gols do mandante de hoje, gols do visitante de hoje]);
 *   o vencedor sai do agregado (sem gol fora de casa); empatado o agregado, prorrogação e/ou pênaltis conforme a regra.
 */
export interface MatchDecider {
  extraTime: boolean;
  penalties: boolean;
  firstLeg?: [number, number];
  /** 6ª substituição permitida na prorrogação (Croácia, qualificação da FA Cup); ausente = continua o limite de 5 */
  extraTimeSub?: boolean;
}

export type Intervention =
  | { tick: number; kind: 'sub'; team: 0 | 1; out: string; in: string; /** posição de quem entra (padrão: a de quem sai) */ slot?: Position;
      /** reorganiza o time na formação que melhor encaixa quem entra (sugestão do auxiliar) */ reshape?: boolean; /** função de quem entra */ role?: string }
  | { tick: number; kind: 'talk'; team: 0 | 1; tone: TalkTone }
  /** só v2: muda a tática (mentalidade, ritmo, largura, linha, pressão e saída de bola) */
  | { tick: number; kind: 'tactics'; team: 0 | 1; settings: TeamTactics }
  /** só v2: troca a função de um jogador em campo (a função precisa servir para a posição dele) */
  | { tick: number; kind: 'role'; team: 0 | 1; playerId: string; role: string }
  /** só v2: muda a formação; quem já tem lugar fica, os demais vão para as vagas que menos custam */
  | { tick: number; kind: 'formation'; team: 0 | 1; formation: string };

/** Ordem dos números em `MatchTick.s` (estatísticas acumuladas da equipe; xg em centésimos). */
export const TICK_STATS = ['shots', 'shotsOnTarget', 'xg', 'corners', 'fouls', 'yellowCards', 'redCards', 'offsides', 'passes', 'passesCompleted', 'tackles', 'interceptions', 'saves'] as const;
/**
 * Foto do fim de um minuto de jogo. `ev` = quantos eventos já tinham acontecido; `held` = fases de posse acumuladas;
 * `p[time]` = [nota×10, condição×10] de cada jogador, na ordem de entrada em campo da equipe (a mesma ordem de `players`).
 */
export interface MatchTick { minute: number; label: string; ev: number; held: [number, number]; s: [number[], number[]]; p: [number[], number[]] }

export type EventType =
  | 'goal' | 'shot' | 'corner' | 'foul' | 'yellow_card' | 'red_card' | 'offside' | 'penalty_awarded'
  | 'substitution' | 'injury' | 'period_end' | 'shootout_kick' | 'team_talk' | 'formation_change'
  /** só v2: mudança de tática (detail = mentalidade nova; `by` = técnico ou IA) e de função (player, detail = id da função) */
  | 'tactics_change' | 'role_change';
export type ChanceType = 'buildup' | 'cross' | 'long' | 'counter' | 'corner' | 'freekick' | 'penalty';
export type ShotOutcome = 'goal' | 'saved' | 'off_target' | 'blocked' | 'post';

export interface MatchEvent {
  i: number;
  /** minuto absoluto (1..90, 91..120 na prorrogação). */
  minute: number;
  /** rótulo exibido, ex.: "45+2'" */
  label: string;
  type: EventType;
  /** 0 = mandante, 1 = visitante */
  team: 0 | 1;
  player?: string;
  player2?: string; // assistente / quem sai / vítima da falta / goleiro
  chance?: ChanceType;
  outcome?: ShotOutcome;
  xg?: number;
  detail?: string; // 'halftime' | 'fulltime' | 'extra1' | 'extra2' | 'second_yellow' | lesão: dias etc.
  days?: number;
  scored?: boolean; // shootout
  /** mudança de formação: nova função e lugar de cada jogador em campo (só exibição do lugar; a função muda o jogo) */
  moves?: Array<{ id: string; slot: Position; x: number; y: number }>;
  /** só v2: onde o lance aconteceu, em metros (x 0–105 no sentido do mandante, y 0–68) */
  x?: number; y?: number;
  /** só v2, mudança de tática: a tática nova */ tactics?: TeamTactics;
}

export interface TeamStats {
  possession: number; shots: number; shotsOnTarget: number; shotsBlocked: number; chancesCreated: number; xg: number;
  corners: number; fouls: number; yellowCards: number; redCards: number; offsides: number;
  passes: number; passesCompleted: number; tackles: number; interceptions: number; saves: number;
}

export interface PlayerReport {
  id: string; name: string; team: 0 | 1; slot: Position; position: Position;
  starter: boolean; minutes: number; subbedInAt: number | null; subbedOutAt: number | null;
  rating: number;
  goals: number; assists: number; shots: number; shotsOnTarget: number; passes: number; passesCompleted: number;
  keyPasses: number; tackles: number; interceptions: number; fouls: number; yellow: number; red: number;
  saves: number; goalsConceded: number; xg: number; injuredDays: number;
  /** fadiga acumulada no jogo (sem a inicial); define a condição pós-jogo (`conditionAfter`) */ fatigue: number;
  /** função exercida (a última, se mudou durante o jogo) */ role?: string;
}

export interface MatchOutcome {
  seed: string;
  homeGoals: number; awayGoals: number;
  /** como o vencedor saiu: no tempo normal (ou no agregado), na prorrogação ou nos pênaltis */
  decidedIn: 'regular' | 'extra_time' | 'penalties';
  /** agregado do confronto (jogo de volta): [mandante de hoje, visitante de hoje], prorrogação incluída */
  aggregate: [number, number] | null;
  shootout: { home: number; away: number } | null;
  winner: 0 | 1 | null;
  events: MatchEvent[];
  stats: [TeamStats, TeamStats];
  players: PlayerReport[];
  lineups: Array<{ clubId: string; name: string; formation: string; slots: Array<{ slot: Position; x: number; y: number; playerId: string }> }>;
  conditions: MatchConditions;
  duration: number;
  manOfTheMatch: string | null;
  timeline: MatchTick[] | null;
  /** variação de moral causada pela conversa no vestiário (só durante esta partida; jogadores relacionados: em campo e no banco) */
  moraleDelta: Record<string, number>;
  /** trocas que o auxiliar sugere ao técnico (só para o time sob controle): no minuto registrado `tick`, com o motivo */
  suggestions: SubSuggestion[];
  /** versão do motor que jogou a partida */
  engine: EngineVersion;
  /** só v2 com `track`: trajeto da bola e dos jogadores (null nos demais) */
  track: MatchTrack | null;
  /** só v2 com `detail`: análise da partida para as estatísticas pós-jogo (null nos demais) */
  detail: MatchDetail | null;
}

/** Grade do mapa de calor: o campo inteiro (105 × 68) em células de 5 × ~4,9 m, no sentido do mandante. */
export const HEAT_W = 21;
export const HEAT_H = 14;
/** bits de `flags` de cada passe gravado */
export const PASS_OK = 1, PASS_CROSS = 2, PASS_KEY = 4, PASS_LONG = 8;
/** tipo de cada ação defensiva gravada */
export const DEF_KIND = ['tackle', 'interception', 'clearance', 'foul', 'recovery'] as const;
export type DefKind = (typeof DEF_KIND)[number];

/**
 * Análise de uma partida (v2), base das estatísticas pós-jogo. Coordenadas em meio metro (x 0–210, y 0–136), no sentido do mandante.
 * - `heat`: base64 de HEAT_W × HEAT_H bytes (linha a linha, y de cima para baixo): tempo em campo em cada célula, 255 = a célula mais
 *   frequentada pelo jogador (escala própria de cada um).
 * - `passes`: base64 de 5 bytes por passe — x e y de origem, x e y de destino (ou de onde a bola parou), `flags` (PASS_*).
 * - `def`: base64 de 3 bytes por ação defensiva — índice em DEF_KIND, x, y.
 */
export interface PlayerDetail {
  heat: string; passes: string; def: string;
  touches: number; dribbles: number; dribblesWon: number;
  duelsWon: number; duelsLost: number; aerialWon: number; aerialLost: number;
  /** posses perdidas (passe errado, desarmado, drible que não passou) */ lost: number;
  /** bolas recuperadas (sobras e disputas que viraram a posse) */ recoveries: number;
  /** segundos em campo (soma das amostras do mapa de calor) */ seconds: number;
}
export interface MatchDetail {
  v: 1;
  players: Record<string, PlayerDetail>;
  /** pressão ofensiva de cada time em cada minuto registrado (índice da linha do tempo): segundos com a bola no campo de ataque, mais o xG */
  momentum: Array<[number, number]>;
  /** segundos com a bola de cada time em cada terço, do ponto de vista dele: [defesa, meio, ataque] */
  territory: [[number, number, number], [number, number, number]];
  /** onde a bola esteve com cada time (v0.11.1): grade HEAT_W × HEAT_H no sentido do mandante, em bytes (base64), com a mesma escala
   * nos dois times (255 = a célula mais usada por qualquer um deles). Ausente nas partidas gravadas antes. */
  ball?: [string, string];
}

/**
 * Trajeto da partida (motor v2). `ids[time]` = jogadores na ordem em que entraram (índice usado nos quadros). `data` = base64 de bytes.
 * Coordenadas em meio metro (x 0–210, y 0–136), no sentido do mandante.
 *
 * v2 (v0.12): um quadro a cada segundo de jogo e mais um em cada lance. Cabeçalho de `TRACK_HEAD2` bytes — minuto registrado (2 bytes),
 * segundo×100 (2 bytes), tipo do quadro, time com a bola (0, 1; 2 = ninguém), índice de quem está com ela (255 = ninguém), bola x e y, estado da
 * bola (`BALL_STATE`), índice do companheiro a quem o passe se destina (255 = nenhum), destino da bola em voo x e y (255 = parada), altura máxima da bola alta (× 8; 0 = rasteira) e progresso do voo
 * (0–250; 255 = sem voo alto) — e
 * depois, para cada time, `TRACK_SLOTS` trios (x, y, intenção; 255 = fora de campo / sem intenção).
 *
 * v1 (até a v0.11.1): um quadro por ação, cabeçalho de `TRACK_HEAD` bytes (só até bola x e y) e pares (x, y). Ainda decodificado.
 */
export interface MatchTrack { v: 1 | 2; ids: [string[], string[]]; frames: number; data: string }
export const TRACK_HEAD = 8;
export const TRACK_HEAD2 = 15;
export const TRACK_SLOTS = 18;
/** estado da bola no quadro (v2): no pé, passe no ar, chute, sem dono (sobra, afastamento), parada à espera da cobrança */
export const BALL_STATE = ['feet', 'pass', 'shot', 'loose', 'dead'] as const;
export type BallState = (typeof BALL_STATE)[number];
/** tipo do quadro no trajeto (os novos entram no fim: os índices antigos continuam valendo) */
export const TRACK_KIND = ['move', 'pass', 'carry', 'dribble', 'shot', 'cross', 'tackle', 'foul', 'restart', 'goal', 'out', 'save', 'interception', 'clearance', 'receive', 'rebound'] as const;
export type TrackKind = (typeof TRACK_KIND)[number];

export interface SubSuggestion {
  tick: number; team: 0 | 1; out: string; in: string; slot: Position;
  kind: 'injury' | 'goalkeeper' | 'chase' | 'protect' | 'fresh'; reason: string;
  /** quando quem entra é de outra posição: a formação que o auxiliar propõe e quem muda de função */
  reshape: { from: string; to: string; changes: Array<{ id: string; from: Position; to: Position }> } | null;
}
