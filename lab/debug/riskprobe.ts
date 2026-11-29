/**
 * Risco nas costas (o mesmo do teste de roles.test.ts), com mais jogos: zagueiros agressivos + laterais ofensivos × cobertura + defensivos.
 *   node lab/debug/riskprobe.ts <início> <fim>   → imprime JSON com o xG de contra-ataque sofrido, xG sofrido e pontos de cada lado
 * Só simula: não abre save.
 */
import { simulateMatch } from '../../src/game/match-engine/engine.ts';
import { BALANCED, midClubs, sheetOf } from '../../src/tests/fixtures.ts';
import type { TeamSheet } from '../../src/game/match-engine/types.ts';
import type { Position } from '../../src/shared/types.ts';
import { K2 } from '../../src/game/match-engine/v2/engine.ts';
for (const kv of (process.env.KOV ?? '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); (K2 as Record<string, unknown>)[k!] = Number(v); }

const withRoles = (s: TeamSheet, f: (pos: Position) => string | undefined): TeamSheet =>
  ({ ...s, lineup: s.lineup.map((l) => { const r = f(l.slot as Position); return r ? { ...l, role: r } : l; }) }) as TeamSheet;
const mid = midClubs();
const pair = (i: number): [string, string] => { const h = mid[i % mid.length]!, a = mid[(i * 5 + 3) % mid.length]!; return [h, a === h ? mid[(i + 1) % mid.length]! : a]; };
const [a0, a1] = process.argv.slice(2).map(Number) as [number, number];
const out: Record<string, { cxg: number; xga: number; pts: number }> = {};
for (const [name, cb, fb] of [['alto', 'cb_agressivo', 'fb_ofensivo'], ['baixo', 'cb_cobertura', 'fb_defensivo']] as const) {
  const o = (out[name] = { cxg: 0, xga: 0, pts: 0 });
  for (let i = a0; i < a1; i++) {
    const [h, a] = pair(i);
    const home = withRoles(sheetOf(h, BALANCED, '4-4-2'), (pos) => (pos === 'CB' ? cb : pos === 'LB' || pos === 'RB' ? fb : undefined));
    const r = simulateMatch(home, sheetOf(a, BALANCED, '4-4-2'), { seed: `rk-${i}`, engine: 'v2' });
    for (const e of r.events) if ((e.type === 'shot' || e.type === 'goal') && e.team === 1) { o.xga += e.xg ?? 0; if (e.chance === 'counter') o.cxg += e.xg ?? 0; }
    o.pts += r.homeGoals > r.awayGoals ? 3 : r.homeGoals === r.awayGoals ? 1 : 0;
  }
}
console.log(JSON.stringify(out));
