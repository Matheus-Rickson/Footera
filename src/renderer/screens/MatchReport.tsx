import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowLeftRight, Ban, BarChart3, CalendarDays, Cloud, CloudRain, Coins, Cross, FastForward, Info, MapPin, Pause, Play, RotateCcw, SkipForward, SlidersHorizontal, Snowflake, Star, Sun, Trophy, Users } from 'lucide-react';
import type { LiveInterventionInput, LiveMatchDto, MatchReportDto, SimulationSummaryDto } from '../../shared/api.ts';
import type { TeamStats, TeamTactics } from '../../game/match-engine/types.ts';
import { decodeTrack, framesByTick, playbackPlan } from '../../game/match-engine/v2/track.ts';
import { roleById } from '../../game/match-engine/playerRoles.ts';
import { BUILDUP_LABEL, errMsg, fmtDate, fmtMoney, MENTALITY_LABEL, shortName, unwrap } from '../util.ts';
import { liveAt, ticksOf, type LivePlayer, type LiveState } from '../matchLive.ts';
import { PlayerFace, PosPill, to20 } from '../playerUi.tsx';
import { LivePitch } from './LivePitch.tsx';
import { MatchAnalysis } from './MatchAnalysis.tsx';
import { AssistantModal, RoleModal, SubsModal, TacticsModal, TeamTalkModal } from './LiveDecisions.tsx';
import { ClubCrest } from '../flags.tsx';
import { useImages } from '../images.ts';
import { useClubPalette } from '../clubColors.ts';
import { matchSides } from '../../shared/crestColor.ts';

interface Props {
  profileId: string; careerId: string; fixtureId?: string; autoplay: boolean; onBack: () => void;
  /** partida do usuário ao vivo, ainda não gravada (o técnico decide) */ live?: boolean;
  onLiveFinished?: (summary: SimulationSummaryDto) => Promise<void> | void;
}
type Speed = 0.5 | 1 | 2 | 4;
const TICK_MS: Record<Speed, number> = { 0.5: 2000, 1: 1000, 2: 500, 4: 220 };
// com o trajeto real (motor v2) o ritmo é o dos destaques (`playbackPlan`): o próprio campo avisa o fim de cada minuto
const fmtMin = (ms: number) => `${Math.round(ms / 60000)} min`;
const WEATHER: Record<string, string> = { clear: 'tempo bom', rain: 'chuva', heat: 'calor intenso', cold: 'frio' };
const WEATHER_ICON = { clear: Sun, rain: CloudRain, heat: Sun, cold: Snowflake } as const;
const FINAL_LABEL: Record<string, string> = { regular: 'Fim', extra_time: 'Fim · prorrogação', penalties: 'Fim · pênaltis' };
const DEFAULT_TACTICS: TeamTactics = { mentality: 'balanced', tempo: 3, width: 3, defensiveLine: 3, pressing: 3, buildUp: 'mixed' };
const ratingTone = (r: number) => (r >= 7.5 ? 'great' : r >= 6.8 ? 'good' : r >= 6 ? 'avg' : 'poor');
const condTone = (c: number) => (c >= 75 ? 'great' : c >= 60 ? 'avg' : 'poor');

/** Ícones do jogador: gols, assistências, cartões, entrada/saída e lesão. */
function Marks({ p }: { p: LivePlayer }) {
  return (
    <span className="mc-marks">
      {Array.from({ length: p.goals }, (_, i) => <span key={`g${i}`} className="mc-goal-ico" title="Gol">⚽</span>)}
      {p.assists > 0 && <span className="mc-ast" title={`${p.assists} assistência(s)`}>A{p.assists > 1 ? p.assists : ''}</span>}
      {p.yellow > 0 && !p.red && <span className="tr-card tr-card-y" title="Cartão amarelo" />}
      {p.red && <span className="tr-card tr-card-r" title={p.yellow >= 2 ? 'Expulso (segundo amarelo)' : 'Expulso'} />}
      {p.subIn && <span className="mc-in" title="Entrou no jogo"><ArrowLeftRight size={11} aria-hidden="true" /></span>}
      {p.subOut && !p.injured && <span className="mc-out" title="Substituído"><ArrowLeftRight size={11} aria-hidden="true" /></span>}
      {p.injured && <span className="tr-flag tr-flag-injury" title="Lesionado"><Cross size={10} aria-hidden="true" /></span>}
    </span>
  );
}

/** Escalação no campo (mandante ataca para a direita; visitante, espelhado). */
function TeamPitch({ players, side }: { players: LivePlayer[]; side: 0 | 1 }) {
  const img = useImages();
  return (
    <div className="mc-field">
      <div className="mc-field-lines" aria-hidden="true"><i /><b /><s /><u /></div>
      {players.map((p) => {
        const left = side === 0 ? 5 + p.y * 0.88 : 95 - p.y * 0.88, top = 9 + p.x * 0.82;
        return (
          <div key={p.id} className="mc-chip" style={{ left: `${left}%`, top: `${top}%` }} title={p.name}>
            <PlayerFace img={img} id={p.id} name={p.name} className={`mc-face ${side === 0 ? 'mc-dot-home' : 'mc-dot-away'}`} />
            {p.rating !== null && <span className={`mc-rate ${ratingTone(p.rating)}`}>{p.rating.toFixed(1)}</span>}
            <span className="mc-chip-name">{shortName(p.name)}</span>
            <Marks p={p} />
          </div>
        );
      })}
    </div>
  );
}

function TeamTable({ name, team, levels, side }: { name: string; team: LiveState['teams'][number]; levels: Record<string, number>; side: 0 | 1 }) {
  const row = (p: LivePlayer) => (
    <tr key={p.id} className={p.onPitch ? '' : 'mc-gone'}>
      <td><PosPill pos={p.slot} /></td>
      <td><span className="mc-name">{p.name}</span><Marks p={p} /></td>
      <td className="center">{levels[p.id] !== undefined ? <span className="mc-lvl">{to20(levels[p.id]!)}</span> : <span className="muted" title="De outros clubes você só vê estimativas (ficha do jogador)">—</span>}</td>
      <td>{p.condition === null ? <span className="muted">—</span> : <span className="mc-cond"><span className="pf-track"><i className={condTone(p.condition)} style={{ width: `${p.condition}%` }} /></span><b className={condTone(p.condition)}>{Math.round(p.condition)}%</b></span>}</td>
      <td className="center">{p.rating === null ? <span className="muted">—</span> : <span className={`pf-rating ${ratingTone(p.rating)}`}>{p.rating.toFixed(1)}</span>}</td>
      <td className="right">{p.minutes}</td>
      <td className="right">{p.goals}</td>
    </tr>
  );
  return (
    <section className={`card mc-table ${side === 1 ? 'mc-table-away' : ''}`}>
      <h2>{name}</h2>
      <table>
        <thead><tr><th>Pos</th><th>Nome</th><th className="center" title="Força atual (só do seu clube)">Lvl</th><th>Condição</th><th className="center">Nota</th><th className="right">Min</th><th className="right">G</th></tr></thead>
        <tbody>
          {team.onPitch.map(row)}
          {team.gone.length > 0 && <tr className="mc-sep"><td colSpan={7}>Saíram</td></tr>}
          {team.gone.map(row)}
        </tbody>
      </table>
    </section>
  );
}

function Stat({ label, a, b, fmt = (v: number) => String(v) }: { label: string; a: number; b: number; fmt?: (v: number) => string }) {
  const total = a + b || 1;
  return (
    <div className="mc-stat">
      <div className="mc-stat-top"><b>{fmt(a)}</b><span>{label}</span><b>{fmt(b)}</b></div>
      <div className="mc-stat-bars"><span><i className="mc-bar-home" style={{ width: `${(a / total) * 100}%` }} /></span><span><i className="mc-bar-away" style={{ width: `${(b / total) * 100}%` }} /></span></div>
    </div>
  );
}

function StatsCard({ stats, tactics, names }: { stats: [TeamStats, TeamStats] | null; tactics: MatchReportDto['tactics']; names: [string, string] }) {
  if (!stats) return <section className="card mc-stats"><h2>Estatísticas</h2><p className="muted small">Esta partida foi gravada antes do acompanhamento minuto a minuto: as estatísticas aparecem no fim do jogo.</p></section>;
  const [h, a] = stats;
  const pct = (s: TeamStats) => (s.passes ? Math.round((s.passesCompleted / s.passes) * 100) : 0);
  return (
    <section className="card mc-stats">
      <h2>Estatísticas</h2>
      <div className="mc-poss">
        <div className="mc-stat-top"><span className="mc-pill mc-bar-home">{Math.round(h.possession)}%</span><span>Posse de bola</span><span className="mc-pill mc-bar-away">{Math.round(a.possession)}%</span></div>
        <div className="mc-poss-bar"><i className="mc-bar-home" style={{ width: `${h.possession}%` }} /><i className="mc-bar-away" style={{ width: `${a.possession}%` }} /></div>
      </div>
      <Stat label="Gols esperados (xG)" a={h.xg} b={a.xg} fmt={(v) => v.toFixed(2)} />
      <Stat label="Finalizações" a={h.shots} b={a.shots} />
      <Stat label="No alvo" a={h.shotsOnTarget} b={a.shotsOnTarget} />
      <Stat label="Escanteios" a={h.corners} b={a.corners} />
      <Stat label="Faltas" a={h.fouls} b={a.fouls} />
      <Stat label="Impedimentos" a={h.offsides} b={a.offsides} />
      <Stat label="Cartões amarelos" a={h.yellowCards} b={a.yellowCards} />
      <Stat label="Cartões vermelhos" a={h.redCards} b={a.redCards} />
      <Stat label="Passes" a={h.passes} b={a.passes} />
      <Stat label="Precisão de passes" a={pct(h)} b={pct(a)} fmt={(v) => `${v}%`} />
      <Stat label="Desarmes" a={h.tackles} b={a.tackles} />
      <Stat label="Defesas do goleiro" a={h.saves} b={a.saves} />
      {tactics && tactics.map((t, i) => (
        <p key={i} className="muted small"><strong>{names[i]}:</strong> mentalidade {MENTALITY_LABEL[t.mentality]?.toLowerCase()}, saída {BUILDUP_LABEL[t.buildUp]?.toLowerCase()},
          ritmo {t.tempo}, amplitude {t.width}, linha defensiva {t.defensiveLine}, pressão {t.pressing}.</p>
      ))}
    </section>
  );
}

function EventsCard({ st, minor, setMinor }: { st: LiveState; minor: boolean; setMinor: (v: boolean) => void }) {
  const running: [number, number] = [0, 0];
  const items = st.lines.map((l) => {
    if (l.kind === 'goal' && l.team !== null) running[l.team]++;
    return { l, score: l.kind === 'goal' ? `${running[0]} - ${running[1]}` : null };
  }).filter(({ l }) => minor || l.major).reverse();
  return (
    <section className="card mc-events">
      <div className="bar"><h2>Eventos</h2><label className="inline small"><input type="checkbox" checked={minor} onChange={(e) => setMinor(e.target.checked)} />Lances menores</label></div>
      <div className="mc-events-list">
        {items.length === 0 && <p className="muted small">{st.started ? 'Nenhum lance importante ainda.' : 'A partida vai começar…'}</p>}
        {items.map(({ l, score }) => l.kind === 'period' ? (
          <div key={l.i} className="mc-period"><span>{l.text.split('.')[0]}</span><b>{l.text.match(/(\d+) x (\d+)/)?.slice(1).join(' - ')}</b></div>
        ) : (
          <div key={l.i} className={`mc-ev ${l.team === 1 ? 'mc-ev-away' : ''} ${l.kind === 'goal' ? 'mc-ev-goal' : ''}`}>
            <span className="mc-ev-min">{l.label}</span>
            <div className="mc-ev-body">
              <div className="mc-ev-head">
                {l.kind === 'goal' && <span className="mc-score-badge">⚽ {score}</span>}
                {l.type === 'yellow_card' && <span className="tr-card tr-card-y" />}
                {l.type === 'red_card' && <span className="tr-card tr-card-r" />}
                {l.type === 'substitution' && <ArrowLeftRight size={14} aria-hidden="true" />}
                {l.type === 'injury' && <Cross size={14} aria-hidden="true" />}
                {l.type === 'penalty_awarded' && <Ban size={14} aria-hidden="true" />}
              </div>
              <p>{l.text}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Centro de jogo. Dois modos:
 * - relatório (`fixtureId`): partida já gravada, para rever (ou acompanhar o replay logo depois de simular);
 * - ao vivo (`live`): a partida do usuário ainda NÃO foi gravada. O técnico decide substituições e a conversa do intervalo;
 *   cada decisão gera uma nova prévia (idêntica até o minuto da decisão). No fim — ou ao pular/sair, quando o auxiliar
 *   assume o restante — a rodada inteira é gravada de uma vez com essas decisões.
 */
export function MatchReport({ profileId, careerId, fixtureId, autoplay, live = false, onBack, onLiveFinished }: Props) {
  const [viewed, setViewed] = useState<MatchReportDto | null>(null);
  const [preview, setPreview] = useState<LiveMatchDto | null>(null);
  const [saved, setSaved] = useState<MatchReportDto | null>(null);
  const [ivs, setIvs] = useState<LiveInterventionInput[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(autoplay || live);
  const [speed, setSpeed] = useState<Speed>(1);
  const [minor, setMinor] = useState(false);
  const [busy, setBusy] = useState(false);
  const img = useImages();
  const [dialog, setDialog] = useState<null | { kind: 'talk' } | { kind: 'subs'; reason: string | null } | { kind: 'assistant'; items: LiveMatchDto['suggestions'] } | { kind: 'tactics' } | { kind: 'role'; id: string }>(null);
  /** o auxiliar decidiu o fim da partida: o trajeto da prévia deixa de valer a partir dali */
  const [auxFinish, setAuxFinish] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [talkDone, setTalkDone] = useState(false);
  const [handledInjuries, setHandledInjuries] = useState<Set<number>>(new Set());
  const [handledSugg, setHandledSugg] = useState<Set<string>>(new Set());
  /** partida (campo e eventos) ou análise pós-jogo; a análise abre sozinha quando a partida termina */
  const [view, setView] = useState<'match' | 'analysis'>('match');
  const [analysisShown, setAnalysisShown] = useState(false);

  useEffect(() => {
    let stale = false;
    const load = live
      ? unwrap(window.api.previewLiveMatch(profileId, careerId, { interventions: [], controlUntil: null })).then((d) => { if (!stale) setPreview(d); })
      : unwrap(window.api.getMatchReport(profileId, careerId, fixtureId!)).then((d) => { if (!stale) { setViewed(d); setStep(autoplay ? 0 : ticksOf(d).length); } });
    load.catch((e) => { if (!stale) setError(errMsg(e)); });
    return () => { stale = true; };
  }, [profileId, careerId, fixtureId, autoplay, live]);

  const r = saved ?? preview?.report ?? viewed;
  const deciding = live && !saved && preview !== null; // o técnico ainda pode interferir
  const side = preview?.side ?? 0;
  const ticks = useMemo(() => (r ? ticksOf(r) : []), [r]);
  const finished = r !== null && step >= ticks.length;
  // trajeto real (motor v2): só o da prévia que de fato virou a partida mostrada
  const track = useMemo(() => {
    const t = preview?.track;
    if (!t || auxFinish) return null;
    const byTick = framesByTick(decodeTrack(t));
    if (!byTick.size) return null;
    const last = Math.max(...byTick.keys());
    return { byTick, ids: t.ids, last, plan: playbackPlan(byTick, last) };
  }, [preview, auxFinish]);
  const v2Live = preview?.engine === 'v2';
  const totalMs = useMemo(() => (track ? track.plan.reduce((m, p) => m + p.ms, 0) : 0), [track]);
  const onTickDone = useCallback(() => setStep((n) => n + 1), []);
  const st = useMemo(() => (r ? liveAt(r, ticks, step) : null), [r, ticks, step]);
  const htStep = useMemo(() => {
    if (!r) return -1;
    const ht = r.commentary.find((l) => l.kind === 'period');
    return ht ? ticks.findIndex((t) => t.ev > ht.i) + 1 : -1;
  }, [r, ticks]);
  // cores dos dois times, tiradas dos escudos; o visitante troca de cor quando as duas se confundem
  const homePal = useClubPalette(r?.home.clubId), awayPal = useClubPalette(r?.away.clubId);
  const sideVars = useMemo(() => {
    if (!homePal || !awayPal) return undefined;
    const [h, a] = matchSides(homePal, awayPal);
    return { ['--mc-home' as string]: h.color, ['--mc-home-ink' as string]: h.ink, ['--mc-away' as string]: a.color, ['--mc-away-ink' as string]: a.ink };
  }, [homePal, awayPal]);

  const finish = useCallback(async (controlUntil: number | null) => {
    setBusy(true); setPlaying(false);
    try {
      const sum = await unwrap(window.api.finishLiveMatch(profileId, careerId, { interventions: ivs, controlUntil }));
      const rep = await unwrap(window.api.getMatchReport(profileId, careerId, sum.userMatch!.fixtureId));
      setSaved(rep);
      if (controlUntil !== null) { setAuxFinish(true); setStep(ticksOf(rep).length); }
      await onLiveFinished?.(sum);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }, [profileId, careerId, ivs, onLiveFinished]);

  // fim de jogo: abre a análise uma vez (ao vivo, só depois de gravada — é a gravação que traz o mapa de calor)
  useEffect(() => {
    if (finished && !analysisShown && (!live || saved)) { setView('analysis'); setAnalysisShown(true); }
  }, [finished, analysisShown, live, saved]);

  // relógio da partida
  useEffect(() => {
    if (!playing || !r || dialog || busy) return;
    if (finished) { setPlaying(false); if (deciding) void finish(null); return; }
    // com o trajeto real é o campo que avisa o fim de cada minuto (o lance toca inteiro, pausa e continua de onde parou)
    if (track) return;
    const t = setTimeout(() => setStep((n) => n + 1), TICK_MS[speed]);
    return () => clearTimeout(t);
  }, [playing, step, speed, r, finished, dialog, busy, deciding, finish, track]);

  // pausas automáticas: intervalo (vestiário) e lesão de jogador seu (o técnico escolhe quem entra)
  useEffect(() => {
    if (!deciding || !st || finished) return;
    if (step === htStep && !talkDone) { setPlaying(false); setDialogError(null); setDialog({ kind: 'talk' }); return; }
    // o auxiliar indica trocas (no lugar das trocas automáticas): o jogo pausa para o técnico decidir
    const skey = (s: LiveMatchDto['suggestions'][number]) => `${s.tick}:${s.out}:${s.in}`;
    const pending = (preview?.suggestions ?? []).filter((s) => s.tick === step - 1 && !handledSugg.has(skey(s)));
    if (pending.length) {
      setHandledSugg((h) => { const n = new Set(h); pending.forEach((s) => n.add(skey(s))); return n; });
      const injured = new Set(pending.filter((s) => s.kind === 'injury').map((s) => s.out));
      setHandledInjuries((h) => { const n = new Set(h); st.tickLines.filter((l) => l.type === 'injury' && injured.has(l.player ?? '')).forEach((l) => n.add(l.i)); return n; });
      setPlaying(false); setDialogError(null); setDialog({ kind: 'assistant', items: pending });
      return;
    }
    const inj = st.tickLines.find((l) => l.type === 'injury' && l.team === side && !handledInjuries.has(l.i));
    if (inj) {
      setHandledInjuries((s) => new Set(s).add(inj.i));
      setPlaying(false); setDialogError(null);
      setDialog({ kind: 'subs', reason: `${r!.players.find((p) => p.id === inj.player)?.name ?? 'Um jogador'} se lesionou e deixou o campo. Escolha quem entra (ou volte ao jogo com um a menos).` });
    }
  }, [deciding, st, step, htStep, talkDone, side, handledInjuries, handledSugg, preview, finished, r]);

  async function decide(next: LiveInterventionInput[]): Promise<boolean> {
    setBusy(true); setDialogError(null);
    try { setPreview(await unwrap(window.api.previewLiveMatch(profileId, careerId, { interventions: next, controlUntil: null }))); setIvs(next); return true; }
    catch (e) { setDialogError(errMsg(e)); return false; } finally { setBusy(false); }
  }
  const resume = () => { setDialog(null); setPlaying(true); };

  if (error) return <section className="card"><p className="error" role="alert">{error}</p><button className="secondary" onClick={onBack}>Voltar</button></section>;
  if (!r || !st) return <p className="muted">{live ? 'Preparando a partida…' : 'Carregando partida…'}</p>;
  const tick = step > 0 ? ticks[Math.min(step, ticks.length) - 1]! : null;
  const prevTick = step > 1 ? ticks[Math.min(step, ticks.length) - 2]! : null;
  const status = busy && live && !saved ? 'Gravando' : finished ? 'Encerrado' : !st.started ? 'Pré-jogo' : playing ? 'Ao vivo' : 'Pausado';
  const progress = Math.min(100, (st.minute / (r.extraTime ? 120 : 90)) * 100);
  const subsUsed = ivs.filter((i) => i.kind === 'sub').length;
  const entered = new Set(r.players.filter((p) => p.team === side && !p.starter).map((p) => p.id));
  const benchLeft = (preview?.bench ?? []).filter((b) => !entered.has(b.id) && !ivs.some((i) => i.kind === 'sub' && i.in === b.id));
  const said = ivs.find((i): i is Extract<LiveInterventionInput, { kind: 'talk' }> => i.kind === 'talk')?.tone ?? null;
  const logoUrl = r.logo ? img.url(r.logo.kind, r.logo.id) : null;
  const WeatherIcon = WEATHER_ICON[r.conditions.weather as keyof typeof WEATHER_ICON] ?? Cloud;
  const playerNames = new Map([...r.players.map((p) => [p.id, p.name] as const), ...(preview?.bench ?? []).map((b) => [b.id, b.name] as const)]);
  const tacNow = ivs.filter((i): i is Extract<LiveInterventionInput, { kind: 'tactics' }> => i.kind === 'tactics').at(-1)?.settings ?? r.tactics?.[side] ?? DEFAULT_TACTICS;
  const evNow = tick?.ev ?? 0;
  const roleNow = (id: string) => [...r.commentary].reverse().find((l) => l.type === 'role_change' && l.player === id && l.i < evNow)?.detail ?? r.players.find((p) => p.id === id)?.role ?? null;
  const canCoach = deciding && !finished && v2Live;
  const rolePlayer = dialog?.kind === 'role' ? st.teams[side].onPitch.find((p) => p.id === dialog.id) : undefined;
  const leave = () => { if (deciding && !finished) { if (window.confirm('Sair agora encerra a partida: o auxiliar decide o restante e a rodada é gravada. Continuar?')) void finish(step).then(onBack); } else onBack(); };

  return (
    <div className="mc" style={sideVars}>
      <section className="card mc-head">
        <div className="mc-board">
          <div className="mc-side"><div className="mc-team"><span className="mc-team-name">{r.home.name}</span><small className="muted">{st.teams[0].formation}</small></div>
            <ClubCrest id={r.home.clubId} name={r.home.name} size={36} src={img.url('clubs', r.home.clubId)} /></div>
          <div className="mc-score"><b>{st.score[0]}</b>
            <div className="mc-clock"><span className={`mc-status ${status === 'Ao vivo' ? 'on' : ''}`}>{status}</span><strong>{finished ? FINAL_LABEL[r.decidedIn] : st.minuteLabel}</strong>
              {st.shootout && (
                <div className="mc-pens" aria-label={`Pênaltis: ${st.shootout[0]} a ${st.shootout[1]}`}>
                  <span className="mc-pens-title">Pênaltis</span>
                  <span className="mc-pens-score"><b className={finished && st.shootout[0] > st.shootout[1] ? 'win' : ''}>{st.shootout[0]}</b>x<b className={finished && st.shootout[1] > st.shootout[0] ? 'win' : ''}>{st.shootout[1]}</b></span>
                  {st.kicks.length > 0 && <div className="mc-pens-seq">{([0, 1] as const).map((t) => (
                    <span key={t} className="mc-pens-row" title={t === 0 ? r.home.name : r.away.name}>{st.kicks.filter((k) => k.team === t).map((k, i) => <i key={i} className={k.scored ? 'in' : 'out'} title={`${i + 1}ª cobrança: ${k.scored ? 'convertida' : 'perdida'}`} />)}</span>
                  ))}</div>}
                </div>
              )}</div>
            <b>{st.score[1]}</b></div>
          <div className="mc-side mc-side-away"><ClubCrest id={r.away.clubId} name={r.away.name} size={36} src={img.url('clubs', r.away.clubId)} />
            <div className="mc-team mc-team-away"><span className="mc-team-name">{r.away.name}</span><small className="muted">{st.teams[1].formation}</small></div></div>
        </div>
        <div className="mc-actions">
          {!finished && <button className="secondary" disabled={busy} onClick={() => setPlaying((p) => !p)}>{playing ? <><Pause size={15} aria-hidden="true" />Pausar</> : <><Play size={15} aria-hidden="true" />{st.started ? 'Continuar' : 'Iniciar'}</>}</button>}
          {!finished && <div className="mc-speed" role="radiogroup" aria-label="Velocidade">{((track ? [0.5, 1, 2, 4] : [1, 2, 4]) as Speed[]).map((s) => <button key={s} role="radio" aria-checked={speed === s} className={speed === s ? '' : 'secondary'} onClick={() => setSpeed(s)} title={s === 0.5 ? 'Câmera lenta' : undefined}>{s === 0.5 ? '0,5' : s}×</button>)}</div>}
          {deciding && !finished && <button className="secondary" disabled={busy} onClick={() => { setPlaying(false); setDialogError(null); setDialog({ kind: 'subs', reason: null }); }}><ArrowLeftRight size={15} aria-hidden="true" />Substituições ({subsUsed}/{preview!.subsMax})</button>}
          {canCoach && <button className="secondary" disabled={busy} onClick={() => { setPlaying(false); setDialogError(null); setDialog({ kind: 'tactics' }); }}><SlidersHorizontal size={15} aria-hidden="true" />Tática</button>}
          {!finished && <button className="secondary" disabled={busy} title={deciding ? 'O auxiliar decide o restante da partida' : ''} onClick={() => { if (deciding) void finish(step); else { setStep(ticks.length); setPlaying(false); } }}><SkipForward size={15} aria-hidden="true" />Ir para o fim</button>}
          {finished && <button className="secondary" onClick={() => setView(view === 'match' ? 'analysis' : 'match')}>{view === 'match' ? <><BarChart3 size={15} aria-hidden="true" />Análise pós-jogo</> : <><Play size={15} aria-hidden="true" />Ver a partida</>}</button>}
          {finished && <button className="secondary" onClick={() => { setView('match'); setStep(0); setPlaying(true); }}><RotateCcw size={15} aria-hidden="true" />Assistir do início</button>}
          <button className="secondary" disabled={busy} onClick={leave}><ArrowLeft size={15} aria-hidden="true" />Voltar</button>
        </div>
        <div className="mc-meta">
          <div className="mc-comp">
            {logoUrl ? <img className="mc-comp-logo" src={logoUrl} alt="" /> : <Trophy size={16} className="mc-comp-ico" aria-hidden="true" />}
            <strong className="mc-comp-name">{r.competitionName}</strong>
          </div>
          <div className="mc-tags">
            {r.cup ? <span className="mc-tag mc-tag-stage">{r.cup.stage}</span> : <span className="mc-tag">Rodada {r.round}</span>}
            {r.cup?.leg && <span className="mc-tag">Jogo de {r.cup.leg === 1 ? 'ida' : 'volta'}</span>}
            {r.cup?.aggregate && <span className="mc-tag mc-tag-agg">Agregado {r.cup.aggregate[0]} x {r.cup.aggregate[1]}</span>}
            {finished && r.decidedIn !== 'regular' && <span className="mc-tag mc-tag-decided">{r.decidedIn === 'penalties' ? 'Decidido nos pênaltis' : 'Decidido na prorrogação'}</span>}
          </div>
          <div className="mc-facts">
            <span><CalendarDays size={13} aria-hidden="true" />{fmtDate(r.date)}</span>
            <span><MapPin size={13} aria-hidden="true" />{r.cup?.neutral ? 'Campo neutro' : `Casa do ${r.home.name}`}</span>
            <span><WeatherIcon size={13} aria-hidden="true" />{WEATHER[r.conditions.weather]}{r.conditions.pitch === 'poor' ? ', gramado ruim' : ''}</span>
            {finished && r.attendance && <span title={`Capacidade: ${r.attendance.capacity.toLocaleString('pt-BR')}`}><Users size={13} aria-hidden="true" />{r.attendance.attendance.toLocaleString('pt-BR')} ({Math.round((r.attendance.attendance / r.attendance.capacity) * 100)}%)</span>}
            {finished && r.attendance && <span title="Renda da bilheteria"><Coins size={13} aria-hidden="true" />{fmtMoney(r.attendance.revenue)}</span>}
            {finished && r.manOfTheMatch && <span><Star size={13} aria-hidden="true" />Craque: {r.manOfTheMatch.name}</span>}
          </div>
          {!finished && deciding && <span className="muted small">Você comanda o time: o auxiliar só sugere trocas; o jogo pausa no intervalo, nas sugestões e em lesões.{canCoach ? ' Mude a tática a qualquer momento e clique num jogador seu no campo para trocar a função dele.' : ''}</span>}
          {r.detail === 'compact' && <span className="mc-compact"><Info size={12} aria-hidden="true" />Resumo: só os eventos-chave (jogo de outros clubes)</span>}
          {!r.timeline && r.detail === 'full' && <span className="mc-compact"><Info size={12} aria-hidden="true" />Partida antiga: notas e estatísticas aparecem no fim.</span>}
        </div>
        <div className="mc-progress"><i style={{ width: `${progress}%` }} /></div>
        {preview && preview.notes.length > 0 && !st.started && <p className="notice small">{preview.notes.join(' ')}</p>}
      </section>

      {finished && view === 'analysis' ? <MatchAnalysis r={r} /> : <div className="mc-grid">
        <div className="mc-col">
          <section className="card mc-pitch-card"><TeamPitch players={st.teams[0].onPitch} side={0} /></section>
          <TeamTable name={r.home.name} team={st.teams[0]} levels={r.levels} side={0} />
        </div>
        <div className="mc-col">
          <EventsCard st={st} minor={minor} setMinor={setMinor} />
          <section className="card mc-live-card">
            <div className="bar"><h2>Ao vivo</h2>{track ? <span className="row small muted" title={`Posições reais da simulação, gravadas a cada segundo de jogo. Ritmo de destaques: o lance perigoso toca a cerca de 3 s de jogo por segundo, o resto corre acelerado e a bola parada é cortada. Partida inteira a 1×: cerca de ${fmtMin(totalMs)}. Clique num jogador para ver a função e o que ele está fazendo.`}>
              <span className="mc-key mc-dot-home" />{shortName(r.home.name)}<span className="mc-key mc-dot-away" />{shortName(r.away.name)}<FastForward size={12} aria-hidden="true" />posições reais · {fmtMin(totalMs)} a 1×</span> : <span className="row small muted" title="Representação dos lances: a bola e os jogadores se movem conforme os lances reais de cada minuto (gols, finalizações, escanteios, faltas) e a posse registrada; as posições exatas são ilustrativas, pois o motor simula por lances, não por coordenadas.">
              <span className="mc-key mc-dot-home" />{shortName(r.home.name)}<span className="mc-key mc-dot-away" />{shortName(r.away.name)}<FastForward size={12} aria-hidden="true" />representação</span>}</div>
            <LivePitch teams={[st.teams[0].onPitch, st.teams[1].onPitch]} names={[r.home.name, r.away.name]} tick={tick} prevTick={prevTick} tickLines={st.tickLines}
              tickMs={playing && !finished && !dialog ? TICK_MS[speed] : null} finished={finished}
              track={track} step={step} playerNames={playerNames} side={side}
              playing={playing && !finished && !dialog && !busy} speed={speed} onDone={onTickDone}
              roleName={(id) => { const rid = roleNow(id); return rid ? roleById(rid)?.name ?? null : null; }}
              onPick={canCoach && !busy ? (id) => { setPlaying(false); setDialogError(null); setDialog({ kind: 'role', id }); } : undefined} />
          </section>
          <StatsCard stats={st.stats} tactics={finished ? r.tactics : null} names={[r.home.name, r.away.name]} />
        </div>
        <div className="mc-col">
          <section className="card mc-pitch-card"><TeamPitch players={st.teams[1].onPitch} side={1} /></section>
          <TeamTable name={r.away.name} team={st.teams[1]} levels={r.levels} side={1} />
        </div>
      </div>}

      {dialog?.kind === 'talk' && preview && (
        <TeamTalkModal score={st.score} side={side} live={preview} said={said} busy={busy} error={dialogError}
          onSay={(tone) => void decide([...ivs, { tick: step, kind: 'talk', tone }]).then((ok) => { if (ok) setTalkDone(true); })}
          onSkip={() => { setTalkDone(true); resume(); }}
          onSubs={() => { setTalkDone(true); setDialogError(null); setDialog({ kind: 'subs', reason: null }); }}
          onContinue={() => { setTalkDone(true); resume(); }} />
      )}
      {dialog?.kind === 'assistant' && preview && (
        <AssistantModal items={dialog.items} busy={busy} error={dialogError} left={preview.subsMax - subsUsed}
          names={new Map([...r.players.map((p) => [p.id, p.name] as const), ...preview.bench.map((b) => [b.id, b.name] as const)])}
          positions={new Map(st.teams[side].onPitch.map((p) => [p.id, p.slot] as const))}
          onAccept={(s) => decide([...ivs, { tick: step, kind: 'sub', out: s.out, in: s.in, slot: s.slot, ...(s.reshape ? { reshape: true } : {}) }])}
          onOther={() => { setDialogError(null); setDialog({ kind: 'subs', reason: null }); }} onClose={resume} />
      )}
      {dialog?.kind === 'tactics' && preview && (
        <TacticsModal current={tacNow} formation={st.teams[side].formation} busy={busy} error={dialogError} onClose={resume}
          onApply={(settings, formation) => void decide([...ivs,
            ...(formation ? [{ tick: step, kind: 'formation' as const, formation }] : []),
            ...(settings ? [{ tick: step, kind: 'tactics' as const, settings }] : [])]).then((ok) => { if (ok) resume(); })} />
      )}
      {dialog?.kind === 'role' && preview && rolePlayer && (
        <RoleModal key={rolePlayer.id} player={rolePlayer} current={roleNow(rolePlayer.id)} busy={busy} error={dialogError} onClose={resume}
          onPick={(role) => void decide([...ivs, { tick: step, kind: 'role', playerId: rolePlayer.id, role }]).then((ok) => { if (ok) resume(); })} />
      )}
      {dialog?.kind === 'subs' && preview && (
        <SubsModal onPitch={st.teams[side].onPitch} bench={benchLeft} used={subsUsed} max={preview.subsMax} reason={dialog.reason} busy={busy} error={dialogError}
          onConfirm={(out, inn) => void decide([...ivs, { tick: step, kind: 'sub', out, in: inn }])} onClose={resume} />
      )}
    </div>
  );
}
