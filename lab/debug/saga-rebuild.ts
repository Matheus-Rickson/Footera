/**
 * Reconstrói as fotos de temporada da saga (formato de snap.jsonl) a partir do banco, para as temporadas cuja foto se perdeu.
 * O que dá para refazer com exatidão ou quase: liga (season_results), saldo (finance_months, porta única do dinheiro), reputação
 * (regras da virada: ±3 no acesso/rebaixamento, +2 ao campeão, limites 1–99, a partir da base), torcida (não muda), elenco e força
 * (player_development). Folha salarial, valor de elenco e potencial ficam nulos: o banco não guarda o histórico deles.
 *
 *   node --disable-warning=ExperimentalWarning lab/debug/saga-rebuild.ts <pasta>      → grava <pasta>/snap-rebuilt.jsonl e compara com as fotos reais
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { baseUniverse } from '../../src/services/universeService.node.ts';

const dir = process.argv[2]!;
const db = new DatabaseSync(path.join(dir, 'career.db'), { readOnly: true });
const all = (sql: string, ...p: Array<string | number | null>) => db.prepare(sql).all(...p) as Array<Record<string, unknown>>;
const S = (x: unknown) => String(x);
const N = (x: unknown) => Number(x);
const r1 = (x: number) => Math.round(x * 10) / 10;

const real = fs.readFileSync(path.join(dir, 'snap.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { tag: string; date: string; season: number; counts: Record<string, number>; clubs: Array<Array<number | string>>; players: Array<Array<unknown>> });
const base = baseUniverse().world;
const tierOf = new Map(all('SELECT id, tier FROM leagues').map((l) => [S(l.id), N(l.tier)]));
const clubRows = all('SELECT id, country_id, league_id, balance, fans FROM clubs');
const startMonth = new Map(all('SELECT country_id, starts FROM country_seasons').map((r) => [S(r.country_id), N(S(r.starts).slice(5, 7))]));

// liga de cada clube em cada temporada do seu país
const leagueAt = new Map<string, Map<number, { league: string; pos: number }>>();
for (const r of all(`SELECT sr.season, sr.club_id, sr.position, c.league_id FROM season_results sr JOIN competitions c ON c.id = sr.competition_id WHERE c.kind = 'league'`)) {
  (leagueAt.get(S(r.club_id)) ?? leagueAt.set(S(r.club_id), new Map()).get(S(r.club_id))!).set(N(r.season), { league: S(r.league_id), pos: N(r.position) });
}
// campeões de liga por (clube, temporada)
const champ = new Set(all(`SELECT t.season, t.club_id FROM trophies t JOIN competitions c ON c.id = t.competition_id WHERE c.kind = 'league'`).map((r) => `${S(r.club_id)}|${N(r.season)}`));

/** data da virada da temporada `season` de um país (início da seguinte) */
const turnoverOf = (country: string, season: number) => { const m = startMonth.get(country) ?? 7; return `${m === 1 ? season + 1 : season + 1}-${String(m).padStart(2, '0')}-01`; };

/** reputação de cada clube numa data, aplicando as viradas até ela (inclusive se `incl`) */
function reputationAt(date: string, incl: boolean): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of base.clubs) {
    let rep = c.reputation; const hist = leagueAt.get(c.id); const country = c.countryId;
    if (hist) {
      const seasons = [...hist.keys()].sort((a, b) => a - b);
      for (const s of seasons) {
        const t = turnoverOf(country, s);
        if (incl ? t > date : t >= date) break;
        const nxt = hist.get(s + 1);
        const cur = hist.get(s)!;
        if (nxt && nxt.league !== cur.league) {
          const d = (tierOf.get(nxt.league) ?? 9) - (tierOf.get(cur.league) ?? 9);
          if (d !== 0) rep = Math.max(1, Math.min(99, rep + (d < 0 ? 3 : -3)));
        }
        if (champ.has(`${c.id}|${s}`)) rep = Math.min(99, rep + 2);
      }
    }
    out.set(c.id, rep);
  }
  return out;
}

// saldo: atual menos tudo o que entrou a partir do mês de corte
const finAfter = new Map<string, Array<[string, number]>>();
for (const r of all('SELECT club_id, month, SUM(amount) a FROM finance_months GROUP BY club_id, month')) (finAfter.get(S(r.club_id)) ?? finAfter.set(S(r.club_id), []).get(S(r.club_id))!).push([S(r.month), N(r.a)]);
function balanceAt(clubId: string, month: string, current: number): number {
  let b = current; for (const [m, a] of finAfter.get(clubId) ?? []) if (m >= month) b -= a; return b;
}

// player_development por temporada
const dev = new Map<number, Array<{ id: string; club: string | null; before: number; after: number }>>();
for (const r of all('SELECT player_id, season, club_id, overall_before, overall_after FROM player_development')) {
  (dev.get(N(r.season)) ?? dev.set(N(r.season), []).get(N(r.season))!).push({ id: S(r.player_id), club: r.club_id == null ? null : S(r.club_id), before: N(r.overall_before), after: N(r.overall_after) });
}
const pl = new Map(all('SELECT id, first_name, last_name, birth_date, nationality, position, youth_club_id, retired FROM players').map((p) => [S(p.id), p]));
const lastDev = new Map(all('SELECT player_id, MIN(season) f, MAX(season) l FROM player_development GROUP BY player_id').map((r) => [S(r.player_id), { f: N(r.f), l: N(r.l) }]));

function build(season: number, mode: { incl: boolean; month: string; ovr: 'before' | 'after' }) {
  const date = `${season + 1}-07-01`;
  const rep = reputationAt(date, mode.incl);
  const rows = dev.get(season) ?? [];
  // força na data: países de julho ainda não viraram (antes da evolução); países de janeiro já viraram (depois)
  const janClub = new Set(clubRows.filter((c) => (startMonth.get(S(c.country_id)) ?? 7) === 1).map((c) => S(c.id)));
  const ovrOf = (r: { club: string | null; before: number; after: number }) => (mode.ovr === 'after' || (r.club && janClub.has(r.club)) ? r.after : r.before);
  const byClub = new Map<string, number[]>();
  for (const r of rows) if (r.club) (byClub.get(r.club) ?? byClub.set(r.club, []).get(r.club)!).push(ovrOf(r));
  const clubs = clubRows.map((c) => {
    const id = S(c.id), country = S(c.country_id), hist = leagueAt.get(id);
    const jan = (startMonth.get(country) ?? 7) === 1;
    const lg = (jan ? hist?.get(season + 1) ?? hist?.get(season) : hist?.get(season))?.league ?? S(c.league_id);
    const ovrs = (byClub.get(id) ?? []).sort((a, b) => b - a); const top = ovrs.slice(0, 14);
    return [id, lg, rep.get(id) ?? 0, balanceAt(id, mode.month.replace('Y', String(season + 1)), N(c.balance)), N(c.fans), ovrs.length,
      top.length ? r1(top.reduce((s, x) => s + x, 0) / top.length) : 0, null, null];
  });
  const players = rows.filter((r) => ovrOf(r) >= 66).map((r) => { const p = pl.get(r.id)!; return [r.id, `${S(p.first_name)} ${S(p.last_name)}`, S(p.birth_date), S(p.nationality), S(p.position), r.club, ovrOf(r), null, null, p.youth_club_id == null ? null : S(p.youth_club_id)]; });
  const withClub = rows.filter((r) => r.club);
  let retired = 0; for (const [id, d] of lastDev) if (d.l < season && N(pl.get(id)!.retired) === 1) retired++;
  const counts = { active: rows.length, retired, free: rows.length - withClub.length, avgOvr: withClub.reduce((s, r) => s + ovrOf(r), 0) / Math.max(1, withClub.length) };
  return { tag: `fim-${season}`, date, season, counts, clubs, players, rebuilt: 1 };
}

// ---------------------------------------------------------------- validação contra as fotos reais
const MAIN = new Set(['eng', 'esp', 'ger', 'ita', 'fra', 'bra']);
const mainClubs = new Set(clubRows.filter((c) => MAIN.has(S(c.country_id))).map((c) => S(c.id)));
const modes = [
  { incl: false, month: 'Y-07', ovr: 'before' as const }, { incl: true, month: 'Y-07', ovr: 'before' as const },
  { incl: false, month: 'Y-08', ovr: 'after' as const }, { incl: true, month: 'Y-08', ovr: 'after' as const },
];
const score = (m: typeof modes[number]) => {
  const tot = { lg: 0, rep: 0, bal: 0, size: 0, top: 0, n: 0, p66: 0, p66r: 0, sizeErr: 0, topErr: 0, lgBy: {} as Record<string, number> };
  for (const s of real.filter((x) => x.tag.startsWith('fim-'))) {
    const b = build(s.season, m); const bm = new Map(b.clubs.map((c) => [c[0], c]));
    for (const c of s.clubs) {
      if (!mainClubs.has(S(c[0]))) continue; const x = bm.get(S(c[0]))!; tot.n++;
      if (x[1] !== c[1]) { tot.lg++; const k = `${c[1]}→${x[1]}`; tot.lgBy[k] = (tot.lgBy[k] ?? 0) + 1; } tot.sizeErr += Math.abs(N(x[5]) - N(c[5])); tot.topErr += Math.abs(N(x[6]) - N(c[6])); if (x[2] !== c[2]) tot.rep++; if (x[3] !== c[3]) tot.bal++; if (x[5] !== c[5]) tot.size++; if (Math.abs(N(x[6]) - N(c[6])) > 0.5) tot.top++;
    }
    tot.p66 += b.players.length; tot.p66r += s.players.length;
  }
  tot.sizeErr = r1(tot.sizeErr / tot.n); tot.topErr = Math.round(tot.topErr / tot.n * 100) / 100; tot.lgBy = Object.fromEntries(Object.entries(tot.lgBy).sort((a, b) => b[1] - a[1]).slice(0, 8)); return tot;
};
if (process.argv[3] === 'check') { for (const m of modes.slice(0, 1)) console.log(JSON.stringify(m), JSON.stringify(score(m))); process.exit(0); }

const mode = modes[Number(process.argv[3] ?? 0)]!;
console.log('modo', mode, score(mode));
const first = real.find((x) => x.tag.startsWith('fim-'))!.season;
const out: string[] = [];
// início: a base como foi carregada (reputação, saldo antes do 1º mês, elencos da base)
{
  const rep = reputationAt('2026-07-01', false);
  const byClub = new Map<string, number[]>(); for (const p of base.players) if (p.clubId) (byClub.get(p.clubId) ?? byClub.set(p.clubId, []).get(p.clubId)!).push(p.overall);
  const clubs = base.clubs.map((c) => { const o = (byClub.get(c.id) ?? []).sort((a, b) => b - a); const t = o.slice(0, 14); const cur = clubRows.find((x) => x.id === c.id)!;
    return [c.id, c.leagueId, rep.get(c.id)!, balanceAt(c.id, '0000', N(cur.balance)), N(cur.fans), o.length, t.length ? r1(t.reduce((s, x) => s + x, 0) / t.length) : 0, null, null]; });
  const players = base.players.filter((p) => p.overall >= 66).map((p) => [p.id, `${p.firstName} ${p.lastName}`, p.birthDate, p.nationality, p.position, p.clubId ?? null, p.overall, null, null, null]);
  const withClub = base.players.filter((p) => p.clubId);
  out.push(JSON.stringify({ tag: 'inicio', date: '2026-07-01', season: 2026, counts: { active: base.players.length, retired: 0, free: base.players.length - withClub.length, avgOvr: withClub.reduce((s, p) => s + p.overall, 0) / withClub.length }, clubs, players, rebuilt: 1 }));
}
for (let s = 2026; s < first; s++) out.push(JSON.stringify(build(s, mode)));
fs.writeFileSync(path.join(dir, 'snap-rebuilt.jsonl'), out.join('\n') + '\n');
console.log(`snap-rebuilt.jsonl: ${out.length} fotos (início + ${2026}–${first - 1})`);
