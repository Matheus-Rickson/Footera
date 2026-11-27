/**
 * v0.12, Etapas B e C do minimapa: movimento com aceleração, quem está com a bola conduzindo enquanto decide, bola alta, intenções por
 * função, reprodução por destaques e narração lance a lance.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateMatch } from '../game/match-engine/engine.ts';
import type { MatchOutcome } from '../game/match-engine/types.ts';
import { decodeTrack, framesByTick, PACE, playbackPlan, sceneAt, secAt, type TrackFrame } from '../game/match-engine/v2/track.ts';
import { INTENT, runKind } from '../game/match-engine/v2/intents.ts';
import { narrate } from '../game/match-engine/v2/narrate.ts';
import { roleById } from '../game/match-engine/playerRoles.ts';
import { midClubs, sheetOf } from './fixtures.ts';

const mid = midClubs();
const games: MatchOutcome[] = [0, 1, 2].map((g) => simulateMatch(sheetOf(mid[g % mid.length]!), sheetOf(mid[(g + 2) % mid.length]!), { seed: `pb-${g}`, engine: 'v2', track: true, timeline: true }));
const tracks = games.map((o) => decodeTrack(o.track!));
const vel = (a: TrackFrame, b: TrackFrame, t: 0 | 1, k: number) => {
  const p = b.pos[t][k], q = a.pos[t][k], dt = b.sec - a.sec;
  return p && q && dt > 0 ? { x: (p.x - q.x) / dt, y: (p.y - q.y) / dt } : null;
};

test('v2: aceleração limitada — de um segundo para o outro a velocidade de quem não está com a bola nem corre para ela muda pouco', () => {
  // até a v0.12 Etapa 1 todo mundo saía parado na velocidade máxima e parava de uma vez
  let n = 0, hard = 0;
  for (const f of tracks) {
    // só quadros de movimento a 1 s um do outro, no mesmo minuto (os quadros de lance ficam no meio)
    const mv = f.filter((x) => x.kind === 'move');
    for (let i = 2; i < mv.length; i++) {
      const a = mv[i - 2]!, b = mv[i - 1]!, c = mv[i]!;
      if (a.tick !== c.tick || Math.abs(b.sec - a.sec - 1) > 0.02 || Math.abs(c.sec - b.sec - 1) > 0.02) continue;
      if (a.state === 'dead' || b.state === 'dead' || c.state === 'dead') continue;
      for (const t of [0, 1] as const) for (let k = 0; k < c.pos[t].length; k++) {
        const it = [a, b, c].map((x) => x.intent?.[t][k]);
        if (it.some((v) => v === INTENT.ball || v === INTENT.chase || v === null || v === undefined)) continue;
        const v1 = vel(a, b, t, k), v2 = vel(b, c, t, k);
        if (!v1 || !v2) continue;
        n++;
        // (aceleração de 5 m/s²; meio metro de arredondamento em cada posição dá até ~1,4 m/s de ruído)
        if (Math.hypot(v2.x - v1.x, v2.y - v1.y) > 8) hard++;
      }
    }
  }
  assert.ok(n > 50_000, `poucas amostras: ${n}`);
  assert.ok(hard / n < 0.01, `${(100 * hard / n).toFixed(2)}% das mudanças de velocidade acima de 8 m/s em 1 s`);
});

test('v2: trote e disparo — no ajuste de posição o jogador trota; ninguém passa da velocidade máxima', () => {
  let n = 0, slow = 0, over = 0, pos = 0, posFast = 0;
  const positional = new Set<number>([INTENT.hold, INTENT.line, INTENT.block, INTENT.mark, INTENT.cover]);
  for (const f of tracks) {
    const mv = f.filter((x) => x.kind === 'move');
    for (let i = 1; i < mv.length; i++) {
      const a = mv[i - 1]!, b = mv[i]!;
      if (a.tick !== b.tick || Math.abs(b.sec - a.sec - 1) > 0.02 || b.state === 'dead') continue;
      for (const t of [0, 1] as const) for (let k = 0; k < b.pos[t].length; k++) {
        const v = vel(a, b, t, k);
        if (!v) continue;
        const s = Math.hypot(v.x, v.y);
        n++;
        if (s < 4) slow++;
        if (s > 9.5) over++;
        // quem só ajusta a posição (sem correr para a bola, pressionar ou recompor) quase nunca dispara
        if (positional.has(a.intent?.[t][k] ?? -1) && positional.has(b.intent?.[t][k] ?? -1)) { pos++; if (s >= 5.5) posFast++; }
      }
    }
  }
  // a maior parte do tempo se anda ou trota (vídeo de referência: 1 a 3 m/s na construção)
  assert.ok(slow / n > 0.75, `só ${(100 * slow / n).toFixed(0)}% do tempo abaixo de 4 m/s`);
  assert.ok(over / n < 0.002, `${(100 * over / n).toFixed(2)}% acima de 9,5 m/s`);
  assert.ok(pos > 20_000 && posFast / pos < 0.045, `ajuste de posição em disparo: ${(100 * posFast / pos).toFixed(1)}% de ${pos}`);
});

test('v2: quem recebe não fica parado — conduz enquanto decide, devagar e sem entrar na área', () => {
  let holds = 0, moved = 0, fast = 0;
  for (const f of tracks) {
    for (let i = 0; i < f.length; i++) {
      const r = f[i]!;
      if (r.kind !== 'receive' || r.poss === null || r.holder === null) continue;
      // quadros seguintes com a mesma pessoa com a bola no pé, sem lance no meio
      let j = i + 1;
      while (j < f.length && f[j]!.kind === 'move' && f[j]!.state === 'feet' && f[j]!.holder === r.holder && f[j]!.poss === r.poss && f[j]!.tick === r.tick) j++;
      const lastF = f[j - 1]!;
      if (j - 1 === i || lastF.sec - r.sec < 2) continue;
      holds++;
      const p0 = r.pos[r.poss][r.holder]!, p1 = lastF.pos[r.poss][r.holder]!;
      const d = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      if (d >= 1) moved++;
      if (d / (lastF.sec - r.sec) > 3.2) fast++;
      // a bola vai junto
      assert.ok(Math.hypot(lastF.ball.x - p1.x, lastF.ball.y - p1.y) < 0.8, 'a bola acompanha quem conduz');
    }
  }
  assert.ok(holds > 200, `poucas posses acompanhadas: ${holds}`);
  assert.ok(moved / holds > 0.7, `só ${(100 * moved / holds).toFixed(0)}% das posses com condução`);
  assert.ok(fast / holds < 0.02, 'condução acima de 3,2 m/s no tempo de decidir');
});

test('v2: bola alta — passe curto é rasteiro; bola longa, cruzamento e afastamento sobem; a cena desenha a parábola', () => {
  let short = 0, shortHigh = 0, long = 0, longHigh = 0, crosses = 0, crossHigh = 0;
  for (const f of tracks) for (let i = 0; i < f.length; i++) {
    const x = f[i]!;
    if (!x.dest || (x.kind !== 'pass' && x.kind !== 'cross')) continue;
    // (só o passe que chega: o cortado no meio do caminho leva a altura do passe inteiro num trecho mais curto)
    let j = i + 1;
    while (j < f.length && f[j]!.kind === 'move') j++;
    if (x.kind === 'pass' && f[j]?.kind !== 'receive') continue;
    const d = Math.hypot(x.dest.x - x.ball.x, x.dest.y - x.ball.y);
    if (x.kind === 'cross') { crosses++; if ((x.peak ?? 0) >= 3) crossHigh++; continue; }
    if (d < 20) { short++; if ((x.peak ?? 0) > 0) shortHigh++; }
    if (d > 35) { long++; if ((x.peak ?? 0) > 2) longHigh++; }
    if ((x.peak ?? 0) > 0) assert.equal(x.flight, 0, 'na saída o voo está no começo');
  }
  assert.ok(short > 500 && long > 20 && crosses > 5, `amostra: ${short} curtos, ${long} longos, ${crosses} cruzamentos`);
  assert.equal(shortHigh, 0, 'passe curto pelo alto');
  assert.ok(longHigh / long > 0.95, 'bola longa rasteira');
  assert.equal(crossHigh, crosses, 'cruzamento rasteiro');
  // cena: no meio do voo, a altura é o pico
  const base: TrackFrame = { tick: 0, sec: 0, kind: 'pass', poss: 0, holder: 0, ball: { x: 10, y: 10 }, pos: [[{ x: 10, y: 10 }], [null]], state: 'pass', target: 0, dest: { x: 50, y: 10 }, intent: [[null], [null]], peak: 8, flight: 0 };
  const end: TrackFrame = { ...base, sec: 2, kind: 'receive', ball: { x: 50, y: 10 }, state: 'feet', dest: null, peak: 0, flight: null };
  assert.ok(Math.abs(sceneAt([base, end], null, 1)!.height - 8) < 1e-9);
  assert.equal(sceneAt([base, end], null, 0)!.height, 0);
  assert.equal(sceneAt([{ ...base, peak: 0, flight: null }, end], null, 1)!.height, 0, 'rasteira');
});

test('v2: intenções gravadas — cada jogador em campo tem uma; quem está com a bola, o goleiro, a pressão e as corridas aparecem', () => {
  const seen = new Map<number, number>();
  for (const f of tracks) for (const x of f) {
    for (const t of [0, 1] as const) x.pos[t].forEach((p, k) => {
      if (!p) return;
      const it = x.intent![t][k];
      assert.ok(it !== null, 'jogador em campo sem intenção');
      seen.set(it!, (seen.get(it!) ?? 0) + 1);
      if (x.state === 'feet' && x.poss === t && x.holder === k) assert.equal(it, INTENT.ball, 'quem está com a bola');
    });
  }
  for (const k of ['ball', 'keeper', 'press', 'cover', 'mark', 'support', 'box', 'line', 'block', 'offer', 'chase'] as const) {
    assert.ok((seen.get(INTENT[k]) ?? 0) > 50, `intenção ${k} quase não aparece (${seen.get(INTENT[k]) ?? 0})`);
  }
});

test('v2: corrida de cada função — tirada dos efeitos da função (matador infiltra, falso 9 recua, lateral ofensivo ultrapassa)', () => {
  const r = (id: string) => { const x = roleById(id); assert.ok(x, id); return x!; };
  assert.equal(runKind('SS', r('ss_profundidade')), 'behind');
  assert.equal(runKind('SS', r('ss_falso9')), 'drop');
  assert.equal(runKind('LB', r('fb_ofensivo')), 'overlap');
  assert.equal(runKind('LB', r('fb_defensivo')), null);
  assert.equal(runKind('CM', r('cm_box')), 'late');
  assert.equal(runKind('CB', r('cb_defensivo')), null);
  assert.equal(runKind('GK', r('gk_tradicional')), null);
});

test('reprodução por destaques: o lance perigoso toca a ~3 s de jogo por segundo; a bola parada é cortada; partida de 5 a 25 min a 1×', () => {
  for (let g = 0; g < games.length; g++) {
    const by = framesByTick(tracks[g]!), last = Math.max(...by.keys());
    const plan = playbackPlan(by, last);
    assert.equal(plan.length, last + 1);
    for (let t = 0; t <= last; t++) {
      const p = plan[t]!, fr = by.get(t) ?? [];
      // os trechos cobrem o minuto inteiro, em ordem, e a duração é a soma de cada um no seu ritmo
      assert.equal(p.segs[0]!.s0, 0);
      for (let i = 1; i < p.segs.length; i++) { assert.ok(Math.abs(p.segs[i]!.s0 - p.segs[i - 1]!.s1) < 1e-9); assert.notEqual(p.segs[i]!.kind, p.segs[i - 1]!.kind); }
      const ms = p.segs.reduce((m, s) => m + ((s.s1 - s.s0) / PACE[s.kind]) * 1000, 0);
      assert.ok(Math.abs(ms - p.ms) < 1e-6);
      // toda finalização e todo gol tocam ao vivo
      for (const f of fr) if (f.kind === 'shot' || f.kind === 'goal') {
        const seg = p.segs.find((s) => f.sec >= s.s0 && f.sec < s.s1) ?? p.segs.at(-1)!;
        assert.equal(seg.kind, 'live', `finalização fora do destaque (${t}', ${f.sec}s)`);
        assert.ok(p.highlight);
      }
      // a espera da bola parada fora do destaque é cortada
      for (let i = 0; i + 1 < fr.length; i++) {
        const a = fr[i]!, b = fr[i + 1]!;
        if (a.state !== 'dead' || b.sec - a.sec < 0.2) continue;
        const m = (a.sec + b.sec) / 2, seg = p.segs.find((s) => m >= s.s0 && m < s.s1)!;
        assert.ok(seg.kind === 'cut' || seg.kind === 'live', 'bola parada tocada no ritmo acelerado');
      }
    }
    const total = plan.reduce((m, p) => m + p.ms, 0) / 60000;
    assert.ok(total > 5 && total < 25, `partida de ${total.toFixed(1)} min a 1×`);
    const goals = games[g]!.homeGoals + games[g]!.awayGoals;
    if (goals) assert.ok(plan.filter((p) => p.highlight).length >= goals, 'minutos de gol sem destaque');
  }
});

test('reprodução por destaques: secAt anda no ritmo de cada trecho e termina no fim do minuto', () => {
  const plan = { segs: [{ s0: 0, s1: 20, kind: 'fast' as const }, { s0: 20, s1: 50, kind: 'live' as const }, { s0: 50, s1: 60, kind: 'cut' as const }], ms: 0, highlight: true };
  plan.ms = 1000 + 10_000 + (10 / 60) * 1000;
  assert.deepEqual(secAt(plan, 500), { sec: 10, kind: 'fast', done: false });
  assert.deepEqual(secAt(plan, 1000 + 3000), { sec: 29, kind: 'live', done: false });
  const end = secAt(plan, plan.ms + 1);
  assert.equal(end.done, true); assert.equal(end.sec, 60);
  let last = -1;
  for (let ms = 0; ms <= plan.ms; ms += 50) { const s = secAt(plan, ms).sec; assert.ok(s >= last); last = s; }
});

test('narração: uma frase por ação, com os nomes de quem está no lance e a cor do time com a bola', () => {
  const name = (t: 0 | 1, k: number) => `${t === 0 ? 'Casa' : 'Fora'}${k}`;
  const f = (o: Partial<TrackFrame>): TrackFrame => ({ tick: 0, sec: 0, kind: 'move', poss: 0, holder: 3, ball: { x: 40, y: 30 }, pos: [[], []], state: 'feet', target: null, dest: null, intent: [[], []], peak: 0, flight: null, ...o });
  assert.deepEqual(narrate([f({ kind: 'pass', state: 'pass', target: 7, dest: { x: 50, y: 30 } })], 0, name), { text: 'Casa3 toca para Casa7', tone: 0, who: [[0, 3], [0, 7]] });
  assert.equal(narrate([f({ kind: 'pass', state: 'pass', target: 7, dest: { x: 90, y: 30 }, peak: 5 })], 0, name)!.text, 'Casa3 lança Casa7');
  assert.equal(narrate([f({ kind: 'shot', state: 'shot', poss: 1, holder: 9 })], 0, name)!.tone, 1);
  assert.equal(narrate([f({ kind: 'goal', poss: null, holder: null, state: 'loose' })], 0, name)!.tone, 'goal');
  // desarme: quem ganhou a bola é quem aparece com ela no quadro seguinte
  assert.equal(narrate([f({ kind: 'tackle' }), f({ kind: 'move', poss: 1, holder: 4 })], 0, name)!.text, 'Fora4 desarma');
  // bola no pé no terço final: suspense
  assert.equal(narrate([f({ kind: 'move', ball: { x: 85, y: 30 } })], 0, name)!.text, 'Agora é com Casa3…');
  // bola parada pelo lugar da bola
  assert.equal(narrate([f({ kind: 'restart', ball: { x: 104.5, y: 0.5 }, holder: null, state: 'dead' })], 0, name)!.text, 'Escanteio');
  // em partidas reais, toda ação com dono tem frase
  let n = 0, none = 0;
  for (const tr of tracks) for (let i = 0; i < tr.length; i++) {
    const x = tr[i]!;
    if (x.kind === 'move') continue;
    n++;
    if (!narrate(tr, i, name)) none++;
  }
  assert.ok(n > 1000 && none / n < 0.05, `${none} de ${n} lances sem frase`);
});

test('v2: na tela, os jogadores andam por Hermite no trajeto v2 — passa pelos quadros, reta no movimento uniforme, sem quina no quadro', () => {
  const mk = (sec: number, x: number, y: number): TrackFrame => ({ tick: 0, sec, kind: 'move', poss: 0, holder: null, ball: { x: 0, y: 0 }, pos: [[{ x, y }], [null]], state: 'loose', target: null, dest: null, intent: [[null], [null]], peak: 0, flight: null });
  // uniforme: reta
  const u = [mk(0, 10, 10), mk(1, 14, 10), mk(2, 18, 10), mk(3, 22, 10)];
  assert.ok(Math.abs(sceneAt(u, null, 1.5)!.pos[0][0]!.x - 16) < 1e-9);
  // passa pelos quadros
  const c = [mk(0, 10, 10), mk(1, 14, 12), mk(2, 16, 16), mk(3, 16, 20)];
  for (const fr of c.slice(0, 3)) assert.deepEqual(sceneAt(c, null, fr.sec)!.pos[0][0], fr.pos[0][0]);
  // sem quina: a velocidade logo antes e logo depois do quadro do meio é a mesma
  const at = (s: number) => sceneAt(c, null, s)!.pos[0][0]!;
  const e = 1e-4, vin = { x: (at(1).x - at(1 - e).x) / e, y: (at(1).y - at(1 - e).y) / e }, vout = { x: (at(1 + e).x - at(1).x) / e, y: (at(1 + e).y - at(1).y) / e };
  assert.ok(Math.hypot(vin.x - vout.x, vin.y - vout.y) < 0.01, 'quina no quadro');
});
