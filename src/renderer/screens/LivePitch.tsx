import { useEffect, useMemo, useRef, useState } from 'react';
import type { CommentaryLine } from '../../game/match-engine/commentary.ts';
import { sceneAt, secAt, type PaceKind, type TickPlan, type TrackFrame } from '../../game/match-engine/v2/track.ts';
import { narrate, type Narration } from '../../game/match-engine/v2/narrate.ts';
import { INTENT_LABEL } from '../../game/match-engine/v2/intents.ts';
import type { LivePlayer, LiveTick, Side } from '../matchLive.ts';
import { initials } from '../playerUi.tsx';

/**
 * Campo ao vivo. Com o trajeto do motor v2 (`track`), mostra as posições reais dos 22 jogadores e da bola, lance a lance
 * (interpolando entre as ações gravadas). Sem trajeto (motor v1), cai na representação ilustrativa abaixo.
 *
 * Modo ilustrativo: REPRESENTAÇÃO dos lances: o motor simula a partida por lances (quem ataca, finaliza, faz falta),
 * não por coordenadas. Aqui a bola e os jogadores se deslocam conforme os lances reais de cada minuto
 * (gol, finalização, escanteio, falta, impedimento) e a posse de bola registrada naquele minuto.
 * Mandante ataca para a direita. Coordenadas: x 0..100 (comprimento), y 0..64 (largura).
 */
interface Props {
  teams: [LivePlayer[], LivePlayer[]]; names: [string, string];
  tick: LiveTick | null; prevTick: LiveTick | null; tickLines: CommentaryLine[];
  /** duração de um minuto de jogo na tela (ms); null = parado */ tickMs: number | null; finished: boolean;
  /** trajeto do motor v2: quadros por minuto registrado, quem é cada índice e o plano de reprodução de cada minuto (destaques) */
  track?: { byTick: Map<number, TrackFrame[]>; ids: [string[], string[]]; last: number; plan: TickPlan[] } | null;
  /** passo da tela (minutos já mostrados): anima o minuto `step - 1` */ step?: number;
  /** nome de cada jogador (inclusive quem já saiu) */ playerNames?: Map<string, string>;
  /** clique num jogador do seu time (troca de função); `side` = seu time */ onPick?: (id: string) => void; side?: Side;
  /** só com trajeto: tocando ou pausado, velocidade (0,5× a 4×), aviso de fim do minuto (a tela passa ao seguinte) e nome da função */
  playing?: boolean; speed?: number; onDone?: () => void; roleName?: (id: string) => string | null;
}
interface Focus { team: Side; kind: 'goal' | 'shot' | 'corner' | 'offside' | 'foul' | 'play'; strength: number }
interface Pt { x: number; y: number }

const W = 100, H = 64;
/** pseudoaleatório determinístico (mesmo minuto = mesma cena) */
const noise = (...k: number[]) => { let h = 2166136261; for (const v of k) { h ^= Math.floor(v * 1000) | 0; h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; };
const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** x do campo no sentido de ataque do time (0 = próprio gol, 100 = gol adversário) */
const toPitchX = (team: Side, depth: number) => (team === 0 ? depth : W - depth);

function focusOf(lines: CommentaryLine[], tick: LiveTick | null, prev: LiveTick | null, minute: number): Focus {
  const pick = (types: string[]) => [...lines].reverse().find((l) => types.includes(l.type) && l.team !== null);
  const g = pick(['goal']); if (g) return { team: g.team as Side, kind: 'goal', strength: 1 };
  const s = pick(['shot', 'penalty_awarded']); if (s) return { team: s.team as Side, kind: 'shot', strength: 0.9 };
  const c = pick(['corner']); if (c) return { team: c.team as Side, kind: 'corner', strength: 0.85 };
  const o = pick(['offside']); if (o) return { team: o.team as Side, kind: 'offside', strength: 0.7 };
  const f = pick(['foul']); if (f) return { team: (1 - (f.team as number)) as Side, kind: 'foul', strength: 0.45 }; // quem sofreu a falta estava com a bola
  if (tick?.held && prev?.held) {
    const d0 = tick.held[0] - prev.held[0], d1 = tick.held[1] - prev.held[1];
    const team: Side = d0 === d1 ? (noise(minute) < 0.5 ? 0 : 1) : d0 > d1 ? 0 : 1;
    const share = Math.max(d0, d1) / Math.max(1, d0 + d1);
    return { team, kind: 'play', strength: 0.25 + 0.4 * share };
  }
  return { team: noise(minute, 7) < 0.5 ? 0 : 1, kind: 'play', strength: 0.3 };
}

/** três quadros por minuto: saída de bola, progressão e o lance que de fato aconteceu */
function ballPath(f: Focus, minute: number): Pt[] {
  const side = noise(minute, 3) < 0.5 ? 1 : -1;
  const ty = H / 2 + side * (6 + noise(minute, 4) * 18);
  const end: Pt = f.kind === 'goal' ? { x: 99.2, y: H / 2 + (noise(minute, 5) - 0.5) * 5 }
    : f.kind === 'shot' ? { x: 86 + noise(minute, 6) * 7, y: H / 2 + (noise(minute, 8) - 0.5) * 16 }
    : f.kind === 'corner' ? { x: 99, y: side > 0 ? H - 1 : 1 }
    : f.kind === 'offside' ? { x: 76 + noise(minute, 9) * 8, y: ty }
    : f.kind === 'foul' ? { x: 45 + noise(minute, 10) * 25, y: ty }
    : { x: 40 + f.strength * 45 * noise(minute, 11) + 10, y: ty };
  const a: Pt = { x: 30 + noise(minute, 12) * 15, y: H / 2 + (noise(minute, 13) - 0.5) * 30 };
  const b: Pt = { x: (a.x + end.x) / 2 + (noise(minute, 14) - 0.5) * 8, y: (a.y + end.y) / 2 + side * 6 };
  return [a, b, end].map((p) => ({ x: toPitchX(f.team, p.x), y: clampN(p.y, 1, H - 1) }));
}

/** posição de cada jogador: forma do time + deslocamento do bloco em direção à bola + quem disputa a bola */
function layout(players: LivePlayer[], team: Side, ball: Pt | null, attacking: boolean, seed: number): Map<string, Pt> {
  const out = new Map<string, Pt>();
  const ballDepth = ball ? (team === 0 ? ball.x : W - ball.x) : 50;
  for (const p of players) {
    let depth = 4 + p.y * 0.44;
    if (ball) depth += (ballDepth - 50) * 0.42 + (attacking ? 9 : -3);
    if (p.slot === 'GK') depth = clampN(ball ? 3 + Math.max(0, (ballDepth - 30) * 0.12) : 4, 2, 16);
    else depth = clampN(depth, 8, 95);
    let y = 6 + (p.x / 100) * (H - 12);
    if (ball && p.slot !== 'GK') y += (ball.y - y) * 0.16;
    depth += (noise(seed, p.x, p.y) - 0.5) * 3; y += (noise(seed, p.y, p.x, 2) - 0.5) * 3;
    out.set(p.id, { x: toPitchX(team, depth), y: clampN(y, 2, H - 2) });
  }
  if (ball) {
    // os dois mais próximos (um de cada time) vão na bola: quem conduz e quem marca
    const near = [...out.entries()].filter(([id]) => players.find((p) => p.id === id)?.slot !== 'GK')
      .sort((a, b) => Math.hypot(a[1].x - ball.x, a[1].y - ball.y) - Math.hypot(b[1].x - ball.x, b[1].y - ball.y))[0];
    if (near) {
      const [id, pt] = near;
      const k = attacking ? 0.85 : 0.55, off = attacking ? 0 : (team === 0 ? -2.5 : 2.5);
      out.set(id, { x: pt.x + (ball.x + off - pt.x) * k, y: pt.y + (ball.y - pt.y) * k });
    }
  }
  return out;
}

export function LivePitch(props: Props) {
  return props.track ? <TrackPitch {...props} track={props.track} /> : <IllustrativePitch {...props} />;
}

const PW = 105, PH = 68;
const PACE_LABEL: Record<PaceKind, string> = { live: 'Lance ao vivo', fast: 'Acelerado', cut: 'Bola parada' };
/** sobrenome (etiqueta junto do jogador) */
const lastName = (n: string) => { const p = n.trim().split(/\s+/); return p.length > 1 ? p[p.length - 1]! : n; };

/**
 * Posições reais (motor v2), no ritmo de destaques: cada minuto toca o plano de reprodução (`playbackPlan`): o lance perigoso a cerca
 * de 3 s de jogo por segundo, o resto acelerado e a bola parada cortada. É o campo que dita o relógio da tela: quando o minuto termina,
 * avisa (`onDone`) e a partida passa ao minuto seguinte; pausado, para onde está e continua dali.
 */
function TrackPitch({ names, tickLines, finished, track, step = 0, playerNames, onPick, side, playing = false, speed = 1, onDone, roleName }: Props & { track: NonNullable<Props['track']> }) {
  const idx = finished ? track.last : Math.max(0, Math.min(step - 1, track.last));
  const frames = useMemo(() => track.byTick.get(idx) ?? [], [track, idx]);
  const prev = useMemo(() => { for (let k = idx - 1; k >= 0; k--) { const a = track.byTick.get(k); if (a?.length) return a[a.length - 1]!; } return null; }, [track, idx]);
  const plan = track.plan[idx] ?? null;
  const span = plan?.segs.at(-1)?.s1 ?? 60;
  const [sec, setSec] = useState(step === 0 ? 0 : span);
  const [pace, setPace] = useState<PaceKind>('fast');
  const [sel, setSel] = useState<string | null>(null);
  /** tempo de tela já tocado neste minuto (ms na velocidade 1×) */
  const played = useRef(0);
  useEffect(() => { played.current = 0; }, [idx, step]);
  useEffect(() => {
    if (finished) { setSec(span); return; }
    if (step === 0) {
      setSec(0);
      if (!playing) return;
      const t = setTimeout(() => onDone?.(), 900 / speed);
      return () => clearTimeout(t);
    }
    if (!plan) {
      setSec(span);
      if (!playing) return;
      const t = setTimeout(() => onDone?.(), 3000 / speed);
      return () => clearTimeout(t);
    }
    const show = () => { const r = secAt(plan, played.current); setSec(r.sec); setPace(r.kind); return r.done; };
    const done = show();
    if (!playing) return;
    if (done) { onDone?.(); return; }
    let raf = 0, last = performance.now();
    const loop = (now: number) => {
      played.current += (now - last) * speed; last = now;
      if (show()) { onDone?.(); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [idx, step, playing, speed, finished, plan, span, onDone]);

  const scene = sceneAt(frames, step === 0 ? null : prev, sec);
  const who = (id: string | undefined) => (id ? playerNames?.get(id) ?? '' : '');
  const nameAt = (t: 0 | 1, k: number) => who(track.ids[t][k]);
  // narração: o último lance já alcançado; depois de 1,5 s sem lance, a situação do momento ("Agora é com…")
  const nar = useMemo(() => {
    const i = scene?.index ?? -1;
    let ev = -1;
    for (let k = i; k >= 0; k--) if (frames[k]!.kind !== 'move') { ev = k; break; }
    const cur = i >= 0 && ev >= 0 && frames[i]!.sec - frames[ev]!.sec > 1.5 ? narrate(frames, i, nameAt) : null;
    return cur ?? (ev >= 0 ? narrate(frames, ev, nameAt) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene?.index, frames, track, playerNames]);
  const lastNar = useRef<Narration | null>(null);
  useEffect(() => { lastNar.current = null; }, [track]);
  if (nar) lastNar.current = nar;
  const bar = nar ?? lastNar.current;
  const tags = new Set((bar?.who ?? []).map(([t, k]) => track.ids[t][k]));
  if (sel) tags.add(sel);
  const holderId = scene?.current && scene.current.poss !== null && scene.current.holder !== null && scene.current.state === 'feet' ? track.ids[scene.current.poss][scene.current.holder] : undefined;

  const goalLine = !finished && step > 0 ? [...tickLines].reverse().find((l) => l.type === 'goal' && l.team !== null) : undefined;
  const goalAt = frames.findIndex((f) => f.kind === 'goal');
  const showGoal = !!goalLine && (goalAt < 0 || (scene?.index ?? -1) >= goalAt);
  // jogador selecionado: o cartão com a função e a intenção do momento
  const selAt = sel ? ([0, 1] as const).map((t) => [t, track.ids[t].indexOf(sel)] as const).find(([, k]) => k >= 0) : undefined;
  const selIntent = selAt && scene?.current?.intent ? scene.current.intent[selAt[0]][selAt[1]] ?? null : null;
  const ballR = 0.75 + (scene?.height ?? 0) * 0.1;
  const live = !finished && step > 0;

  return (
    <div className="mc-live">
      <svg viewBox={`0 0 ${PW} ${PH}`} className={`mc-live-svg ${live && pace === 'cut' ? 'mc-trk-dim' : ''}`} role="img" aria-label="Partida ao vivo: posições dos jogadores e da bola">
        <rect x="0" y="0" width={PW} height={PH} className="mc-grass" />
        {Array.from({ length: 10 }, (_, i) => <rect key={i} x={i * 10.5} y="0" width="5.25" height={PH} className="mc-stripe" />)}
        <g className="mc-lines">
          <rect x="0.3" y="0.3" width={PW - 0.6} height={PH - 0.6} /><line x1={PW / 2} y1="0.3" x2={PW / 2} y2={PH - 0.3} /><circle cx={PW / 2} cy={PH / 2} r="9.15" />
          <rect x="0.3" y={PH / 2 - 20.16} width="16.2" height="40.32" /><rect x={PW - 16.5} y={PH / 2 - 20.16} width="16.2" height="40.32" />
          <rect x="0.3" y={PH / 2 - 9.16} width="5.2" height="18.32" /><rect x={PW - 5.5} y={PH / 2 - 9.16} width="5.2" height="18.32" />
          <rect x="-1.2" y={PH / 2 - 3.66} width="1.5" height="7.32" className="mc-goal" /><rect x={PW - 0.3} y={PH / 2 - 3.66} width="1.5" height="7.32" className="mc-goal" />
        </g>
        {scene && ([0, 1] as const).map((t) => scene.pos[t].map((p, ti) => {
          const id = track.ids[t][ti];
          if (!p || !id) return null;
          return (
            <g key={id} transform={`translate(${p.x.toFixed(2)} ${p.y.toFixed(2)})`} className="mc-trk-pick" onClick={() => setSel(sel === id ? null : id)}
              role="button" aria-label={`Ver ${who(id)}`}>
              {id === holderId && <circle r="2.6" className="mc-trk-holder" />}
              {id === sel && <circle r="3.1" className="mc-trk-sel" />}
              <circle r="1.7" className={t === 0 ? 'mc-dot-home' : 'mc-dot-away'} />
              <text y="0.5" textAnchor="middle" className={`mc-trk-txt ${t === 0 ? 'mc-ink-home' : 'mc-ink-away'}`}>{initials(who(id))}</text>
              {tags.has(id) && <text y="-2.6" textAnchor="middle" className="mc-trk-tag">{lastName(who(id))}</text>}
              <title>{who(id)}</title>
            </g>
          );
        }))}
        {scene && <circle cx={scene.ball.x} cy={scene.ball.y} r={ballR} className={`mc-ball ${(scene.height ?? 0) > 0.5 ? 'mc-trk-ballhi' : ''}`} />}
      </svg>
      {live && <div className={`mc-trk-pace mc-trk-pace-${pace}`}>{PACE_LABEL[pace]}</div>}
      {live && bar && <div className={`mc-trk-bar ${bar.tone === 'goal' ? 'mc-trk-bar-goal' : bar.tone === 1 ? 'mc-trk-bar-away' : bar.tone === 0 ? 'mc-trk-bar-home' : ''}`}>{bar.text}</div>}
      {showGoal && goalLine && (
        <div className="mc-trk-goalcard">
          <span className="mc-trk-goalcard-title">Gol! {names[goalLine.team as Side]}</span>
          <span>{who(goalLine.player)}</span>
          {goalLine.player2 && <span className="mc-trk-goalcard-ast">Assistência: {who(goalLine.player2)}</span>}
        </div>
      )}
      {sel && selAt && (
        <div className="mc-trk-card" role="dialog" aria-label={`Jogador: ${who(sel)}`}>
          <div className="mc-trk-card-head"><span className={`mc-key ${selAt[0] === 0 ? 'mc-dot-home' : 'mc-dot-away'}`} /><strong>{who(sel)}</strong>
            <button className="mc-trk-card-x" onClick={() => setSel(null)} aria-label="Fechar">×</button></div>
          {roleName?.(sel) && <span className="small muted">Função: {roleName(sel)}</span>}
          <span className="small">Agora: {selIntent !== null ? INTENT_LABEL[selIntent] ?? '—' : '—'}</span>
          {onPick && selAt[0] === side && <button className="secondary" onClick={() => { onPick(sel); setSel(null); }}>Mudar função</button>}
        </div>
      )}
      {step === 0 && !finished && <div className="mc-flash mc-flash-soft">A partida vai começar</div>}
      {finished && <div className="mc-flash mc-flash-soft">Fim de jogo</div>}
    </div>
  );
}

function IllustrativePitch({ teams, names, tick, prevTick, tickLines, tickMs, finished }: Props) {
  const [frame, setFrame] = useState(2);
  const minute = tick ? tick.minute * 10 + (tick.label.includes('+') ? Number(tick.label.split('+')[1]!.replace("'", '')) : 0) : 0;
  const focus = useMemo(() => (tick && !finished ? focusOf(tickLines, tick, prevTick, minute) : null), [tick, prevTick, tickLines, minute, finished]);
  const path = useMemo(() => (focus ? ballPath(focus, minute) : null), [focus, minute]);

  useEffect(() => {
    if (!path || tickMs === null) { setFrame(2); return; }
    setFrame(0);
    const step = tickMs / 3;
    const t1 = setTimeout(() => setFrame(1), step), t2 = setTimeout(() => setFrame(2), step * 2);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [path, tickMs]);

  const ball = path ? path[frame]! : null;
  const pos = [layout(teams[0], 0, ball, focus?.team === 0, minute * 3 + frame), layout(teams[1], 1, ball, focus?.team === 1, minute * 3 + frame + 1)];
  const dur = tickMs === null ? 0 : Math.round(tickMs / 3);
  const goal = focus?.kind === 'goal' && frame === 2;

  return (
    <div className="mc-live" style={{ ['--mc-dur' as string]: `${dur}ms` }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="mc-live-svg" role="img" aria-label="Representação animada da partida">
        <rect x="0" y="0" width={W} height={H} className="mc-grass" />
        {Array.from({ length: 10 }, (_, i) => <rect key={i} x={i * 10} y="0" width="5" height={H} className="mc-stripe" />)}
        <g className="mc-lines">
          <rect x="0.6" y="0.6" width={W - 1.2} height={H - 1.2} /><line x1={W / 2} y1="0.6" x2={W / 2} y2={H - 0.6} /><circle cx={W / 2} cy={H / 2} r="8" />
          <rect x="0.6" y={H / 2 - 16} width="15" height="32" /><rect x={W - 15.6} y={H / 2 - 16} width="15" height="32" />
          <rect x="0.6" y={H / 2 - 7} width="5" height="14" /><rect x={W - 5.6} y={H / 2 - 7} width="5" height="14" />
          <rect x="-1" y={H / 2 - 3.5} width="1.6" height="7" className="mc-goal" /><rect x={W - 0.6} y={H / 2 - 3.5} width="1.6" height="7" className="mc-goal" />
        </g>
        {([0, 1] as const).map((t) => teams[t].map((p) => {
          const pt = pos[t]!.get(p.id)!;
          return (
            <g key={p.id} className="mc-mover" style={{ transform: `translate(${pt.x}px, ${pt.y}px)` }}>
              <circle r="2.3" className={t === 0 ? 'mc-dot-home' : 'mc-dot-away'} />
              <text y="0.75" textAnchor="middle" className={`mc-dot-txt ${t === 0 ? 'mc-ink-home' : 'mc-ink-away'}`}>{initials(p.name)}</text>
              <title>{p.name}</title>
            </g>
          );
        }))}
        {ball && <g className="mc-mover" style={{ transform: `translate(${ball.x}px, ${ball.y}px)` }}><circle r="1.05" className="mc-ball" /></g>}
      </svg>
      {goal && <div className="mc-flash">GOL! {names[focus!.team]}</div>}
      {!tick && !finished && <div className="mc-flash mc-flash-soft">A partida vai começar</div>}
      {finished && <div className="mc-flash mc-flash-soft">Fim de jogo</div>}
    </div>
  );
}
