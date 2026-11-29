/**
 * Análise da bateria de depuração (lab/debug/battery.ts): lê os .jsonl de uma pasta e grava `data.json` com tudo o que o relatório
 * mostra. Nada é estimado à mão: cada número sai das partidas gravadas.
 *
 *   node lab/debug/analyze.ts <pasta com clubs.jsonl, comeback.jsonl, hold.jsonl, roles.jsonl, synth.jsonl, attr.jsonl, gk.jsonl, roles-balance.jsonl>
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROLES } from '../../src/game/match-engine/playerRoles.ts';
import { POS_NAME } from '../../src/shared/positions.ts';
import { clubName, loadUniverse } from '../core/universe.ts';

const dir = process.argv[2]!;
/** as dez funções criadas na v0.13 (uma por posição de linha) */
const NEW_ROLES = new Set(['cb_cobertura', 'fb_invertido', 'wb_invertido', 'dm_lancador', 'cm_interior', 'wm_contencao', 'am_pressao', 'w_defensivo', 'ss_pressao', 'cf_finalizador']);
const read = (f: string): any[] => { const p = path.join(dir, f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []; };
const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const sd = (a: number[]) => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, a.length - 1)); };
const se = (a: number[]) => sd(a) / Math.sqrt(Math.max(1, a.length));
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const pts = (gf: number, ga: number) => (gf > ga ? 3 : gf === ga ? 1 : 0);
const res = (gf: number, ga: number) => (gf > ga ? 'V' : gf === ga ? 'E' : 'D');
const roleName = (id: string) => ROLES.find((r) => r.id === id)?.name ?? id;
// nomes dos clubes e das divisões do universo calib (a bateria grava só os ids)
const leagueName = (id: string) => loadUniverse('calib').world.leagues.find((l) => l.id === id)?.name ?? id;
const cName = (id: string) => clubName('calib', id);
const out: Record<string, unknown> = {};

// ---------- 1) clubes reais: zebras e atributos ----------
const clubs = read('clubs.jsonl');
{
  const g = clubs.map((r) => ({ ...r, gap: r.pa.ov - r.pb.ov }));
  // faixas de diferença de força (média do time titular, 0–100) do ponto de vista do mais forte
  const BANDS: Array<[number, number, string]> = [[0, 2, '0–2'], [2, 4, '2–4'], [4, 6, '4–6'], [6, 8, '6–8'], [8, 11, '8–11'], [11, 15, '11–15'], [15, 99, '15+']];
  const bands = BANDS.map(([lo, hi, label]) => {
    const s = g.filter((x) => Math.abs(x.gap) >= lo && Math.abs(x.gap) < hi);
    const strongWin = s.filter((x) => (x.gap >= 0 ? x.gf > x.ga : x.ga > x.gf)).length;
    const draw = s.filter((x) => x.gf === x.ga).length;
    const upset = s.filter((x) => (x.gap >= 0 ? x.ga > x.gf : x.gf > x.ga)).length;
    const strongHome = s.filter((x) => (x.gap >= 0) === x.aHome).length;
    return { label, n: s.length, strong: strongWin / Math.max(1, s.length), draw: draw / Math.max(1, s.length), upset: upset / Math.max(1, s.length), strongHome: strongHome / Math.max(1, s.length) };
  });
  // maiores zebras: o mais fraco vence com a maior diferença de força
  const upsets = g.filter((x) => (x.gap > 0 ? x.ga > x.gf : x.gf > x.ga) && Math.abs(x.gap) >= 6)
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0, 12)
    .map((x) => { const weakIsA = x.gap < 0; return { seed: x.seed, weak: cName(weakIsA ? x.a : x.b), strong: cName(weakIsA ? x.b : x.a), wl: leagueName(weakIsA ? x.la : x.lb), sl: leagueName(weakIsA ? x.lb : x.la), gap: r3(Math.abs(x.gap)), score: weakIsA ? `${x.gf}x${x.ga}` : `${x.ga}x${x.gf}`, xg: weakIsA ? `${x.xg.toFixed(2)} x ${x.xga.toFixed(2)}` : `${x.xga.toFixed(2)} x ${x.xg.toFixed(2)}`, weakHome: weakIsA === x.aHome }; });
  // regressão do saldo pelas diferenças de atributos (padronizadas) + mando: quanto cada atributo pesa com os outros fixos
  const keys = [...Object.keys(g[0]?.pa ?? {}).filter((k) => k !== 'ov')];
  const X = g.map((x) => [1, x.aHome ? 1 : -1, ...keys.map((k) => x.pa[k] - x.pb[k])]);
  const y = g.map((x) => x.gf - x.ga);
  const sdk = keys.map((_, j) => sd(X.map((row) => row[j + 2]!)) || 1);
  const Xs = X.map((row) => row.map((v, j) => (j < 2 ? v : v / sdk[j - 2]!)));
  const beta = ols(Xs, y);
  const attrs = keys.map((k, j) => ({ key: k, beta: r3(beta.b[j + 2]!), se: r3(beta.se[j + 2]!), sd: r3(sdk[j]!) })).sort((a, b) => b.beta - a.beta);
  // curva força → resultado: saldo médio por diferença de força (cortes de 1 ponto)
  const curve: Array<{ gap: number; gd: number; win: number; n: number }> = [];
  for (let c = -16; c <= 16; c += 2) {
    const s = g.filter((x) => x.gap >= c - 1 && x.gap < c + 1);
    if (s.length >= 40) curve.push({ gap: c, gd: r3(mean(s.map((x) => x.gf - x.ga))), win: r3(s.filter((x) => x.gf > x.ga).length / s.length), n: s.length });
  }
  const totalUpsets = g.filter((x) => Math.abs(x.gap) >= 2 && (x.gap > 0 ? x.ga > x.gf : x.gf > x.ga)).length;
  const decisive = g.filter((x) => Math.abs(x.gap) >= 2).length;
  // IA: quem estava perdendo e mudou (postura/formação): gols a favor e contra depois da mudança, por minuto restante
  const aiRows = g.flatMap((x) => [x.aiA, x.aiB]).filter((a) => a && a.at !== null);
  const trailing = aiRows.filter((a) => a.leadAt < 0), leading = aiRows.filter((a) => a.leadAt > 0);
  out.clubs = {
    n: g.length, bands, upsets, attrs, r2: r3(beta.r2), curve, totalUpsets, decisive,
    ai: { changed: aiRows.length, formation: g.reduce((s, x) => s + (x.aiA.form > 0 ? 1 : 0) + (x.aiB.form > 0 ? 1 : 0), 0),
      trailing: { n: trailing.length, gf: r3(mean(trailing.map((a) => a.gfAfter))), ga: r3(mean(trailing.map((a) => a.gaAfter))), equalized: trailing.filter((a) => a.gfAfter - a.gaAfter >= -a.leadAt).length },
      leading: { n: leading.length, gf: r3(mean(leading.map((a) => a.gfAfter))), ga: r3(mean(leading.map((a) => a.gaAfter))) } },
    leagues: [...new Set(g.flatMap((x) => [x.la, x.lb]))].map(leagueName),
  };
}

// ---------- 2) e 3) mudança tática ao vivo ----------
function liveSummary(rows: any[], kind: 'comeback' | 'hold') {
  const ok = rows.filter((r) => !r.skip);
  const skipped = rows.length - ok.length;
  const per = (k: 'base' | 'alt', f: string) => mean(ok.map((r) => r[k].seg[f] / Math.max(1, r[k].seg.min))) * 90;
  const tot = (k: 'base' | 'alt', f: string) => ok.reduce((s, r) => s + r[k].seg[f], 0);
  const changed = ok.filter((r) => res(r.base.gf, r.base.ga) !== res(r.alt.gf, r.alt.ga));
  const better = changed.filter((r) => pts(r.alt.gf, r.alt.ga) > pts(r.base.gf, r.base.ga)).length;
  const worse = changed.length - better;
  const ptsB = ok.map((r) => pts(r.base.gf, r.base.ga)), ptsA = ok.map((r) => pts(r.alt.gf, r.alt.ga));
  const diff = ok.map((r) => pts(r.alt.gf, r.alt.ga) - pts(r.base.gf, r.base.ga));
  const outcomes = (k: 'base' | 'alt') => ({ V: ok.filter((r) => r[k].gf > r[k].ga).length / ok.length, E: ok.filter((r) => r[k].gf === r[k].ga).length / ok.length, D: ok.filter((r) => r[k].gf < r[k].ga).length / ok.length });
  // por minuto da mudança (cedo × tarde)
  const byMin = [[1, 30], [31, 60], [61, 90]].map(([lo, hi]) => { const s = ok.filter((r) => r.minute >= lo! && r.minute <= hi!); const d = s.map((r) => pts(r.alt.gf, r.alt.ga) - pts(r.base.gf, r.base.ga)); return { label: `${lo}'–${hi}'`, n: s.length, dpts: r3(mean(d)), se: r3(se(d)) }; });
  const examples = changed.slice(0, 400).sort((a, b) => Math.abs(pts(b.alt.gf, b.alt.ga) - pts(b.base.gf, b.base.ga)) - Math.abs(pts(a.alt.gf, a.alt.ga) - pts(a.base.gf, a.base.ga)) || a.minute - b.minute)
    .slice(0, 10).map((r) => ({ seed: r.seed, minute: r.minute, base: `${r.base.gf}x${r.base.ga}`, alt: `${r.alt.gf}x${r.alt.ga}` }));
  return {
    n: ok.length, skipped, kind,
    rate: { shots: [r3(per('base', 'sh')), r3(per('alt', 'sh'))], xg: [r3(per('base', 'xg')), r3(per('alt', 'xg'))], shotsAg: [r3(per('base', 'sha')), r3(per('alt', 'sha'))], xgAg: [r3(per('base', 'xga')), r3(per('alt', 'xga'))] },
    ratio: { shots: r3(tot('alt', 'sh') / tot('base', 'sh')), xg: r3(tot('alt', 'xg') / tot('base', 'xg')), shotsAg: r3(tot('alt', 'sha') / tot('base', 'sha')), xgAg: r3(tot('alt', 'xga') / tot('base', 'xga')) },
    goals: { gfB: r3(mean(ok.map((r) => r.base.gf))), gfA: r3(mean(ok.map((r) => r.alt.gf))), gaB: r3(mean(ok.map((r) => r.base.ga))), gaA: r3(mean(ok.map((r) => r.alt.ga))) },
    pts: { base: r3(mean(ptsB)), alt: r3(mean(ptsA)), diff: r3(mean(diff)), se: r3(se(diff)) },
    outcomes: { base: outcomes('base'), alt: outcomes('alt') },
    changed: changed.length, better, worse, byMin, examples,
  };
}
out.comeback = liveSummary(read('comeback.jsonl'), 'comeback');
out.hold = liveSummary(read('hold.jsonl'), 'hold');
// variantes só com a tática (TAC_ONLY=1, sem trocar a formação), quando existirem
out.comebackTac = liveSummary(read('comeback-tac.jsonl'), 'comeback');
out.holdTac = liveSummary(read('hold-tac.jsonl'), 'hold');

// ---------- 4) funções determinantes ----------
{
  const rows = read('roles.jsonl');
  const flip = (r: any) => pts(r.alt.gf, r.alt.ga) - pts(r.base.gf, r.base.ga);
  const changed = rows.filter((r) => res(r.base.gf, r.base.ga) !== res(r.alt.gf, r.alt.ga));
  const better = changed.filter((r) => flip(r) > 0).length, worse = changed.length - better;
  // por função de destino (e de origem): pontos líquidos, mudanças do resultado e o que muda no jogador
  const byTo = new Map<string, any[]>();
  for (const r of rows) (byTo.get(r.to) ?? byTo.set(r.to, []).get(r.to)!).push(r);
  const perRole = [...byTo].map(([id, s]) => {
    const d = s.map(flip);
    const dpl = (k: string) => r3(mean(s.map((r) => r.pa[k] - r.pb[k])));
    return { id, name: roleName(id), n: s.length, dpts: r3(mean(d)), se: r3(se(d)), changed: s.filter((r) => res(r.base.gf, r.base.ga) !== res(r.alt.gf, r.alt.ga)).length,
      d: { sh: dpl('sh'), kp: dpl('kp'), pa: dpl('pa'), tk: dpl('tk'), rt: dpl('rt') } };
  }).sort((a, b) => b.dpts - a.dpts);
  // exemplos: a troca mudou o resultado e o próprio jogador participou do lance decisivo (gol ou assistência a mais/a menos)
  const examples = changed.filter((r) => r.pa.g + r.pa.as !== r.pb.g + r.pb.as)
    .sort((a, b) => Math.abs(flip(b)) - Math.abs(flip(a))).slice(0, 12)
    .map((r) => ({ seed: r.seed, club: cName(r.club), player: r.player, slot: POS_NAME[r.slot as keyof typeof POS_NAME] ?? r.slot, from: roleName(r.from), to: roleName(r.to), base: `${r.base.gf}x${r.base.ga}`, alt: `${r.alt.gf}x${r.alt.ga}`, ga: `${r.pb.g}+${r.pb.as} → ${r.pa.g}+${r.pa.as}` }));
  const involved = changed.filter((r) => r.pa.g + r.pa.as !== r.pb.g + r.pb.as).length;
  out.roles = { n: rows.length, changed: changed.length, better, worse, involved, perRole, examples, dptsAll: r3(mean(rows.map(flip))), seAll: r3(se(rows.map(flip))) };
}

// ---------- 5) formações (elencos sintéticos) ----------
{
  const rows = read('synth.jsonl');
  const ids = [...new Set(rows.map((r) => r.fa))];
  const form = ids.map((id) => { const s = rows.filter((r) => r.fa === id); const p = s.map((r) => pts(r.gf, r.ga)); return { id, n: s.length, ppg: r3(mean(p)), se: r3(se(p)), gf: r3(mean(s.map((r) => r.gf))), ga: r3(mean(s.map((r) => r.ga))) }; }).sort((a, b) => b.ppg - a.ppg);
  const matrix = ids.map((a) => ({ id: a, row: ids.map((b) => { if (a === b) return null; const s = rows.filter((r) => r.fa === a && r.fb === b); return s.length ? r3(mean(s.map((r) => r.gf - r.ga))) : null; }) }));
  out.synth = { n: rows.length, form, ids, matrix, spread: form.length ? r3(form[0]!.ppg - form[form.length - 1]!.ppg) : 0 };
}

// ---------- suplementar: atributo +4 com funções automáticas; equilíbrio das funções ----------
{
  const rows = read('attr.jsonl');
  const byA = new Map<string, any[]>();
  for (const r of rows) (byA.get(r.attr) ?? byA.set(r.attr, []).get(r.attr)!).push(r);
  out.attr = [...byA].map(([a, s]) => { const d = s.map((r) => r.gf - r.ga); // função mais comum em cada vaga (numa partida com expulsão a vaga final pode ser outra)
    const cnt = new Map<string, Map<string, number>>(); for (const r of s) for (const [k, v] of Object.entries(r.rolesA as Record<string, string>)) { const m = cnt.get(k) ?? cnt.set(k, new Map()).get(k)!; m.set(v, (m.get(v) ?? 0) + 1); }
    const roles = Object.fromEntries([...cnt].filter(([, m]) => [...m.values()].reduce((x, y) => x + y, 0) >= s.length / 2).map(([k, m]) => [k, [...m].sort((x, y) => y[1] - x[1])[0]![0]]));
    return { attr: a, n: s.length, gd: r3(mean(d)), se: r3(se(d)), roles }; }).sort((a, b) => b.gd - a.gd);
  // goleiro +4 (geral recalculado): saldo, gols sofridos e defesas contra o espelho
  const gk = read('gk.jsonl');
  const byG = new Map<string, any[]>();
  for (const r of gk) (byG.get(r.attr) ?? byG.set(r.attr, []).get(r.attr)!).push(r);
  out.gk = [...byG].map(([a, s]) => { const d = s.map((r) => r.gf - r.ga); return { attr: a, n: s.length, gd: r3(mean(d)), se: r3(se(d)), ga: r3(mean(s.map((r) => r.ga))), saves: r3(mean(s.map((r) => r.saves))), comp: s[0].gkComp }; });
  // v0.13.1 (terceira etapa): a bateria roda o equilíbrio duas vezes (sementes dbg-0… e dbg-4000…, SEEDOFF); as linhas da mesma função
  // são juntadas (média ponderada pelo número de jogos; erro-padrão combinado)
  const rbAll = read('roles-balance.jsonl'), rbBy = new Map<string, any[]>();
  for (const r of rbAll) (rbBy.get(r.id) ?? rbBy.set(r.id, []).get(r.id)!).push(r);
  const rb = [...rbBy.values()].map((rs) => {
    if (rs.length === 1) return rs[0];
    const w = rs.map((r) => r.n ?? 1), W = w.reduce((x: number, y: number) => x + y, 0), avg = (g: (r: any) => number) => rs.reduce((x: number, r: any, i: number) => x + g(r) * w[i]!, 0) / W;
    const pl = rs[0].pl ? Object.fromEntries(Object.keys(rs[0].pl).map((k) => [k, Math.round(avg((r) => r.pl[k]) * 100) / 100])) : null;
    return { ...rs[0], gd: avg((r) => r.gd), se: Math.sqrt(rs.reduce((x: number, r: any, i: number) => x + (r.se * w[i]!) ** 2, 0)) / W, pl, n: W, passes: rs.length };
  });
  // v0.13.1: o saldo de cada função é relativo à referência da posição (linha "<pos>:auto" = espelho idêntico com a função automática
  // dos dois lados, mesmas sementes). O saldo bruto do espelho não é zero (mando, ruído das sementes): entre −0,04 e +0,02.
  const ref = new Map(rb.filter((r) => String(r.id).endsWith(':auto')).map((r) => [String(r.id).split(':')[0], r.gd as number]));
  out.balanceRef = Object.fromEntries([...ref].map(([k, v]) => [k, r3(v)]));
  out.balance = rb.filter((r) => !String(r.id).endsWith(':auto')).map((r) => { const [pos, id] = String(r.id).split(':');
    return { pos, id, name: roleName(id!), gd: r3(r.gd - (ref.get(pos!) ?? 0)), raw: r3(r.gd), se: r3(r.se), pl: r.pl, isNew: NEW_ROLES.has(id!) }; });
}

fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(out));
console.log('ok', Object.keys(out).join(', '));

// ---------- auxiliares ----------
function ols(X: number[][], y: number[]) {
  const p = X[0]!.length, n = X.length;
  const XtX = Array.from({ length: p }, () => new Array(p).fill(0)), Xty = new Array(p).fill(0);
  for (let i = 0; i < n; i++) for (let a = 0; a < p; a++) { Xty[a] += X[i]![a]! * y[i]!; for (let b = 0; b < p; b++) XtX[a]![b] += X[i]![a]! * X[i]![b]!; }
  const inv = invert(XtX);
  const b = inv.map((row) => row.reduce((s, v, j) => s + v * Xty[j]!, 0));
  let rss = 0, tss = 0; const my = mean(y);
  for (let i = 0; i < n; i++) { const f = X[i]!.reduce((s, v, j) => s + v * b[j]!, 0); rss += (y[i]! - f) ** 2; tss += (y[i]! - my) ** 2; }
  const s2 = rss / (n - p);
  return { b, se: inv.map((row, j) => Math.sqrt(s2 * row[j]!)), r2: 1 - rss / tss };
}
function invert(M: number[][]): number[][] {
  const n = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r;
    [A[c], A[p]] = [A[p]!, A[c]!];
    const d = A[c]![c]!; for (let j = 0; j < 2 * n; j++) A[c]![j]! /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r]![c]!; for (let j = 0; j < 2 * n; j++) A[r]![j]! -= f * A[c]![j]!; }
  }
  return A.map((r) => r.slice(n));
}
