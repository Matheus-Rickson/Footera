/**
 * Narração do minimapa (v0.12, Etapa C): uma frase por ação, montada só com o que o motor gravou no trajeto (tipo do quadro, quem
 * está com a bola, a quem o passe se destina, bola alta ou rasteira, onde a bola está). Puro, sem DOM: usado pela tela e pelos testes.
 */
import type { TrackFrame } from './track.ts';

export interface Narration {
  text: string;
  /** cor da faixa: o time com a bola, ou 'goal' no gol (null = ninguém) */
  tone: 0 | 1 | 'goal' | null;
  /** jogadores do lance (time, índice no trajeto), para a etiqueta de nome junto deles */
  who: Array<[0 | 1, number]>;
}

type NameOf = (team: 0 | 1, idx: number) => string;

/** quem fica com a bola depois do quadro \`i\` (desarme, interceptação): o primeiro quadro seguinte com dono */
const nextHolder = (frames: TrackFrame[], i: number): [0 | 1, number] | null => {
  for (let j = i + 1; j < Math.min(frames.length, i + 8); j++) {
    const f = frames[j]!;
    if (f.poss !== null && f.holder !== null && f.state === 'feet') return [f.poss, f.holder];
  }
  return null;
};

const isCorner = (f: TrackFrame) => (f.ball.x < 1.5 || f.ball.x > 103.5) && (f.ball.y < 1.5 || f.ball.y > 66.5);
const isPenalty = (f: TrackFrame) => Math.abs(f.ball.y - 34) < 1 && (Math.abs(f.ball.x - 11) < 1 || Math.abs(f.ball.x - 94) < 1);
const inOwnSix = (f: TrackFrame) => Math.abs(f.ball.y - 34) < 10 && (f.ball.x < 7 || f.ball.x > 98);
const onTouchline = (f: TrackFrame) => f.ball.y < 1 || f.ball.y > 67;

/**
 * Frase do lance do quadro \`i\` (o último lance já alcançado na tela). Para o quadro de movimento entre lances, narra a situação:
 * com a bola no pé no terço final, "Agora é com Fulano…"; senão, quem conduz.
 */
export function narrate(frames: TrackFrame[], i: number, name: NameOf): Narration | null {
  const f = frames[i];
  if (!f) return null;
  const p = f.poss, h = f.holder;
  const me: Array<[0 | 1, number]> = p !== null && h !== null ? [[p, h]] : [];
  const nm = (t: 0 | 1 | null, k: number | null | undefined) => (t !== null && k !== null && k !== undefined ? name(t, k) : '');
  const holderName = nm(p, h);
  const tgt = p !== null && f.target !== null && f.target !== undefined ? ([p, f.target] as [0 | 1, number]) : null;
  switch (f.kind) {
    case 'pass': {
      if (!holderName) return null;
      const lofted = (f.peak ?? 0) > 0;
      if (tgt) return { text: lofted ? `${holderName} lança ${name(tgt[0], tgt[1])}` : `${holderName} toca para ${name(tgt[0], tgt[1])}`, tone: p, who: [...me, tgt] };
      return { text: `${holderName} passa`, tone: p, who: me };
    }
    case 'receive': return holderName ? { text: `${holderName} domina`, tone: p, who: me } : null;
    case 'carry': return holderName ? { text: `${holderName} avança com a bola`, tone: p, who: me } : null;
    case 'dribble': return holderName ? { text: `${holderName} parte para o drible`, tone: p, who: me } : null;
    case 'cross': {
      if (tgt && holderName) return { text: `${holderName} cruza procurando ${name(tgt[0], tgt[1])}`, tone: p, who: [...me, tgt] };
      return holderName ? { text: `${holderName} cruza na área`, tone: p, who: me } : { text: 'Cruzamento na área', tone: p, who: [] };
    }
    case 'shot': return holderName ? { text: `${holderName} finaliza!`, tone: p, who: me } : { text: 'Finalização!', tone: p, who: [] };
    case 'save': {
      const w = nextHolder(frames, i);
      return { text: w ? `Defesa de ${name(w[0], w[1])}!` : 'O goleiro defende!', tone: w ? w[0] : null, who: w ? [w] : [] };
    }
    case 'goal': return { text: 'GOOOL!', tone: 'goal', who: [] };
    case 'rebound': return { text: 'A bola sobra na área…', tone: null, who: [] };
    case 'tackle': case 'interception': {
      const w = nextHolder(frames, i);
      if (!w) return { text: f.kind === 'tackle' ? 'Desarme' : 'Passe cortado', tone: null, who: [] };
      return { text: f.kind === 'tackle' ? `${name(w[0], w[1])} desarma` : `${name(w[0], w[1])} corta o passe`, tone: w[0], who: [w] };
    }
    case 'clearance': return holderName ? { text: `${holderName} afasta`, tone: p, who: me } : { text: 'Bola afastada', tone: null, who: [] };
    case 'foul': return { text: 'Falta', tone: null, who: [] };
    case 'out': return { text: 'A bola sai', tone: null, who: [] };
    case 'restart': {
      const what = isCorner(f) ? 'Escanteio' : isPenalty(f) ? 'Pênalti' : inOwnSix(f) ? 'Tiro de meta' : onTouchline(f) ? 'Lateral' : Math.abs(f.ball.x - 52.5) < 1 && Math.abs(f.ball.y - 34) < 1 ? 'Saída de bola' : 'Cobrança de falta';
      return { text: holderName ? `${what}: ${holderName} na bola` : what, tone: p, who: me };
    }
    case 'move': {
      if (!holderName || f.state !== 'feet') return null;
      const att = p === 0 ? f.ball.x > 70 : f.ball.x < 35;
      return { text: att ? `Agora é com ${holderName}…` : `${holderName} conduz`, tone: p, who: me };
    }
  }
  return null;
}
