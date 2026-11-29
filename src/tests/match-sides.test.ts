import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateMatch } from '../game/match-engine/engine.ts';
import { getFormation } from '../game/match-engine/formations.ts';
import { ROLES } from '../game/match-engine/playerRoles.ts';
import type { TeamSheet, TeamTactics } from '../game/match-engine/types.ts';
import type { Position } from '../shared/types.ts';

// v0.13.1 — o lado do campo não decide quanto um ala joga; os atributos decidem. Elencos sintéticos (todos os atributos 12), time 0 sem
// a IA (não troca de formação no meio do jogo: a estatística fica na vaga de origem).
const BAL: TeamTactics = { mentality: 'balanced', tempo: 3, width: 3, defensiveLine: 3, pressing: 3, buildUp: 'mixed' };
const TECH = ['finishing', 'passing', 'dribbling', 'tackling', 'marking', 'firstTouch', 'crossing', 'heading', 'longShots', 'goalkeeping'];
const MENT = ['vision', 'composure', 'decisions', 'positioning', 'workRate', 'leadership', 'aggression'];
const PHYS = ['pace', 'stamina', 'strength', 'agility', 'jumping', 'naturalFitness'];
const GKA = ['reflexes', 'oneOnOne', 'handling', 'aerial', 'rushingOut', 'kicking'];
const all = (ks: string[], v = 12) => Object.fromEntries(ks.map((k) => [k, v]));
const player = (id: string, pos: Position, v = 12) => ({
  id, name: id, position: pos, secondaryPositions: [] as Position[], condition: 100, morale: 75, form: 50, sharpness: 100,
  attributes: { technical: { ...all(TECH, v), goalkeeping: 12 }, mental: all(MENT, v), physical: all(PHYS), goalkeeper: all(GKA) },
  roleFamiliarity: Object.fromEntries(ROLES.map((r) => [r.id, 100])),
});
/** `level`: técnica e mental de uma vaga (as outras com 12) */
const sheet = (tag: string, f: string, level: Partial<Record<Position, number>> = {}): TeamSheet => {
  const fm = getFormation(f);
  const lineup = fm.slots.map((s, i) => ({ slot: s.pos, x: s.x, y: s.y, player: player(`${tag}${i}`, s.pos, level[s.pos] ?? 12) }));
  const bench = (['GK', 'CB', 'CB', 'CM', 'CM', 'LW', 'CF'] as Position[]).map((p, i) => player(`${tag}b${i}`, p));
  return { clubId: tag, name: tag, formation: fm.id, lineup, bench, tactics: BAL, cohesion: 1 } as unknown as TeamSheet;
};
/** passes e (passes decisivos + assistências) por jogo das vagas pedidas do time A, em casa e fora, sem a IA no time A */
function involvement(a: TeamSheet, slots: Position[], games: number, tag: string) {
  const b = sheet('B', a.formation);
  const id = new Map(a.lineup.filter((l) => slots.includes(l.slot)).map((l) => [l.player.id, l.slot]));
  const out = Object.fromEntries(slots.map((s) => [s, { passes: 0, created: 0 }])) as Record<string, { passes: number; created: number }>;
  for (let k = 0; k < games; k++) {
    const home = k % 2 === 0;
    const r = home ? simulateMatch(a, b, { seed: `${tag}-${k}`, engine: 'v2', control: { team: 0, until: 999 } })
      : simulateMatch(b, a, { seed: `${tag}-${k}`, engine: 'v2', control: { team: 1, until: 999 } });
    for (const p of r.players) { const s = id.get(p.id); if (s && p.starter) { out[s]!.passes += p.passes / games; out[s]!.created += (p.keyPasses + p.assists) / games; } }
  }
  return out;
}

test('Lados: com atributos iguais, escanteio, falta e pênalti não ficam sempre com o primeiro da escalação (o lateral esquerdo)', () => {
  const r = involvement(sheet('A', '4-3-3'), ['LB', 'RB'], 60, 'sd1');
  // até a v0.13: lateral esquerdo 1,46 passe decisivo por jogo (todos os escanteios) × direito 0,00
  const tot = r.LB!.created + r.RB!.created;
  assert.ok(r.LB!.created > tot * 0.25 && r.RB!.created > tot * 0.25, `passes decisivos + assistências: esquerdo ${r.LB!.created.toFixed(2)} × direito ${r.RB!.created.toFixed(2)}`);
});

test('Lados: o segundo atacante joga do lado da bola — no 4-4-2 com atributos iguais os dois meias abertos criam parecido', () => {
  const r = involvement(sheet('A', '4-4-2'), ['LM', 'RM'], 100, 'sd2');
  // até a v0.13: meia esquerdo 4,03 × direito 2,27 (1,78); com o SA do lado da bola (150 jogos): 2,58 × 2,76
  const ratio = r.LM!.created / r.RM!.created;
  assert.ok(ratio < 1.4 && ratio > 1 / 1.4, `passes decisivos + assistências: esquerdo ${r.LM!.created.toFixed(2)} × direito ${r.RM!.created.toFixed(2)}`);
});

test('Lados: o peso do ala vem dos atributos — o melhor recebe mais a bola e cria mais, de qualquer lado', () => {
  for (const [strong, weak] of [['LWB', 'RWB'], ['RWB', 'LWB']] as const) {
    const r = involvement(sheet('A', '3-5-2', { [strong]: 16, [weak]: 8 }), [strong, weak], 60, `sd3-${strong}`);
    // medido (100 jogos, recvQ 0,001): forte 64,6 passes e 2,17 criadas × fraco 41,8 e 0,37; sem o peso do receptor (recvQ 0), 48,8 × 54,4
    // (funções recalibradas, 400 jogos: forte à esquerda 61,7 × 42,3; forte à direita 56,5 × 48,3 = 1,17 — sobra um viés leve para a
    // esquerda, 55,8 × 50,2 com atributos iguais; limite 1,2 → 1,1, que ainda pega a mutação recvQ 0)
    assert.ok(r[strong]!.passes > r[weak]!.passes * 1.1, `passes: ${strong} (16) ${r[strong]!.passes.toFixed(1)} × ${weak} (8) ${r[weak]!.passes.toFixed(1)}`);
    assert.ok(r[strong]!.created > r[weak]!.created * 2, `criadas: ${strong} ${r[strong]!.created.toFixed(2)} × ${weak} ${r[weak]!.created.toFixed(2)}`);
  }
});

test('Lados: no 3-5-2 com atributos iguais os dois alas criam parecido (o segundo atacante ataca a área pelo lado da bola)', () => {
  const r = involvement(sheet('A', '3-5-2'), ['LWB', 'RWB'], 400, 'sd4');
  // v0.13.1 (400 jogos): sem a corrida do SS pelo lado da bola, esquerdo 0,81 × direito 0,61 (1,33); com ela, 0,71 × 0,62 (1,15)
  const ratio = r.LWB!.created / r.RWB!.created;
  assert.ok(ratio < 1.25 && ratio > 1 / 1.25, `passes decisivos + assistências: esquerdo ${r.LWB!.created.toFixed(2)} × direito ${r.RWB!.created.toFixed(2)}`);
  // passes: sem a bola o SA do adversário ficava na faixa da âncora (à esquerda dele) e só atrapalhava o nosso ala direito — 55,0 × 50,1
  // (1,10, 400 jogos); do lado da bola (ssDefSide 1), 52,9 × 52,2. Com as fases do movimento próprio sorteadas: 54,1 × 51,4 (1,05) sem
  // ssDefSide e 52,2 × 51,9 (1,01) com ele
  const pr = r.LWB!.passes / r.RWB!.passes;
  assert.ok(pr < 1.035 && pr > 1 / 1.035, `passes: esquerdo ${r.LWB!.passes.toFixed(1)} × direito ${r.RWB!.passes.toFixed(1)}`);
});
