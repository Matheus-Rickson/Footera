// Harness do debug do motor: elencos sintéticos uniformes + condições pareadas (usado por rolebal.ts). Só simula: não abre save.
import { simulateMatch } from '../../src/game/match-engine/engine.ts';
import { getFormation, FORMATIONS } from '../../src/game/match-engine/formations.ts';
import { ROLES } from '../../src/game/match-engine/playerRoles.ts';
import { overallFor } from '../../src/game/world/overall.ts';
export { FORMATIONS, ROLES };

export const TECH = ['finishing', 'passing', 'dribbling', 'tackling', 'marking', 'firstTouch', 'crossing', 'heading', 'longShots'];
export const MENT = ['vision', 'composure', 'decisions', 'positioning', 'workRate', 'leadership', 'aggression'];
export const PHYS = ['pace', 'stamina', 'strength', 'agility', 'jumping', 'naturalFitness'];
export const GKA = ['reflexes', 'oneOnOne', 'handling', 'aerial', 'rushingOut', 'kicking', 'goalkeeping'];
const CAT: Record<string, string> = {};
for (const a of TECH) CAT[a] = 'technical'; CAT.goalkeeping = 'technical';
for (const a of MENT) CAT[a] = 'mental';
for (const a of PHYS) CAT[a] = 'physical';
for (const a of ['reflexes', 'oneOnOne', 'handling', 'aerial', 'rushingOut', 'kicking']) CAT[a] = 'goalkeeper';

export type Group = 'ALL' | 'OUT' | 'GK' | 'DEF' | 'MID' | 'ATT' | 'CF';
const LINE: Record<string, Group> = { GK: 'GK', CB: 'DEF', LB: 'DEF', RB: 'DEF', LWB: 'DEF', RWB: 'DEF', DM: 'MID', CM: 'MID', LM: 'MID', RM: 'MID', AM: 'ATT', LW: 'ATT', RW: 'ATT', SS: 'ATT', CF: 'ATT', ST: 'ATT' };
export const lineOf = (pos: string): Group => LINE[pos]!;
const inGroup = (pos: string, g: Group) => g === 'ALL' || (g === 'OUT' ? pos !== 'GK' : g === 'CF' ? pos === 'CF' : LINE[pos] === g);

/** mod: soma `d` ao atributo `attr` (ou a toda a categoria `cat`) dos jogadores do grupo */
export interface Mod { g: Group; attr?: string; cat?: 'technical' | 'mental' | 'physical'; d: number }
export interface TeamSpec { f: string; base?: number; mods?: Mod[]; roles?: Record<string, string>; fam?: number; tactics?: Record<string, unknown> }

const clamp20 = (v: number) => Math.max(1, Math.min(20, v));
function player(id: string, pos: string, spec: TeamSpec) {
  const b = spec.base ?? 12;
  const at: any = { technical: {}, mental: {}, physical: {}, goalkeeper: {} };
  for (const a of TECH) at.technical[a] = b; at.technical.goalkeeping = b;
  for (const a of MENT) at.mental[a] = b;
  for (const a of PHYS) at.physical[a] = b;
  for (const a of ['reflexes', 'oneOnOne', 'handling', 'aerial', 'rushingOut', 'kicking']) at.goalkeeper[a] = b;
  for (const m of spec.mods ?? []) {
    if (!inGroup(pos, m.g)) continue;
    if (m.attr) at[CAT[m.attr]!][m.attr] = clamp20(at[CAT[m.attr]!][m.attr] + m.d);
    else if (m.cat) for (const k of Object.keys(at[m.cat])) if (k !== 'goalkeeping') at[m.cat][k] = clamp20(at[m.cat][k] + m.d);
  }
  const fam: Record<string, number> = {};
  for (const r of ROLES) fam[r.id] = spec.fam ?? 100;
  return { id, name: id, position: pos, secondaryPositions: [], attributes: at, condition: 100, morale: 75, form: 50, sharpness: 100, roleFamiliarity: fam };
}

const BAL = { mentality: 'balanced', tempo: 3, width: 3, defensiveLine: 3, pressing: 3, buildUp: 'mixed' };
export function sheetOf(spec: TeamSpec, tag: string) {
  const f = getFormation(spec.f);
  const lineup = f.slots.map((s: any, i: number) => ({ slot: s.pos, x: s.x, y: s.y, player: player(`${tag}${i}`, s.pos, spec), ...(spec.roles?.[s.pos] ? { role: spec.roles[s.pos] } : {}) }));
  const benchPos = ['GK', 'CB', f.slots[1].pos, 'CM', f.slots[8].pos, f.slots[9].pos, f.slots[10].pos];
  const bench = benchPos.map((p, i) => player(`${tag}b${i}`, p, spec));
  return { clubId: tag, name: tag, formation: f.id, lineup, bench, tactics: { ...BAL, ...(spec.tactics ?? {}) }, cohesion: 1 };
}
/** força média do time titular (0–100, a mesma régua do jogo) */
export const teamOverall = (spec: TeamSpec) => { const s = sheetOf(spec, 'o'); return s.lineup.reduce((a: number, l: any) => a + overallFor(l.player.attributes, l.slot), 0) / 11; };

export interface Cond { id: string; sec: string; label: string; a: TeamSpec; b: TeamSpec; n: number; base?: string; focus?: string[]; meta?: Record<string, unknown> }

const TS = ['shots', 'shotsOnTarget', 'xg', 'passes', 'passesCompleted', 'tackles', 'interceptions', 'fouls', 'yellowCards', 'corners', 'offsides', 'possession', 'saves'] as const;
const PS = ['goals', 'assists', 'shots', 'xg', 'passes', 'passesCompleted', 'keyPasses', 'tackles', 'interceptions', 'fouls', 'minutes'] as const;

/** SEEDOFF=n desloca as sementes (dbg-<k + n>): amostra independente para juntar a uma bateria anterior */
const SEEDOFF = Number(process.env.SEEDOFF ?? 0);
export function runCond(c: Cond) {
  const A = sheetOf(c.a, 'A'), B = sheetOf(c.b, 'B');
  const pts: number[] = [], gd: number[] = [], xgd: number[] = [];
  const tA: Record<string, number> = {}, tB: Record<string, number> = {}, pl: Record<string, number> = {};
  let gf = 0, ga = 0, homePts = 0, awayPts = 0, anom = 0, ms = 0;
  for (let k = 0; k < c.n; k++) {
    const aHome = k % 2 === 0;
    const t0 = performance.now();
    const r = aHome ? simulateMatch(A, B, { seed: `dbg-${k + SEEDOFF}`, engine: 'v2' }) : simulateMatch(B, A, { seed: `dbg-${k + SEEDOFF}`, engine: 'v2' });
    ms += performance.now() - t0;
    const ia = aHome ? 0 : 1;
    const g1 = ia === 0 ? r.homeGoals : r.awayGoals, g2 = ia === 0 ? r.awayGoals : r.homeGoals;
    const p = g1 > g2 ? 3 : g1 === g2 ? 1 : 0;
    pts.push(p); gd.push(g1 - g2); xgd.push(r.stats[ia].xg - r.stats[1 - ia].xg);
    gf += g1; ga += g2; if (aHome) homePts += p; else awayPts += p;
    for (const s of TS) { tA[s] = (tA[s] ?? 0) + (r.stats[ia] as any)[s]; tB[s] = (tB[s] ?? 0) + (r.stats[1 - ia] as any)[s]; }
    if (Math.abs(r.stats[0].possession + r.stats[1].possession - 100) > 1 || r.homeGoals < 0 || r.homeGoals > 15) anom++;
    if (c.focus) for (const pr of r.players) if (pr.team === ia && pr.starter && c.focus.includes(pr.slot)) for (const s of PS) pl[s] = (pl[s] ?? 0) + (pr as any)[s];
  }
  const n = c.n;
  const per = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v / n]));
  return { id: c.id, n, pts, gd, xgd, gf: gf / n, ga: ga / n, homePpg: homePts / Math.ceil(n / 2), awayPpg: awayPts / Math.floor(n / 2), tA: per(tA), tB: per(tB), pl: c.focus ? per(pl) : null, anom, ms: ms / n };
}
