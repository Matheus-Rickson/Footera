/**
 * Empenho (o mesmo do teste de match-tactics.test.ts), com mais jogos: time com empenho 18 contra empenho 12, funções fixas iguais,
 * mesmas sementes com o efeito ligado (wrDef/wrPress) e desligado. Só simula: não abre save.
 *   node lab/debug/wrprobe.ts <início> <fim>   → JSON: desarmes + interceptações, xG sofrido, xG feito e pontos do time com empenho 18
 */
import { simulateMatch } from '../../src/game/match-engine/engine.ts';
import { getFormation } from '../../src/game/match-engine/formations.ts';
import { ROLES } from '../../src/game/match-engine/playerRoles.ts';
import { K2 } from '../../src/game/match-engine/v2/engine.ts';
import type { TeamSheet, TeamTactics } from '../../src/game/match-engine/types.ts';
import type { Position } from '../../src/shared/types.ts';

const BAL: TeamTactics = { mentality: 'balanced', tempo: 3, width: 3, defensiveLine: 3, pressing: 3, buildUp: 'mixed' };
const TECH = ['finishing', 'passing', 'dribbling', 'tackling', 'marking', 'firstTouch', 'crossing', 'heading', 'longShots', 'goalkeeping'];
const MENT = ['vision', 'composure', 'decisions', 'positioning', 'workRate', 'leadership', 'aggression'];
const PHYS = ['pace', 'stamina', 'strength', 'agility', 'jumping', 'naturalFitness'];
const GKA = ['reflexes', 'oneOnOne', 'handling', 'aerial', 'rushingOut', 'kicking'];
const all = (ks: string[], wr = 12) => Object.fromEntries(ks.map((k) => [k, k === 'workRate' ? wr : 12]));
const player = (id: string, pos: Position, wr = 12) => ({
  id, name: id, position: pos, secondaryPositions: [] as Position[], condition: 100, morale: 75, form: 50, sharpness: 100,
  attributes: { technical: all(TECH), mental: all(MENT, wr), physical: all(PHYS), goalkeeper: all(GKA) },
  roleFamiliarity: Object.fromEntries(ROLES.map((r) => [r.id, 100])),
});
const ROLESFIX: Partial<Record<Position, string>> = { GK: 'gk_tradicional', CB: 'cb_defensivo', LB: 'fb_defensivo', RB: 'fb_defensivo', DM: 'dm_primeiro', CM: 'cm_box', LW: 'w_aberto', RW: 'w_aberto', CF: 'cf_pivo' };
const sheet = (tag: string, wr: number, roles: Partial<Record<Position, string>> = {}): TeamSheet => {
  const fm = getFormation('4-3-3');
  const lineup = fm.slots.map((s, i) => ({ slot: s.pos, x: s.x, y: s.y, player: player(`${tag}${i}`, s.pos, wr), ...(roles[s.pos] ? { role: roles[s.pos] } : {}) }));
  const bench = (['GK', 'CB', 'CB', 'CM', 'CM', 'LW', 'CF'] as Position[]).map((p, i) => player(`${tag}b${i}`, p, wr));
  return { clubId: tag, name: tag, formation: fm.id, lineup, bench, tactics: BAL, cohesion: 1 } as unknown as TeamSheet;
};
const [a0, a1] = process.argv.slice(2).map(Number) as [number, number];
const run = () => {
  const o = { def: 0, xga: 0, xgf: 0, pts: 0 };
  for (let k = a0; k < a1; k++) {
    const home = k % 2 === 0, Aw = sheet('A', 18, ROLESFIX), Bw = sheet('B', 12);
    const r = home ? simulateMatch(Aw, Bw, { seed: `wr-${k}`, engine: 'v2' }) : simulateMatch(Bw, Aw, { seed: `wr-${k}`, engine: 'v2' });
    const i = home ? 0 : 1, s = r.stats[i], t = r.stats[1 - i];
    const gf = home ? r.homeGoals : r.awayGoals, ga = home ? r.awayGoals : r.homeGoals;
    o.def += s.tackles + s.interceptions; o.xga += t.xg; o.xgf += s.xg; o.pts += gf > ga ? 3 : gf === ga ? 1 : 0;
  }
  return o;
};
const on = run();
const old = { wrDef: K2.wrDef, wrPress: K2.wrPress };
Object.assign(K2, { wrDef: 0, wrPress: 0 });
const off = run();
Object.assign(K2, old);
console.log(JSON.stringify({ on, off }));
