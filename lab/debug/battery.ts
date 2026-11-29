/**
 * Bateria de depuração do motor (v0.13): 20 mil partidas-base em cinco cenários, mais as reprises contrafactuais (mesma semente, com
 * uma única mudança) declaradas à parte. Só simula: não abre nem grava save nenhum.
 *
 *   node lab/debug/battery.ts <cenário> <k>/<K> <saída.jsonl>
 *
 * Cenários (partidas-base):
 * - clubs (8000): clubes reais do universo calib, todas as divisões, pares sorteados; IA dos dois lados. Zebras e atributos.
 * - comeback (3000): 4-2-3-1 equilibrado; ao sofrer o 1º gol muda para 3-4-3 ofensivo com pressão 5. Reprise sem a mudança.
 * - hold (3000): ao fazer o 1º gol muda para 5-3-2 defensivo com pressão 1. Reprise sem a mudança.
 * - roles (3000): jogo com as funções automáticas e reprise trocando a função de um titular.
 * - synth (3000): elencos sintéticos iguais, cada formação contra as outras (equilíbrio depois das correções).
 * - attr (suplementar): elencos sintéticos, um atributo +4 em todos os jogadores de linha, funções automáticas, contra o espelho.
 * - gk (suplementar): goleiro +4 em um atributo específico (ou nos seis), com o geral recalculado por syncGoalkeeping.
 */
import fs from 'node:fs';
import { simulateMatch } from '../../src/game/match-engine/engine.ts';
import { FORMATIONS, getFormation } from '../../src/game/match-engine/formations.ts';
import { ROLES, rolesFor } from '../../src/game/match-engine/playerRoles.ts';
import { createRng } from '../../src/game/rng.ts';
import { overallFor } from '../../src/game/world/overall.ts';
import { syncGoalkeeping } from '../../src/game/world/goalkeeper.ts';
import type { Intervention, MatchOutcome, TeamSheet, TeamTactics } from '../../src/game/match-engine/types.ts';
import type { Position } from '../../src/shared/types.ts';
import { BALANCED, loadUniverse, midClubs, playableClubs, sheetFor } from '../core/universe.ts';
import { K2 } from '../../src/game/match-engine/v2/engine.ts';
// calibração: K2OV=nome=valor,... sobrescreve constantes do motor v2 só neste processo (nunca grava nada)
for (const kv of (process.env.K2OV ?? '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); (K2 as Record<string, unknown>)[k!] = Number(v); }

const U = 'calib' as const;
type Row = Record<string, unknown>;

// ---------- atributos do time titular (médias dos jogadores de linha; goleiro à parte) ----------
const TECH = ['finishing', 'passing', 'dribbling', 'tackling', 'marking', 'firstTouch', 'crossing', 'heading', 'longShots'] as const;
const MENT = ['vision', 'composure', 'decisions', 'positioning', 'workRate', 'leadership', 'aggression'] as const;
const PHYS = ['pace', 'stamina', 'strength', 'agility', 'jumping', 'naturalFitness'] as const;
export const ATTRS = [...TECH, ...MENT, ...PHYS];
function profile(s: TeamSheet) {
  const out: Record<string, number> = {};
  const field = s.lineup.filter((l) => l.slot !== 'GK');
  for (const a of TECH) out[a] = field.reduce((t, l) => t + l.player.attributes.technical[a], 0) / field.length;
  for (const a of MENT) out[a] = field.reduce((t, l) => t + l.player.attributes.mental[a], 0) / field.length;
  for (const a of PHYS) out[a] = field.reduce((t, l) => t + l.player.attributes.physical[a], 0) / field.length;
  const gk = s.lineup.find((l) => l.slot === 'GK');
  out.gk = gk ? gk.player.attributes.technical.goalkeeping : 0;
  out.ov = s.lineup.reduce((t, l) => t + overallFor(l.player.attributes, l.slot), 0) / s.lineup.length;
  return out;
}
const side = (o: MatchOutcome, ia: 0 | 1) => ({ gf: ia === 0 ? o.homeGoals : o.awayGoals, ga: ia === 0 ? o.awayGoals : o.homeGoals, xg: o.stats[ia].xg, xga: o.stats[1 - ia].xg, sh: o.stats[ia].shots, sha: o.stats[1 - ia].shots });
const ptsOf = (gf: number, ga: number) => (gf > ga ? 3 : gf === ga ? 1 : 0);

// ---------- 1) clubes reais ----------
function clubs(i: number): Row {
  const pool = playableClubs(U);
  const r = createRng(`dbg13-clubs-pair-${i}`);
  const a = r.pick(pool), b0 = r.pick(pool), b = b0.id === a.id ? pool[(pool.indexOf(a) + 1) % pool.length]! : b0;
  const aHome = i % 2 === 0;
  const A = sheetFor(U, { clubId: a.id, formation: 'auto', tactics: BALANCED }, aHome ? 'H:' : 'A:');
  const B = sheetFor(U, { clubId: b.id, formation: 'auto', tactics: BALANCED }, aHome ? 'A:' : 'H:');
  const seed = `dbg13-clubs-${i}`;
  const o = aHome ? simulateMatch(A, B, { seed, engine: 'v2' }) : simulateMatch(B, A, { seed, engine: 'v2' });
  const ia = aHome ? 0 : 1;
  const pa = profile(A), pb = profile(B);
  // decisões da IA durante o jogo (para cada lado): mudança de postura, de formação; gols de cada lado depois da 1ª mudança
  const ai = [0, 1].map((s) => {
    const ch = o.events.filter((e) => e.team === s && e.detail === 'ai' && e.type === 'tactics_change');
    const fc = o.events.filter((e) => e.team === s && e.type === 'formation_change');
    const first = ch[0] ?? fc[0];
    const after = first ? o.events.filter((e) => e.type === 'goal' && e.i > first.i) : [];
    return { tac: ch.length, form: fc.length, at: first?.minute ?? null, gfAfter: after.filter((e) => e.team === s).length, gaAfter: after.filter((e) => e.team !== s).length,
      leadAt: first ? o.events.filter((e) => e.type === 'goal' && e.i < first.i).reduce((t, e) => t + (e.team === s ? 1 : -1), 0) : null };
  });
  return { sc: 'clubs', i, seed, aHome, a: a.id, b: b.id, la: a.leagueId, lb: b.leagueId, ...side(o, ia as 0 | 1), pa, pb, aiA: ai[ia], aiB: ai[1 - ia] };
}

// ---------- 2) e 3) mudança tática ao vivo ----------
const live = (kind: 'comeback' | 'hold') => (i: number): Row | null => {
  const pool = midClubs(U);
  const r = createRng(`dbg13-${kind}-pair-${i}`);
  const a = r.pick(pool); let b = r.pick(pool); if (b === a) b = pool[(pool.indexOf(a) + 1) % pool.length]!;
  const aHome = i % 2 === 0, ia = (aHome ? 0 : 1) as 0 | 1;
  const A = sheetFor(U, { clubId: a, formation: '4-2-3-1', tactics: BALANCED }, aHome ? 'H:' : 'A:');
  const B = sheetFor(U, { clubId: b, formation: 'auto', tactics: BALANCED }, aHome ? 'A:' : 'H:');
  const seed = `dbg13-${kind}-${i}`;
  // o lado A é do "usuário": a IA não mexe nele (nas duas versões), o adversário segue com a IA
  const control = { team: ia, until: 999 };
  const run = (iv: Intervention[]) => (aHome ? simulateMatch(A, B, { seed, engine: 'v2', timeline: true, control, interventions: iv }) : simulateMatch(B, A, { seed, engine: 'v2', timeline: true, control, interventions: iv }));
  const base = run([]);
  const g = base.events.find((e) => e.type === 'goal');
  if (!g || g.team !== (kind === 'comeback' ? 1 - ia : ia)) return { sc: kind, i, seed, skip: g ? 'outro' : 'semgol' };
  const tl = base.timeline!;
  const ti = tl.findIndex((t) => t.ev > g.i);
  if (ti < 0 || ti >= tl.length - 2) return { sc: kind, i, seed, skip: 'fim' };
  const tick = ti + 1;
  // TAC_ONLY=1: só a tática (mentalidade e pressão), sem trocar a formação — separa o efeito da formação nova
  const tacOnly = process.env.TAC_ONLY === '1';
  const iv: Intervention[] = kind === 'comeback'
    ? [...(tacOnly ? [] : [{ tick, kind: 'formation', team: ia, formation: '3-4-3' } as Intervention]), { tick, kind: 'tactics', team: ia, settings: { ...BALANCED, mentality: 'attacking', pressing: 5 } }]
    : [...(tacOnly ? [] : [{ tick, kind: 'formation', team: ia, formation: '5-3-2' } as Intervention]), { tick, kind: 'tactics', team: ia, settings: { ...BALANCED, mentality: 'defensive', pressing: 1 } }];
  let alt: MatchOutcome;
  try { alt = run(iv); } catch { return { sc: kind, i, seed, skip: 'expulso' }; }
  const seg = (o: MatchOutcome) => {
    const t = o.timeline!, e = t[t.length - 1]!, s = t[ti]!;
    return { sh: e.s[ia][0]! - s.s[ia][0]!, xg: (e.s[ia][2]! - s.s[ia][2]!) / 100, sha: e.s[1 - ia][0]! - s.s[1 - ia][0]!, xga: (e.s[1 - ia][2]! - s.s[1 - ia][2]!) / 100, min: t.length - 1 - ti };
  };
  return { sc: kind, i, seed, minute: g.minute, base: { ...side(base, ia), seg: seg(base) }, alt: { ...side(alt, ia), seg: seg(alt) } };
};

// ---------- 4) funções determinantes ----------
function roles(i: number): Row {
  const pool = midClubs(U);
  const r = createRng(`dbg13-roles-pair-${i}`);
  const a = r.pick(pool); let b = r.pick(pool); if (b === a) b = pool[(pool.indexOf(a) + 1) % pool.length]!;
  const aHome = i % 2 === 0, ia = (aHome ? 0 : 1) as 0 | 1;
  const A = sheetFor(U, { clubId: a, formation: 'auto', tactics: BALANCED }, aHome ? 'H:' : 'A:');
  const B = sheetFor(U, { clubId: b, formation: 'auto', tactics: BALANCED }, aHome ? 'A:' : 'H:');
  const seed = `dbg13-roles-${i}`;
  const play = (s: TeamSheet) => (aHome ? simulateMatch(s, B, { seed, engine: 'v2' }) : simulateMatch(B, s, { seed, engine: 'v2' }));
  const base = play(A);
  // função exercida por cada titular de A no jogo-base (automática)
  const field = A.lineup.map((l, k) => ({ l, k })).filter((x) => x.l.slot !== 'GK');
  const pick = field[r.int(0, field.length - 1)]!;
  const now = base.players.find((p) => p.id === pick.l.player.id)!.role;
  const opts = rolesFor(pick.l.slot).filter((x) => x.id !== now);
  const to = opts[r.int(0, opts.length - 1)]!;
  const B2: TeamSheet = { ...A, lineup: A.lineup.map((l, k) => (k === pick.k ? { ...l, role: to.id } : l)) };
  const alt = play(B2);
  const sb = side(base, ia), sa = side(alt, ia);
  const pl = (o: MatchOutcome) => { const p = o.players.find((x) => x.id === pick.l.player.id)!; return { sh: p.shots, g: p.goals, as: p.assists, kp: p.keyPasses, pa: p.passes, tk: p.tackles + p.interceptions, rt: p.rating }; };
  return { sc: 'roles', i, seed, club: a, player: pick.l.player.name, slot: pick.l.slot, from: now, to: to.id, base: sb, alt: sa, pb: pl(base), pa: pl(alt) };
}

// ---------- 5) e suplementar: elencos sintéticos ----------
const GKA = ['reflexes', 'oneOnOne', 'handling', 'aerial', 'rushingOut', 'kicking'] as const;
function synthPlayer(id: string, pos: Position, mod?: { attr: string; d: number; gk?: boolean }) {
  const all = (ks: readonly string[], v = 12) => Object.fromEntries(ks.map((k) => [k, v]));
  const at = { technical: { ...all(TECH), goalkeeping: 12 }, mental: all(MENT), physical: all(PHYS), goalkeeper: all(GKA) } as Record<string, Record<string, number>>;
  if (mod && pos !== 'GK' && !mod.gk) for (const c of ['technical', 'mental', 'physical']) if (mod.attr in at[c]!) at[c]![mod.attr] = Math.min(20, at[c]![mod.attr]! + mod.d);
  // goleiro: os seis atributos específicos ("all" = os seis juntos); o geral é recalculado logo abaixo
  if (mod?.gk && pos === 'GK') for (const k of GKA) if (mod.attr === 'all' || mod.attr === k) at.goalkeeper![k] = Math.min(20, at.goalkeeper![k]! + mod.d);
  const p = { id, name: id, position: pos, secondaryPositions: [] as Position[], condition: 100, morale: 75, form: 50, sharpness: 100, attributes: at, roleFamiliarity: undefined as Record<string, number> | undefined };
  syncGoalkeeping(p.attributes as never); // goleiro: "goleiro (geral)" é derivado dos seis atributos específicos (errata do Raio-X)
  return p;
}
function synthSheet(tag: string, f: string, mod?: { attr: string; d: number; gk?: boolean }, tactics: TeamTactics = BALANCED): TeamSheet {
  const fm = getFormation(f);
  const lineup = fm.slots.map((s, k) => ({ slot: s.pos, x: s.x, y: s.y, player: synthPlayer(`${tag}${k}`, s.pos, mod) }));
  const bench = (['GK', 'CB', 'CB', 'CM', 'CM', 'LW', 'CF'] as Position[]).map((p, k) => synthPlayer(`${tag}b${k}`, p, mod));
  return { clubId: tag, name: tag, formation: fm.id, lineup, bench, tactics, cohesion: 1 } as unknown as TeamSheet;
}
function synth(i: number): Row {
  const k = i % (FORMATIONS.length * (FORMATIONS.length - 1));
  const fa = FORMATIONS[Math.floor(k / (FORMATIONS.length - 1))]!, others = FORMATIONS.filter((x) => x.id !== fa.id), fb = others[k % others.length]!;
  const aHome = Math.floor(i / 42) % 2 === 0, ia = (aHome ? 0 : 1) as 0 | 1;
  const A = synthSheet('A', fa.id), B = synthSheet('B', fb.id), seed = `dbg13-synth-${i}`;
  const o = aHome ? simulateMatch(A, B, { seed, engine: 'v2' }) : simulateMatch(B, A, { seed, engine: 'v2' });
  return { sc: 'synth', i, seed, fa: fa.id, fb: fb.id, ...side(o, ia) };
}
export const ATTR_LIST = [...ATTRS];
function attr(i: number, n: number): Row {
  const a = ATTR_LIST[Math.floor(i / n)]!, j = i % n;
  const aHome = j % 2 === 0, ia = (aHome ? 0 : 1) as 0 | 1;
  const A = synthSheet('A', '4-3-3', { attr: a, d: 4 }), B = synthSheet('B', '4-3-3'), seed = `dbg13-attr-${j}`;
  const o = aHome ? simulateMatch(A, B, { seed, engine: 'v2' }) : simulateMatch(B, A, { seed, engine: 'v2' });
  const roleOf = (s: TeamSheet) => Object.fromEntries(o.players.filter((p) => s.lineup.some((l) => l.player.id === p.id)).map((p) => [p.slot, p.role]));
  return { sc: 'attr', i, seed, attr: a, ...side(o, ia), rolesA: roleOf(A) };
}

// goleiro +4 (um atributo específico por vez, ou os seis) contra o espelho; o geral sai de syncGoalkeeping
export const GK_LIST = [...GKA, 'all'];
function gk(i: number, n: number): Row {
  const a = GK_LIST[Math.floor(i / n)]!, j = i % n;
  const aHome = j % 2 === 0, ia = (aHome ? 0 : 1) as 0 | 1;
  const A = synthSheet('A', '4-3-3', { attr: a, d: 4, gk: true }), B = synthSheet('B', '4-3-3'), seed = `dbg13-gk-${j}`;
  const o = aHome ? simulateMatch(A, B, { seed, engine: 'v2' }) : simulateMatch(B, A, { seed, engine: 'v2' });
  const g = o.players.find((p) => p.team === ia && p.slot === 'GK')!;
  return { sc: 'gk', i, seed, attr: a, ...side(o, ia), saves: o.stats[ia].saves, gkRating: g.rating, gkComp: A.lineup[0]!.player.attributes.technical.goalkeeping };
}

// ---------- execução (k-ésimo de K processos) ----------
export const COUNTS: Record<string, number> = { clubs: 8000, comeback: 3000, hold: 3000, roles: 3000, synth: 3000, attr: 1500 * ATTR_LIST.length, gk: 1500 * 7 };
if (process.argv[1]?.endsWith('battery.ts')) {
  const [, , sc, wk, out] = process.argv;
  if (!sc || !wk || !out) { console.error('uso: node lab/debug/battery.ts <clubs|comeback|hold|roles|synth|attr|gk> <k>/<K> <saída.jsonl>'); process.exit(1); }
  const [k, K] = wk.split('/').map(Number) as [number, number];
  loadUniverse(U);
  void ROLES;
  if (sc === 'comeback' || sc === 'hold') {
    // 3000 partidas válidas (o 1º gol do lado certo): o processo k tenta os jogos k, k+K, ... até completar a sua parte
    const want = Math.floor(COUNTS[sc]! / K) + (k < COUNTS[sc]! % K ? 1 : 0);
    let got = 0;
    for (let i = k; got < want; i += K) { const row = live(sc)(i)!; fs.appendFileSync(out, JSON.stringify(row) + '\n'); if (!row.skip) got++; }
  } else {
    const n = COUNTS[sc]!;
    for (let i = k; i < n; i += K) {
      // ATTR_ONLY=empenho,... (nomes dos atributos): só esses atributos no cenário attr (calibração)
      if (sc === 'attr' && process.env.ATTR_ONLY && !process.env.ATTR_ONLY.split(',').includes(ATTR_LIST[Math.floor(i / 1500)]!)) continue;
      const row = sc === 'clubs' ? clubs(i) : sc === 'roles' ? roles(i) : sc === 'synth' ? synth(i) : sc === 'gk' ? gk(i, 1500) : attr(i, 1500);
      fs.appendFileSync(out, JSON.stringify(row) + '\n');
    }
  }
}
