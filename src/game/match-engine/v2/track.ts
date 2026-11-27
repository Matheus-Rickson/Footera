/**
 * Leitura do trajeto (`MatchTrack`) gravado pelo motor v2. Puro (sem DOM): usado pelo mapa ao vivo e pelos testes.
 * Coordenadas devolvidas em metros (campo 105 × 68), no sentido do mandante (x = 0 é o gol do mandante).
 */
import { BALL_STATE, TRACK_HEAD, TRACK_HEAD2, TRACK_KIND, TRACK_SLOTS, type BallState, type MatchTrack, type TrackKind } from '../types.ts';
import { fromBase64, type P } from './pitch.ts';

export interface TrackFrame {
  /** minuto registrado (o mesmo índice da linha do tempo: o quadro pertence a `timeline[tick]`) */ tick: number;
  /** segundo dentro do minuto (0–63,75) */ sec: number;
  kind: TrackKind;
  /** time com a bola (null = bola sem dono) e o índice dele em `ids[time]` */ poss: 0 | 1 | null; holder: number | null;
  ball: P;
  /** posição de cada jogador, pelo índice em `ids[time]` (null = fora de campo) */ pos: [Array<P | null>, Array<P | null>];
  /** só trajeto v2 (ausentes no v1): estado da bola, a quem o passe se destina (índice no time `poss`), para onde a bola voa e a
   * intenção de cada jogador (código; null = sem intenção gravada) */
  state?: BallState; target?: number | null; dest?: P | null; intent?: [Array<number | null>, Array<number | null>];
  /** bola alta (v2): altura máxima do voo (m; 0 = rasteira) e o progresso do voo neste quadro (0–1; null = sem voo alto) */
  peak?: number; flight?: number | null;
}

/** tamanho de um quadro em bytes, por versão do trajeto */
export const FRAME_SIZE = TRACK_HEAD + 4 * TRACK_SLOTS;
export const FRAME_SIZE2 = TRACK_HEAD2 + 6 * TRACK_SLOTS;

export function decodeTrack(track: MatchTrack): TrackFrame[] {
  const b = fromBase64(track.data);
  const v2 = track.v === 2;
  const size = v2 ? FRAME_SIZE2 : FRAME_SIZE, head = v2 ? TRACK_HEAD2 : TRACK_HEAD, per = v2 ? 3 : 2;
  const n = Math.min(track.frames, Math.floor(b.length / size));
  const out: TrackFrame[] = [];
  for (let f = 0; f < n; f++) {
    const o = f * size;
    // v2: o segundo ocupa 2 bytes (centésimos) e o resto do cabeçalho anda uma casa
    const sh = v2 ? 1 : 0;
    const poss = b[o + 4 + sh]!;
    const pos: [Array<P | null>, Array<P | null>] = [[], []];
    const intent: [Array<number | null>, Array<number | null>] = [[], []];
    for (const t of [0, 1] as const) {
      for (let s = 0; s < TRACK_SLOTS; s++) {
        const k = o + head + (t * TRACK_SLOTS + s) * per;
        pos[t].push(b[k] === 255 ? null : { x: b[k]! / 2, y: b[k + 1]! / 2 });
        if (v2) intent[t].push(b[k + 2] === 255 ? null : b[k + 2]!);
      }
    }
    const fr: TrackFrame = {
      tick: (b[o]! << 8) | b[o + 1]!, sec: v2 ? ((b[o + 2]! << 8) | b[o + 3]!) / 100 : b[o + 2]! / 4, kind: TRACK_KIND[b[o + 3 + sh]!] ?? 'move',
      poss: poss === 2 ? null : (poss as 0 | 1), holder: b[o + 5 + sh] === 255 ? null : b[o + 5 + sh]!,
      ball: { x: b[o + 6 + sh]! / 2, y: b[o + 7 + sh]! / 2 }, pos,
    };
    if (v2) {
      fr.state = BALL_STATE[b[o + 9]!] ?? 'loose';
      fr.target = b[o + 10] === 255 ? null : b[o + 10]!;
      fr.dest = b[o + 11] === 255 ? null : { x: b[o + 11]! / 2, y: b[o + 12]! / 2 };
      fr.intent = intent;
      fr.peak = b[o + 13]! / 8;
      fr.flight = b[o + 14] === 255 ? null : b[o + 14]! / 250;
    }
    out.push(fr);
  }
  return out;
}

/** quadros agrupados pelo minuto registrado */
export function framesByTick(frames: TrackFrame[]): Map<number, TrackFrame[]> {
  const m = new Map<number, TrackFrame[]>();
  for (const f of frames) { const a = m.get(f.tick); if (a) a.push(f); else m.set(f.tick, [f]); }
  return m;
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerpP = (a: P | null, b: P | null, k: number): P | null => (a && b ? { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) } : b);
/** Catmull-Rom entre p1 e p2 (p0 e p3 são os vizinhos): curva suave que passa pelos quadros, sem quinas a cada lance */
const cr = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
const crP = (p0: P | null, a: P | null, b: P | null, p3: P | null, k: number): P | null => {
  if (!a || !b) return b;
  const q0 = p0 ?? a, q3 = p3 ?? b;
  return { x: Math.max(0, Math.min(105, cr(q0.x, a.x, b.x, q3.x, k))), y: Math.max(0, Math.min(68, cr(q0.y, a.y, b.y, q3.y, k))) };
};

/** Hermite cúbico entre a (tempo ta) e b (tb), com as tangentes pelos vizinhos (diferença dividida pelo tempo): passa pelos quadros e
 * leva a velocidade de um para o outro, sem quina a cada segundo; em movimento uniforme é exatamente a reta */
const hermite = (p0: P | null, t0: number, a: P | null, ta: number, b: P | null, tb: number, p3: P | null, t3: number, k: number): P | null => {
  if (!a || !b) return b;
  const span = tb - ta;
  if (span <= 0) return b;
  // tangente em a: (b − anterior) / (tb − t anterior); em b: (seguinte − a) / (t seguinte − ta); sem vizinho, a reta a→b
  const ma = p0 ? { x: ((b.x - p0.x) / Math.max(1e-6, tb - t0)) * span, y: ((b.y - p0.y) / Math.max(1e-6, tb - t0)) * span } : { x: b.x - a.x, y: b.y - a.y };
  const mb = p3 ? { x: ((p3.x - a.x) / Math.max(1e-6, t3 - ta)) * span, y: ((p3.y - a.y) / Math.max(1e-6, t3 - ta)) * span } : { x: b.x - a.x, y: b.y - a.y };
  const k2 = k * k, k3 = k2 * k, h00 = 2 * k3 - 3 * k2 + 1, h10 = k3 - 2 * k2 + k, h01 = -2 * k3 + 3 * k2, h11 = k3 - k2;
  return {
    x: Math.max(0, Math.min(105, h00 * a.x + h10 * ma.x + h01 * b.x + h11 * mb.x)),
    y: Math.max(0, Math.min(68, h00 * a.y + h10 * ma.y + h01 * b.y + h11 * mb.y)),
  };
};

/**
 * Situação em `sec` segundos dentro do minuto: interpola entre o quadro anterior e o seguinte. No trajeto v2 (um quadro por segundo,
 * posições reais do motor) os jogadores andam por Hermite (passa pelos quadros, sem quina); no v1 (um quadro por ação) numa curva
 * Catmull-Rom com os quadros vizinhos. A bola anda sempre em linha reta (passe, chute); na bola alta, `height` é a altura da
 * parábola naquele instante (m). `prev` é o último quadro do minuto anterior (de onde a cena parte). Devolve o quadro "atual" (o
 * último já alcançado) para o rótulo do lance.
 */
export function sceneAt(frames: TrackFrame[], prev: TrackFrame | null, sec: number): { ball: P; height: number; pos: [Array<P | null>, Array<P | null>]; current: TrackFrame | null; index: number } | null {
  if (!frames.length) return prev ? { ball: prev.ball, height: 0, pos: prev.pos, current: prev, index: -1 } : null;
  let i = -1;
  while (i + 1 < frames.length && frames[i + 1]!.sec <= sec) i++;
  const a = i >= 0 ? frames[i]! : prev, b = frames[i + 1] ?? null;
  if (!a) return { ball: frames[0]!.ball, height: 0, pos: frames[0]!.pos, current: null, index: -1 };
  if (!b) return { ball: a.ball, height: 0, pos: a.pos, current: i >= 0 ? a : prev, index: i };
  const t0 = i >= 0 ? a.sec : 0, span = b.sec - t0;
  const k = span > 0 ? Math.max(0, Math.min(1, (sec - t0) / span)) : 1;
  // vizinhos: o quadro antes de `a` (ou o último do minuto anterior) e o depois de `b`
  const before = i >= 1 ? frames[i - 1]! : i === 0 ? prev : null, after = frames[i + 2] ?? null;
  const dense = b.state !== undefined;
  // (o quadro anterior do minuto passado está 60 s antes na escala deste minuto)
  const tBefore = before ? (i >= 1 ? before.sec : before.sec - 60) : t0, tAfter = after ? after.sec : b.sec;
  const hp = (t: 0 | 1) => b.pos[t].map((p, s) => hermite(before?.pos[t][s] ?? null, tBefore, a.pos[t][s] ?? null, t0, p, b.sec, after?.pos[t][s] ?? null, tAfter, k));
  const pos: [Array<P | null>, Array<P | null>] = dense
    ? [hp(0), hp(1)]
    : [
      b.pos[0].map((p, s) => crP(before?.pos[0][s] ?? null, a.pos[0][s] ?? null, p, after?.pos[0][s] ?? null, k)),
      b.pos[1].map((p, s) => crP(before?.pos[1][s] ?? null, a.pos[1][s] ?? null, p, after?.pos[1][s] ?? null, k)),
    ];
  // bola alta: o progresso do voo é linear no tempo; a altura é a parábola com o pico gravado
  let height = 0;
  if (a.flight !== null && a.flight !== undefined && a.peak) {
    const f1 = b.flight !== null && b.flight !== undefined && b.peak === a.peak ? b.flight : 1;
    const f = lerp(a.flight, Math.max(a.flight, f1), k);
    height = 4 * a.peak * f * (1 - f);
  }
  return { ball: lerpP(a.ball, b.ball, k)!, height, pos, current: i >= 0 ? a : prev, index: i };
}

// ---------- reprodução por destaques ----------
/** ritmo da tela em segundos de jogo por segundo real, na velocidade 1× (medido no vídeo de referência: cerca de 3 s de jogo por segundo
 * no lance; entre os lances, cerca de 20×; a bola parada fora do lance é cortada) */
export const PACE = { live: 3, fast: 20, cut: 60 } as const;
export type PaceKind = keyof typeof PACE;
export interface PlaySeg { s0: number; s1: number; kind: PaceKind }
/** como um minuto registrado é tocado: trechos com o ritmo de cada um e a duração total na velocidade 1× (ms) */
export interface TickPlan { segs: PlaySeg[]; ms: number; highlight: boolean }
/** janela do destaque em volta de cada lance (s antes, s depois) */
export const HIGHLIGHT = { shot: [12, 5], danger: [4, 3], setPiece: [1, 8], celebrate: 5 } as const;

const tickSpan = (fr: TrackFrame[] | undefined) => Math.max(60, (fr?.at(-1)?.sec ?? 0) + 0.5);
const isCorner = (b: P) => (b.x < 1.5 || b.x > 103.5) && (b.y < 1.5 || b.y > 66.5);
const isPenaltySpot = (b: P) => Math.abs(b.y - 34) < 1 && (Math.abs(b.x - 11) < 1 || Math.abs(b.x - 94) < 1);
/** bola no pé no terço final de quem ataca (o mandante ataca para x = 105) */
const danger = (f: TrackFrame) => f.state === 'feet' && f.poss !== null && (f.poss === 0 ? f.ball.x > 70 : f.ball.x < 35);

/**
 * Plano de reprodução de cada minuto registrado (0 até `last`), só com o que o motor gravou:
 * - **lance ao vivo** (`live`): de 12 s antes a 5 s depois de cada finalização, gol ou defesa; de 4 s antes a 3 s depois da bola no pé
 *   no terço final; de 1 s antes a 8 s depois de escanteio ou pênalti; e os 5 s de comemoração depois do gol;
 * - **bola parada** (`cut`): a espera da cobrança fora dessas janelas (o tempo morto é cortado);
 * - **o resto** (`fast`): o jogo corre rápido, com o campo andando.
 * As janelas atravessam os minutos (o lance que começa no fim de um minuto e termina no seguinte).
 */
export function playbackPlan(byTick: Map<number, TrackFrame[]>, last: number): TickPlan[] {
  const start: number[] = [];
  let acc = 0;
  for (let t = 0; t <= last; t++) { start.push(acc); acc += tickSpan(byTick.get(t)); }
  const live: Array<[number, number]> = [], celebrate: Array<[number, number]> = [];
  for (let t = 0; t <= last; t++) for (const f of byTick.get(t) ?? []) {
    const at = start[t]! + f.sec;
    if (f.kind === 'shot' || f.kind === 'goal' || f.kind === 'save') live.push([at - HIGHLIGHT.shot[0], at + HIGHLIGHT.shot[1]]);
    else if (f.kind === 'restart' && (isCorner(f.ball) || isPenaltySpot(f.ball))) live.push([at - HIGHLIGHT.setPiece[0], at + HIGHLIGHT.setPiece[1]]);
    else if (danger(f)) live.push([at - HIGHLIGHT.danger[0], at + HIGHLIGHT.danger[1]]);
    if (f.kind === 'goal') celebrate.push([at, at + HIGHLIGHT.celebrate]);
  }
  const inAny = (w: Array<[number, number]>, x: number) => w.some(([a, b]) => x >= a && x < b);
  const out: TickPlan[] = [];
  let lastState: TrackFrame['state'] = undefined;
  for (let t = 0; t <= last; t++) {
    const fr = byTick.get(t) ?? [], span = tickSpan(fr), t0 = start[t]!;
    const cuts = new Set<number>([0, span]);
    // (cortes a menos de 1e-6 s das bordas viram trechos vazios que somem e deixam o minuto sem começar no 0)
    const near = (x: number) => x > 1e-6 && x < span - 1e-6;
    for (const [a, b] of [...live, ...celebrate]) { if (near(a - t0)) cuts.add(a - t0); if (near(b - t0)) cuts.add(b - t0); }
    for (const f of fr) if (f.sec > 0 && f.sec < span) cuts.add(f.sec);
    const xs = [...cuts].sort((a, b) => a - b);
    const segs: PlaySeg[] = [];
    let fi = -1, highlight = false;
    for (let k = 0; k + 1 < xs.length; k++) {
      const s0 = xs[k]!, s1 = xs[k + 1]!, mid = (s0 + s1) / 2;
      if (s1 - s0 < 1e-6) continue;
      while (fi + 1 < fr.length && fr[fi + 1]!.sec <= mid) fi++;
      const state = fi >= 0 ? fr[fi]!.state : lastState;
      const at = t0 + mid;
      const kind: PaceKind = state === 'dead' && !inAny(celebrate, at) ? 'cut' : inAny(live, at) || inAny(celebrate, at) ? 'live' : 'fast';
      if (kind === 'live') highlight = true;
      const prevSeg = segs.at(-1);
      if (prevSeg && prevSeg.kind === kind) prevSeg.s1 = s1; else segs.push({ s0, s1, kind });
    }
    if (fr.length) lastState = fr.at(-1)!.state;
    const ms = segs.reduce((m, g) => m + ((g.s1 - g.s0) / PACE[g.kind]) * 1000, 0);
    out.push({ segs, ms, highlight });
  }
  return out;
}

/** segundo do minuto e ritmo depois de `ms` milissegundos de tela (velocidade 1×) tocando o plano */
export function secAt(plan: TickPlan, ms: number): { sec: number; kind: PaceKind; done: boolean } {
  let left = ms;
  for (const g of plan.segs) {
    const dur = ((g.s1 - g.s0) / PACE[g.kind]) * 1000;
    if (left < dur) return { sec: g.s0 + (left / 1000) * PACE[g.kind], kind: g.kind, done: false };
    left -= dur;
  }
  const lastSeg = plan.segs.at(-1);
  return { sec: lastSeg?.s1 ?? 60, kind: lastSeg?.kind ?? 'fast', done: true };
}
