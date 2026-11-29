import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateMatch } from '../game/match-engine/engine.ts';
import { getFormation } from '../game/match-engine/formations.ts';
import { ROLES } from '../game/match-engine/playerRoles.ts';
import { K2 } from '../game/match-engine/v2/engine.ts';
import { decodeTrack } from '../game/match-engine/v2/track.ts';
import { BALANCED, midClubs, sheetOf } from './fixtures.ts';
import { HEAT_H, HEAT_W, type Intervention, type MatchOutcome, type TeamSheet, type TeamTactics } from '../game/match-engine/types.ts';
import type { Position } from '../shared/types.ts';

// v0.13 — mudanças táticas perceptíveis. Elencos sintéticos iguais (todos os atributos 12) e reprises com a mesma semente: o jogo é
// idêntico até a intervenção, então a diferença depois dela é efeito da mudança (contrafactual exato), não sorte.
const BAL: TeamTactics = { mentality: 'balanced', tempo: 3, width: 3, defensiveLine: 3, pressing: 3, buildUp: 'mixed' };
const TECH = ['finishing', 'passing', 'dribbling', 'tackling', 'marking', 'firstTouch', 'crossing', 'heading', 'longShots', 'goalkeeping'];
const MENT = ['vision', 'composure', 'decisions', 'positioning', 'workRate', 'leadership', 'aggression'];
const PHYS = ['pace', 'stamina', 'strength', 'agility', 'jumping', 'naturalFitness'];
const GKA = ['reflexes', 'oneOnOne', 'handling', 'aerial', 'rushingOut', 'kicking'];
const all = (ks: string[]) => Object.fromEntries(ks.map((k) => [k, 12]));
const player = (id: string, pos: Position) => ({
  id, name: id, position: pos, secondaryPositions: [] as Position[], condition: 100, morale: 75, form: 50, sharpness: 100,
  attributes: { technical: all(TECH), mental: all(MENT), physical: all(PHYS), goalkeeper: all(GKA) },
  roleFamiliarity: Object.fromEntries(ROLES.map((r) => [r.id, 100])),
});
const sheet = (tag: string, f: string, roles: Partial<Record<Position, string>> = {}, tactics: TeamTactics = BAL): TeamSheet => {
  const fm = getFormation(f);
  const lineup = fm.slots.map((s, i) => ({ slot: s.pos, x: s.x, y: s.y, player: player(`${tag}${i}`, s.pos), ...(roles[s.pos] ? { role: roles[s.pos] } : {}) }));
  const bench = (['GK', 'CB', 'CB', 'CM', 'CM', 'LW', 'CF'] as Position[]).map((p, i) => player(`${tag}b${i}`, p));
  return { clubId: tag, name: tag, formation: fm.id, lineup, bench, tactics, cohesion: 1 } as unknown as TeamSheet;
};
const A = sheet('A', '4-2-3-1'), B = sheet('B', '4-2-3-1');

/** jogos em que o time 0 sofre (ou faz) o 1º gol: base e reprise com a mudança no minuto seguinte; soma chutes e xG dali ao fim */
function afterFirstGoal(trigger: 'conceded' | 'scored', change: (tick: number) => Intervention[], games: number) {
  const acc: { base: [number, number, number, number]; alt: [number, number, number, number] } = { base: [0, 0, 0, 0], alt: [0, 0, 0, 0] };
  let used = 0;
  for (let k = 0; used < games && k < games * 5; k++) {
    const seed = `tactics-${trigger}-${k}`, control = { team: 0 as const, until: 999 };
    const base = simulateMatch(A, B, { seed, engine: 'v2', timeline: true, control });
    const g = base.events.find((e) => e.type === 'goal');
    if (!g || g.team !== (trigger === 'conceded' ? 1 : 0)) continue;
    const ti = base.timeline!.findIndex((t) => t.ev > g.i);
    if (ti < 0 || ti >= 75) continue;
    let alt: MatchOutcome;
    try { alt = simulateMatch(A, B, { seed, engine: 'v2', timeline: true, control, interventions: change(ti + 1) }); } catch { continue; } // expulso: a formação não muda
    used++;
    for (const [o, r] of [[acc.base, base], [acc.alt, alt]] as const) {
      const tl = r.timeline!, end = tl[tl.length - 1]!, st = tl[ti]!;
      o[0] += end.s[0][0]! - st.s[0][0]!; o[1] += end.s[0][2]! - st.s[0][2]!; o[2] += end.s[1][0]! - st.s[1][0]!; o[3] += end.s[1][2]! - st.s[1][2]!;
    }
  }
  const ratio = (i: number) => acc.alt[i]! / acc.base[i]!;
  return { used, shots: ratio(0), xg: ratio(1), shotsAg: ratio(2), xgAg: ratio(3) };
}

test('Tática ao vivo: ataque total ao sofrer o gol (3-4-3, ofensiva, pressão 5) chuta muito mais, cria mais e cede mais', () => {
  const r = afterFirstGoal('conceded', (tick) => [
    { tick, kind: 'formation', team: 0, formation: '3-4-3' },
    { tick, kind: 'tactics', team: 0, settings: { ...BAL, mentality: 'attacking', pressing: 5 } },
  ], 160);
  assert.ok(r.used >= 120, `jogos válidos: ${r.used}`);
  // meta "forte e com risco": ~+50% de finalizações, +40% de xG a favor e +30% de xG contra (bateria de 500 jogos: +46%, +52%, +57%)
  assert.ok(r.shots > 1.25, `finalizações depois da mudança: ×${r.shots.toFixed(2)}`);
  assert.ok(r.xg > 1.2, `xG a favor: ×${r.xg.toFixed(2)}`);
  assert.ok(r.xgAg > 1.1, `xG contra (o risco): ×${r.xgAg.toFixed(2)}`);
});

test('Tática ao vivo: retranca ao fazer o gol (5-3-2, defensiva, pressão 1) ataca menos e cede menos', () => {
  const r = afterFirstGoal('scored', (tick) => [
    { tick, kind: 'formation', team: 0, formation: '5-3-2' },
    { tick, kind: 'tactics', team: 0, settings: { ...BAL, mentality: 'defensive', pressing: 1 } },
  ], 160);
  assert.ok(r.used >= 120, `jogos válidos: ${r.used}`);
  // bateria de 500 jogos: finalizações −40%, xG a favor −32%, xG contra −27%
  assert.ok(r.shots < 0.8, `finalizações depois da mudança: ×${r.shots.toFixed(2)}`);
  assert.ok(r.xgAg < 0.88, `xG contra: ×${r.xgAg.toFixed(2)}`);
});

test('IA: perdendo, vai à ofensiva aos 60\', muda para uma formação mais ofensiva aos 70\' e pressiona mais aos 75\'', () => {
  let seen = 0, mentality60 = 0, formation70 = 0, press75 = 0;
  for (let k = 0; k < 120 && seen < 25; k++) {
    const r = simulateMatch(A, B, { seed: `ai-${k}`, engine: 'v2', timeline: true });
    const tl = r.timeline!;
    const at = (m: number) => tl.find((t) => t.minute === m && !t.label.includes('+'));
    const t59 = at(59), t70 = at(70);
    if (!t59 || !t70) continue;
    const goalsTo = (i: number, side: 0 | 1) => r.events.slice(0, i).filter((e) => e.type === 'goal' && e.team === side).length;
    // time da casa perdendo por 1–2 do minuto 59 ao 70 (sem gol no meio)
    const d59 = goalsTo(t59.ev, 0) - goalsTo(t59.ev, 1), d70 = goalsTo(t70.ev, 0) - goalsTo(t70.ev, 1);
    if (!(d59 < 0 && d59 >= -2 && d70 === d59)) continue;
    seen++;
    const ev = r.events.filter((e) => e.team === 0);
    if (ev.some((e) => e.type === 'tactics_change' && e.minute === 60 && e.tactics?.mentality === 'attacking')) mentality60++;
    if (ev.some((e) => e.type === 'formation_change' && e.minute === 70 && e.detail === '4-2-3-1>4-3-3')) formation70++;
    if (ev.some((e) => e.type === 'tactics_change' && e.minute >= 75 && (e.tactics?.pressing ?? 0) >= 4)) press75++;
  }
  assert.ok(seen >= 10, `jogos com o mandante perdendo dos 59 aos 70: ${seen}`);
  assert.equal(mentality60, seen, 'ofensiva aos 60 em todos');
  assert.ok(formation70 >= seen - 2, `4-2-3-1 → 4-3-3 aos 70: ${formation70} de ${seen} (com expulso a formação não muda)`);
  assert.ok(press75 >= seen * 0.6, `pressão +1 a partir dos 75: ${press75} de ${seen}`);
});

test('IA: vencendo por um nos 10 minutos finais, fecha o jogo (defensiva)', () => {
  let seen = 0, closed = 0;
  for (let k = 0; k < 150 && seen < 20; k++) {
    const r = simulateMatch(A, B, { seed: `ai-hold-${k}`, engine: 'v2', timeline: true });
    const t80 = r.timeline!.find((t) => t.minute === 80 && !t.label.includes('+'));
    if (!t80) continue;
    const g = (s: 0 | 1) => r.events.slice(0, t80.ev).filter((e) => e.type === 'goal' && e.team === s).length;
    // o placar de antes do minuto 80 é o do momento da decisão (a IA decide no começo do minuto)
    const prev = r.timeline!.find((t) => t.minute === 79 && !t.label.includes('+'))!;
    const gp = (s: 0 | 1) => r.events.slice(0, prev.ev).filter((e) => e.type === 'goal' && e.team === s).length;
    if (gp(0) - gp(1) !== 1 || g(0) - g(1) !== 1) continue;
    seen++;
    if (r.events.some((e) => e.team === 0 && e.type === 'tactics_change' && e.minute === 80 && e.tactics?.mentality === 'defensive')) closed++;
  }
  assert.ok(seen >= 8, `jogos com o mandante vencendo por um aos 80: ${seen}`);
  assert.equal(closed, seen);
});

/** distância média (em linhas da grade) do centro do campo no mapa de calor: menor = joga mais por dentro */
const offCenter = (heat: string) => {
  const b = Buffer.from(heat, 'base64');
  let s = 0, w = 0;
  for (let r = 0; r < HEAT_H; r++) for (let c = 0; c < HEAT_W; c++) { const v = b[r * HEAT_W + c]!; s += v * Math.abs(r - (HEAT_H - 1) / 2); w += v; }
  return s / Math.max(1, w);
};
test('Funções novas: lateral invertido joga mais por dentro; meia de pressão desarma e intercepta mais', () => {
  const games = 40;
  const run = (roles: Partial<Record<Position, string>>, slot: Position) => {
    let center = 0, def = 0, n = 0;
    for (let k = 0; k < games; k++) {
      const r = simulateMatch(sheet('A', '4-2-3-1', roles), B, { seed: `role-new-${k}`, engine: 'v2', detail: true });
      for (const p of r.players.filter((x) => x.team === 0 && x.starter && x.slot === slot)) { center += offCenter(r.detail!.players[p.id]!.heat); def += p.tackles + p.interceptions; n++; }
    }
    return { center: center / n, def: def / n };
  };
  const inv = run({ LB: 'fb_invertido', RB: 'fb_invertido' }, 'LB'), dfb = run({ LB: 'fb_defensivo', RB: 'fb_defensivo' }, 'LB');
  assert.ok(inv.center < dfb.center - 0.15, `distância ao centro: invertido ${inv.center.toFixed(2)} × defensivo ${dfb.center.toFixed(2)}`);
  const pr = run({ AM: 'am_pressao' }, 'AM'), cl = run({ AM: 'am_classico' }, 'AM');
  assert.ok(pr.def > cl.def * 1.2, `desarmes + interceptações: pressão ${pr.def.toFixed(2)} × clássico ${cl.def.toFixed(2)}`);
});

/** roda f com constantes do motor trocadas e restaura (contrafactual do mecanismo: mesmas sementes, só o mecanismo desligado) */
function without<T>(kv: Partial<typeof K2>, f: () => T): T {
  const old = Object.fromEntries(Object.keys(kv).map((k) => [k, (K2 as Record<string, number>)[k]]));
  Object.assign(K2, kv);
  try { return f(); } finally { Object.assign(K2, old); }
}

test('Contra-ataque: quem ataca com tudo e perde a bola com muita gente à frente dela cede contra-ataques mais perigosos', () => {
  // clubes médios de verdade: com os elencos sintéticos iguais os contra-ataques são raros demais para medir
  const mid = midClubs(), ATT: TeamTactics = { ...BALANCED, mentality: 'attacking', pressing: 5 };
  const counterXgAgainst = () => {
    let xg = 0;
    for (let k = 0; k < 300; k++) for (const e of simulateMatch(sheetOf(mid[k % mid.length]!, ATT, '4-3-3'), sheetOf(mid[(k + 3) % mid.length]!, BALANCED, '4-3-3'), { seed: `pr-${k}`, engine: 'v2' }).events) if ((e.type === 'shot' || e.type === 'goal') && e.team === 1 && e.chance === 'counter') xg += e.xg ?? 0;
    return xg;
  };
  const on = counterXgAgainst(), off = without({ expo: 0, expoProg: 0 }, counterXgAgainst);
  // clubes médios, 150 jogos: 8,7 × 6,7 (+30%) na primeira medição; com 450 jogos o efeito fica entre +10% e +16% (o caos do motor muda
  // muito a amostra de 150). Sem o mecanismo as duas medições são idênticas (razão 1), então o limite baixo ainda pega a mutação.
  assert.ok(on > off * 1.05, `xG de contra-ataque sofrido: ${on.toFixed(1)} com a exposição × ${off.toFixed(1)} sem`);
});

test('Ataque total: quem ataca com tudo (ofensiva e pressão alta) fica mais exposto ao contra-ataque que o time equilibrado', () => {
  // v0.13.1: a exposição de quem perde a bola é multiplicada por 1 + expoMt (ofensiva) + expoPress × (pressão − 3); equilibrado não muda
  const mid = midClubs(), ATT: TeamTactics = { ...BALANCED, mentality: 'attacking', pressing: 5 };
  const counterXg = (tac: TeamTactics) => {
    let xg = 0;
    for (let k = 0; k < 300; k++) for (const e of simulateMatch(sheetOf(mid[k % mid.length]!, tac, '4-3-3'), sheetOf(mid[(k + 3) % mid.length]!, BALANCED, '4-3-3'), { seed: `ta-${k}`, engine: 'v2' }).events) if ((e.type === 'shot' || e.type === 'goal') && e.team === 1 && e.chance === 'counter') xg += e.xg ?? 0;
    return xg;
  };
  const on = counterXg(ATT), off = without({ expoMt: 0, expoPress: 0 }, () => counterXg(ATT));
  // medido (300 jogos, antes da calibração final, com expo 0,04): 22,7 × 13,5 (+68%). Com o time equilibrado: 8,1 × 8,5 — o multiplicador não vale para ele; a diferença vem da IA
  // do adversário, que perdendo vai à ofensiva e fica exposta, mudando o jogo dali em diante.
  assert.ok(on > off * 1.15, `xG de contra-ataque sofrido no ataque total: ${on.toFixed(1)} com o multiplicador × ${off.toFixed(1)} sem`);
});

test('Empenho: sem a bola, quem tem mais empenho recompõe mais rápido e pressiona mais forte (empenho 12 é neutro)', () => {
  // v0.13.1: antes o motor não lia o empenho (só pesava na escolha da função). Time com empenho 18 contra empenho 12, funções fixas
  // iguais (para não misturar a troca automática de função), mesmas sementes com o efeito ligado e desligado.
  const withWr = (tag: string, wr: number): TeamSheet => {
    const s = sheet(tag, '4-3-3', { GK: 'gk_tradicional', CB: 'cb_defensivo', LB: 'fb_defensivo', RB: 'fb_defensivo', DM: 'dm_primeiro', CM: 'cm_box', LW: 'w_aberto', RW: 'w_aberto', CF: 'cf_pivo' });
    return { ...s, lineup: s.lineup.map((l) => ({ ...l, player: { ...l.player, attributes: { ...l.player.attributes, mental: { ...l.player.attributes.mental, workRate: wr } } } })) } as TeamSheet;
  };
  const run = (wr: number) => {
    let def = 0;
    for (let k = 0; k < 400; k++) {
      const home = k % 2 === 0, Aw = withWr('A', wr), Bw = sheet('B', '4-3-3');
      const o = home ? simulateMatch(Aw, Bw, { seed: `wr-${k}`, engine: 'v2' }) : simulateMatch(Bw, Aw, { seed: `wr-${k}`, engine: 'v2' });
      const s = o.stats[home ? 0 : 1]; def += s.tackles + s.interceptions;
    }
    return def / 400;
  };
  const hi = run(18), hiOff = without({ wrDef: 0, wrPress: 0 }, () => run(18));
  // medido (2000 jogos, lab/debug/wrprobe.ts): 52,4 × 50,4 desarmes + interceptações por jogo (+3,8%), à frente nos 10 lotes de 200
  // (o menor +1,1%; nos de 400, +2,4%); xG sofrido −4%. Empenho +4 na bateria de 20 mil (clubes, função automática): −0,07 → +0,18 ± 0,05
  assert.ok(hi > hiOff * 1.015, `desarmes + interceptações com empenho 18: ${hi.toFixed(2)} com o efeito × ${hiOff.toFixed(2)} sem`);
  // empenho 12 é o ponto neutro: o efeito ligado ou desligado dá o mesmo jogo
  assert.equal(run(12), without({ wrDef: 0, wrPress: 0 }, () => run(12)), 'empenho 12 não muda nada');
});

test('Pressão 4–5: um terceiro jogador sobe na saída de bola do adversário', () => {
  const p5 = sheet('A', '4-3-3', {}, { ...BAL, pressing: 5 }), opp = sheet('B', '4-3-3');
  const third = () => {
    let s = 0, n = 0;
    for (let k = 0; k < 15; k++) {
      const r = simulateMatch(p5, opp, { seed: `press3-${k}`, engine: 'v2', track: true });
      for (const f of decodeTrack(r.track!)) {
        // adversário com a bola rolando no campo dele (o mandante ataca para a direita)
        if (f.poss !== 1 || f.state === 'dead' || f.ball.x < 65) continue;
        const d = f.pos[0].filter((q) => q !== null).map((q) => Math.hypot(q.x - f.ball.x, q.y - f.ball.y)).sort((a, b) => a - b);
        s += d[2]!; n++;
      }
    }
    return s / n;
  };
  const on = third(), off = without({ press3: 0 }, third);
  // clubes médios, 20 jogos: 19,8 m × 21,4 m
  assert.ok(on < off - 0.8, `distância do 3º mais próximo à bola: ${on.toFixed(2)} m com o 3º pressionador × ${off.toFixed(2)} m sem`);
});
