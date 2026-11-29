/**
 * Equilíbrio das funções: cada função nas vagas da sua posição contra o espelho (função automática). Só simula: não abre save.
 *
 *   node lab/debug/rolebal.ts <k>/<K> <n jogos por função> <saída.jsonl>
 *
 * Cada posição tem também a linha "<pos>:auto" (espelho idêntico, função automática dos dois lados, mesmas sementes): o saldo de cada
 * função é medido relativo a ela (lab/debug/analyze.ts). Variáveis de calibração (só neste processo, nunca gravam nada):
 * - KOV=nome=valor,... sobrescreve constantes K2 do motor v2;
 * - ROV=funcao.campo.sub=valor,... sobrescreve o fx de uma função;
 * - ONLY=CB,FB,... só essas posições; ROLES_ONLY=1 sem a referência; AUTO_ONLY=1 só a referência;
 * - SEEDOFF=n desloca as sementes (lib.ts): amostra independente; a análise junta as linhas da mesma função.
 */
import fs from 'node:fs';
import { runCond, ROLES, type TeamSpec } from './lib.ts';
import { K2 } from '../../src/game/match-engine/v2/engine.ts';
import { roleById } from '../../src/game/match-engine/playerRoles.ts';
for (const kv of (process.env.KOV ?? '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); (K2 as Record<string, unknown>)[k!] = Number(v); }
for (const kv of (process.env.ROV ?? '').split(',').filter(Boolean)) {
  const [k, v] = kv.split('='); const [r, ...path] = k!.split('.');
  let o: any = roleById(r!)!.fx; for (const p of path.slice(0, -1)) o = (o[p] ??= {}); o[path.at(-1)!] = Number(v);
}
const ROLE_POS: Array<{ key: string; f: string; pos: string[] }> = [
  { key: 'GK', f: '4-3-3', pos: ['GK'] }, { key: 'CB', f: '4-3-3', pos: ['CB'] }, { key: 'FB', f: '4-3-3', pos: ['LB', 'RB'] },
  { key: 'WB', f: '3-5-2', pos: ['LWB', 'RWB'] }, { key: 'DM', f: '4-2-3-1', pos: ['DM'] }, { key: 'CM', f: '4-3-3', pos: ['CM'] },
  { key: 'WM', f: '4-4-2', pos: ['LM', 'RM'] }, { key: 'AM', f: '4-2-3-1', pos: ['AM'] }, { key: 'W', f: '4-3-3', pos: ['LW', 'RW'] },
  { key: 'SS', f: '5-3-2', pos: ['SS'] }, { key: 'CF', f: '4-3-3', pos: ['CF'] },
];
const only = (process.env.ONLY ?? '').split(',').filter(Boolean);
const conds: any[] = [];
for (const rp of ROLE_POS) {
  if (only.length && !only.includes(rp.key)) continue;
  const opp: TeamSpec = { f: rp.f };
  // referência da posição: espelho idêntico (função automática dos dois lados); o equilíbrio de cada função é medido relativo a ela
  if (process.env.ROLES_ONLY !== '1') conds.push({ id: `${rp.key}:auto`, sec: 'role', label: 'auto', a: { f: rp.f }, b: opp, n: 0, focus: rp.pos });
  if (process.env.AUTO_ONLY === '1') continue;
  for (const r of ROLES.filter((x: any) => x.positions.includes(rp.pos[0]))) conds.push({ id: `${rp.key}:${r.id}`, sec: 'role', label: r.name, a: { f: rp.f, roles: Object.fromEntries(rp.pos.map((p) => [p, r.id])) }, b: opp, n: 0, focus: rp.pos });
}
const [, , wk, nArg, out] = process.argv;
if (!wk || !nArg || !out) { console.error('uso: node lab/debug/rolebal.ts <k>/<K> <n> <saída.jsonl>'); process.exit(1); }
const [k, K] = wk.split('/').map(Number) as [number, number];
const n = Number(nArg);
for (let i = k; i < conds.length; i += K) {
  const c = { ...conds[i], n };
  const r = runCond(c);
  const m = r.gd.reduce((a: number, b: number) => a + b, 0) / n;
  const sd = Math.sqrt(r.gd.reduce((a: number, b: number) => a + (b - m) ** 2, 0) / (n - 1));
  const per = r.pl ? Object.fromEntries(Object.entries(r.pl).map(([a, v]) => [a, Math.round((v as number) / c.focus.length * 100) / 100])) : null;
  fs.appendFileSync(out, JSON.stringify({ id: c.id, n, gd: m, se: sd / Math.sqrt(n), gf: r.gf, ga: r.ga, sh: r.tA.shots, sha: r.tB.shots, pl: per }) + '\n');
}
