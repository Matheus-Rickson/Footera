/**
 * Lados do campo para o relatório da bateria. Só simula: não abre save.
 *
 *   PART=synth|real|realswap OUT=<arquivo.json> node lab/debug/sides.ts
 *
 * - synth: elencos sintéticos (todos 12): criadas (passes decisivos + assistências) e passes por jogo de cada lado, 400 jogos;
 *   e ala forte (16) × ala fraco (8) no 3-5-2.
 * - real / realswap: 1.500 jogos entre clubes do universo calib, com os titulares no lado de origem ou trocados de lado.
 */
import fs from 'node:fs';
import { simulateMatch } from '../../src/game/match-engine/engine.ts';
import { getFormation } from '../../src/game/match-engine/formations.ts';
import { ROLES } from '../../src/game/match-engine/playerRoles.ts';
import * as U from '../core/universe.ts';
const PART = process.env.PART!, OUT = process.env.OUT!;
const BAL = { mentality: 'balanced', tempo: 3, width: 3, defensiveLine: 3, pressing: 3, buildUp: 'mixed' };
const TECH = ['finishing', 'passing', 'dribbling', 'tackling', 'marking', 'firstTouch', 'crossing', 'heading', 'longShots', 'goalkeeping'];
const MENT = ['vision', 'composure', 'decisions', 'positioning', 'workRate', 'leadership', 'aggression'];
const PHYS = ['pace', 'stamina', 'strength', 'agility', 'jumping', 'naturalFitness'];
const GKA = ['reflexes', 'oneOnOne', 'handling', 'aerial', 'rushingOut', 'kicking'];
const all = (ks: string[], v = 12) => Object.fromEntries(ks.map((k) => [k, v]));
const player = (id: string, pos: string, v = 12) => ({
  id, name: id, position: pos, secondaryPositions: [], condition: 100, morale: 75, form: 50, sharpness: 100,
  attributes: { technical: { ...all(TECH, v), goalkeeping: 12 }, mental: all(MENT, v), physical: all(PHYS), goalkeeper: all(GKA) },
  roleFamiliarity: Object.fromEntries(ROLES.map((r: any) => [r.id, 100])),
});
const sheet = (tag: string, f: string, level: Record<string, number> = {}): any => {
  const fm = getFormation(f);
  const lineup = fm.slots.map((s: any, i: number) => ({ slot: s.pos, x: s.x, y: s.y, player: player(`${tag}${i}`, s.pos, level[s.pos] ?? 12) }));
  const bench = ['GK', 'CB', 'CB', 'CM', 'CM', 'LW', 'CF'].map((p, i) => player(`${tag}b${i}`, p));
  return { clubId: tag, name: tag, formation: fm.id, lineup, bench, tactics: BAL, cohesion: 1 };
};
function involvement(a: any, slots: string[], games: number, tag: string) {
  const b = sheet('B', a.formation);
  const id = new Map(a.lineup.filter((l: any) => slots.includes(l.slot)).map((l: any) => [l.player.id, l.slot]));
  const out: any = Object.fromEntries(slots.map((s) => [s, { passes: 0, created: 0 }]));
  for (let k = 0; k < games; k++) {
    const home = k % 2 === 0;
    const r = home ? simulateMatch(a, b, { seed: `${tag}-${k}`, engine: 'v2', control: { team: 0, until: 999 } })
      : simulateMatch(b, a, { seed: `${tag}-${k}`, engine: 'v2', control: { team: 1, until: 999 } });
    for (const p of r.players) { const s = id.get(p.id) as string | undefined; if (s && p.starter) { out[s].passes += p.passes / games; out[s].created += (p.keyPasses + p.assists) / games; } }
  }
  return out;
}
const r2 = (v: number) => Math.round(v * 100) / 100;
let res: any = {};
if (PART === 'synth') {
  const N = 400;
  const eq = (f: string, l: string, r: string) => { const o = involvement(sheet('A', f), [l, r], N, `sj-${f}`); return { f, l, r, lc: r2(o[l].created), rc: r2(o[r].created), lp: r2(o[l].passes), rp: r2(o[r].passes) }; };
  res.equal = [eq('4-3-3', 'LB', 'RB'), eq('4-4-2', 'LM', 'RM'), eq('3-5-2', 'LWB', 'RWB'), eq('4-3-3', 'LW', 'RW')];
  res.strong = (['LWB', 'RWB'] as const).map((s) => { const w = s === 'LWB' ? 'RWB' : 'LWB'; const o = involvement(sheet('A', '3-5-2', { [s]: 16, [w]: 8 }), [s, w], N, `sk-${s}`);
    return { strong: s, weak: w, sp: r2(o[s].passes), wp: r2(o[w].passes), sc: r2(o[s].created), wc: r2(o[w].created) }; });
  res.n = N;
} else {
  U.loadUniverse('calib');
  const pool = U.playableClubs('calib');
  const acc: Record<string, number[]> = {};
  const N = 1500;
  for (let i = 0; i < N; i++) {
    const a = pool[i % pool.length]!, b = pool[(i * 7 + 3) % pool.length]!; if (a.id === b.id) continue;
    const A = U.sheetFor('calib', { clubId: a.id, formation: 'auto', tactics: U.BALANCED }, 'H:'), B = U.sheetFor('calib', { clubId: b.id, formation: 'auto', tactics: U.BALANCED }, 'A:');
    if (PART === 'realswap') for (const S of [A, B] as any[]) { const pairs: Record<string, string> = { LB: 'RB', LWB: 'RWB', LM: 'RM', LW: 'RW' };
      for (const [x, y] of Object.entries(pairs)) { const ia = S.lineup.findIndex((l: any) => l.slot === x), ib = S.lineup.findIndex((l: any) => l.slot === y);
        if (ia >= 0 && ib >= 0) { const pa = S.lineup[ia].player, ra = S.lineup[ia].role; S.lineup[ia] = { ...S.lineup[ia], player: S.lineup[ib].player, role: S.lineup[ib].role }; S.lineup[ib] = { ...S.lineup[ib], player: pa, role: ra }; } } }
    const r = simulateMatch(A, B, { seed: `side-${i}`, engine: 'v2' });
    for (const p of r.players.filter((x: any) => x.starter)) { const o = (acc[p.slot] ??= [0, 0, 0]); o[0] += p.keyPasses + p.assists; o[1] += p.shots; o[2]++; }
  }
  for (const s of ['LB', 'RB', 'LWB', 'RWB', 'LM', 'RM', 'LW', 'RW']) { const o = acc[s]; if (o) res[s] = { n: o[2], created: r2(o[0] / o[2]), shots: r2(o[1] / o[2]) }; }
  res.n = N;
}
fs.writeFileSync(OUT, JSON.stringify(res));
console.log(PART, 'ok');
