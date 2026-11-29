/**
 * Análise da saga (lab/debug/saga.ts): lê `<pasta>/career.db` (só leitura) e `<pasta>/snap.jsonl` e grava `<pasta>/data.json`, que o
 * relatório (saga-report.html) embute.
 *
 *   node --disable-warning=ExperimentalWarning lab/debug/saga-analyze.ts <pasta>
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

type ClubRow = [string, string, number, number, number, number, number, number, number];
type PlayerRow = [string, string, string, string, string, string | null, number, number, number, string | null];
interface Snap { tag: string; date: string; season: number; counts: Record<string, number>; clubs: ClubRow[]; players: PlayerRow[]; rebuilt?: number }
const readSnaps = (f: string): Snap[] => fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
// fotos reais (snap.jsonl) têm prioridade; as que se perderam vêm da reconstrução (saga-rebuild.ts), marcadas com `rebuilt`
const realSnaps = readSnaps('snap.jsonl');
const realTags = new Set(realSnaps.map((s) => s.tag));
const snaps: Snap[] = [...readSnaps('snap-rebuilt.jsonl').filter((s) => !realTags.has(s.tag)), ...realSnaps]
  .sort((a, b) => (a.tag === 'inicio' ? -1 : b.tag === 'inicio' ? 1 : a.season - b.season));
const rebuiltSeasons = snaps.filter((s) => s.rebuilt).map((s) => (s.tag === 'inicio' ? s.season - 1 : s.season));

const MAIN = ['eng', 'esp', 'ger', 'ita', 'fra', 'bra'];
const base = baseUniverse().world;
const basePlayers = new Set(base.players.map((p) => p.id));

// ------------------------------------------------------------------ dicionários
const countries = Object.fromEntries(all('SELECT id, name, code FROM countries').map((c) => [S(c.id), { name: S(c.name), code: S(c.code) }]));
const leagues = Object.fromEntries(all('SELECT id, name, country_id, tier FROM leagues').map((l) => [S(l.id), { name: S(l.name), country: S(l.country_id), tier: N(l.tier) }]));
const clubs = Object.fromEntries(all('SELECT id, name, short_name, country_id FROM clubs').map((c) => [S(c.id), { name: S(c.name), short: S(c.short_name), country: S(c.country_id) }]));
const comps = new Map(all('SELECT id, kind, league_id, country_id, season, name, confederation FROM competitions').map((c) => [S(c.id), c]));
/** chave estável da competição entre temporadas (a mesma da sala de troféus) */
function compKey(id: string): { key: string; kind: string; country: string | null; name: string } {
  const c = comps.get(id)!;
  const kind = S(c.kind);
  if (kind === 'league') return { key: S(c.league_id), kind, country: leagues[S(c.league_id)]!.country, name: leagues[S(c.league_id)]!.name };
  if (kind === 'continental') return { key: id.replace(/[-_]?\d{4}(\/\d{2})?$/, '').replace(/\d{4}$/, ''), kind, country: null, name: S(c.name).replace(/\s*\d{4}(\/\d{2})?\s*$/, '') };
  const k = id.replace(/[-_]\d{4}$/, '').replace(/\d{4}$/, '');
  return { key: k, kind: k.startsWith('sup') ? 'supercup' : kind, country: c.country_id == null ? null : S(c.country_id), name: S(c.name).replace(/\s*\d{4}(\/\d{2})?\s*$/, '') };
}

// ------------------------------------------------------------------ títulos
const trophies = all('SELECT season, club_id, competition_id FROM trophies ORDER BY season').map((t) => ({ season: N(t.season), club: S(t.club_id), ...compKey(S(t.competition_id)) }));
const compNames: Record<string, { name: string; kind: string; country: string | null }> = {};
for (const t of trophies) compNames[t.key] = { name: t.name, kind: t.kind, country: t.country };

// campeões por competição (liga 1ª divisão, copa, supercopa dos 6 países; continentais)
const champions: Record<string, Array<[number, string]>> = {};
for (const t of trophies) {
  const relevant = t.kind === 'continental' || (t.country && MAIN.includes(t.country) && (t.kind === 'cup' || t.kind === 'supercup' || (t.kind === 'league' && leagues[t.key]?.tier === 1)));
  if (!relevant) continue;
  (champions[t.key] ??= []).push([t.season, t.club]);
}

// vices e finais continentais
const continental = all(`SELECT season, competition_id, club_id, comp, stage FROM continental_results WHERE stage IN ('champion', 'runnerUp', 'sf') ORDER BY season`).map((r) => ({ season: N(r.season), comp: S(r.comp), club: S(r.club_id), stage: S(r.stage) }));

// classificações finais das ligas principais (1ª divisão), para vices e pontos
const tables: Record<string, Record<number, string[]>> = {};
for (const r of all(`SELECT sr.season, sr.club_id, sr.position, c.league_id FROM season_results sr JOIN competitions c ON c.id = sr.competition_id WHERE c.kind = 'league' ORDER BY sr.season, sr.position`)) {
  const lg = S(r.league_id); if (!leagues[lg] || !MAIN.includes(leagues[lg]!.country) || leagues[lg]!.tier > 2) continue;
  ((tables[lg] ??= {})[N(r.season)] ??= []).push(S(r.club_id));
}

// ------------------------------------------------------------------ jogadores
// pico de força: player_development (todas as viradas) + fotos das temporadas
const peak = new Map<string, { ovr: number; season: number; age: number; club: string | null }>();
for (const r of all('SELECT player_id, season, club_id, age, overall_after FROM player_development')) {
  const id = S(r.player_id), o = N(r.overall_after), cur = peak.get(id);
  if (!cur || o > cur.ovr) peak.set(id, { ovr: o, season: N(r.season), age: N(r.age), club: r.club_id == null ? null : S(r.club_id) });
}
const lastDev = new Map(all('SELECT player_id, MAX(season) AS s, MIN(season) AS f FROM player_development GROUP BY player_id').map((r) => [S(r.player_id), { last: N(r.s), first: N(r.f) }]));
const players = new Map(all(`SELECT id, first_name, last_name, birth_date, nationality, position, club_id, overall, potential_hidden, market_value, retired, youth_club_id FROM players`).map((p) => [S(p.id), p]));
const pname = (id: string) => { const p = players.get(id); return p ? `${S(p.first_name)} ${S(p.last_name)}`.trim() : id; };

// estatísticas de carreira (ligas completas, copas e continentais com relatório)
const career = new Map<string, { apps: number; goals: number; assists: number; rating: number; clubs: Map<string, { apps: number; goals: number }> }>();
for (const r of all('SELECT player_id, club_id, SUM(appearances) a, SUM(goals) g, SUM(assists) s, SUM(rating_sum) rt FROM player_season_stats GROUP BY player_id, club_id')) {
  const id = S(r.player_id); const c = career.get(id) ?? { apps: 0, goals: 0, assists: 0, rating: 0, clubs: new Map() };
  c.apps += N(r.a); c.goals += N(r.g); c.assists += N(r.s); c.rating += N(r.rt); c.clubs.set(S(r.club_id), { apps: N(r.a), goals: N(r.g) }); career.set(id, c);
}
// artilharia por temporada nas ligas principais
const scorers: Record<string, Array<[number, string, string, number]>> = {};
for (const r of all(`SELECT c.league_id, c.season, s.player_id, s.club_id, s.goals FROM player_season_stats s JOIN competitions c ON c.id = s.competition_id
  WHERE c.kind = 'league' AND s.goals > 0 ORDER BY c.season, s.goals DESC`)) {
  const lg = S(r.league_id); if (!leagues[lg] || leagues[lg]!.tier !== 1 || !MAIN.includes(leagues[lg]!.country)) continue;
  const arr = (scorers[lg] ??= []); if (!arr.some((x) => x[0] === N(r.season))) arr.push([N(r.season), pname(S(r.player_id)), S(r.club_id), N(r.goals)]);
}

const pinfo = (id: string) => {
  const p = players.get(id)!; const pk = peak.get(id); const c = career.get(id);
  const topClub = c ? [...c.clubs].sort((a, b) => b[1].apps - a[1].apps)[0]?.[0] ?? null : null;
  return {
    id, name: pname(id), nat: S(p.nationality), pos: S(p.position), born: S(p.birth_date).slice(0, 4), regen: !basePlayers.has(id), retired: N(p.retired) === 1,
    peak: pk?.ovr ?? N(p.overall), peakSeason: pk?.season ?? null, peakAge: pk?.age ?? null, peakClub: pk?.club ?? null,
    ovr: N(p.overall), club: p.club_id == null ? null : S(p.club_id), youth: p.youth_club_id == null ? null : S(p.youth_club_id),
    apps: c?.apps ?? 0, goals: c?.goals ?? 0, assists: c?.assists ?? 0, rating: c && c.apps ? r1(c.rating / c.apps) : null, mainClub: topClub,
    last: lastDev.get(id)?.last ?? null,
  };
};

const ids = [...players.keys()];
const greatest = ids.filter((id) => (peak.get(id)?.ovr ?? 0) >= 78).map(pinfo).sort((a, b) => b.peak - a.peak || b.apps - a.apps).slice(0, 80);
const topScorersAll = [...career].sort((a, b) => b[1].goals - a[1].goals).slice(0, 40).map(([id]) => pinfo(id));
const topAssistsAll = [...career].sort((a, b) => b[1].assists - a[1].assists).slice(0, 20).map(([id]) => pinfo(id));
// regen = jogador gerado pelo jogo (não estava na base); conta só quem chegou a um elenco profissional (club_id numa virada ou hoje)
const debut = new Map(all(`SELECT d.player_id, d.season, d.club_id FROM player_development d
  JOIN (SELECT player_id, MIN(season) s FROM player_development WHERE club_id IS NOT NULL GROUP BY player_id) f ON f.player_id = d.player_id AND f.s = d.season`)
  .map((r) => [S(r.player_id), { season: N(r.season), club: S(r.club_id) }]));
const generated = ids.filter((id) => !basePlayers.has(id));
const regens = generated.filter((id) => debut.has(id) || players.get(id)!.club_id != null);
const regenBest = regens.map((id) => ({ ...pinfo(id), debutClub: debut.get(id)?.club ?? null })).sort((a, b) => b.peak - a.peak || b.apps - a.apps).slice(0, 60);
// melhor de cada temporada (pela força na foto do fim da temporada)
const bestBySeason = snaps.filter((s) => s.tag !== 'inicio').map((s) => {
  const top = [...s.players].sort((a, b) => b[6] - a[6]).slice(0, 5);
  return { season: s.season, top: top.map((p) => ({ id: p[0], name: p[1], ovr: p[6], club: p[5], age: s.season - Number(p[2].slice(0, 4)), regen: !basePlayers.has(p[0]) })) };
});

// regens por temporada de estreia profissional e clube formador (o da estreia)
const regenBySeason: Record<number, { n: number; n70: number; n80: number }> = {};
const academies = new Map<string, { n: number; best: number; sum: number }>();
const regenNat = new Map<string, number>();
for (const id of regens) {
  const d = debut.get(id) ?? { season: snaps.at(-1)!.season, club: S(players.get(id)!.club_id) };
  const pk = peak.get(id)?.ovr ?? N(players.get(id)!.overall);
  const e = (regenBySeason[d.season] ??= { n: 0, n70: 0, n80: 0 }); e.n++; if (pk >= 70) e.n70++; if (pk >= 80) e.n80++;
  const a = academies.get(d.club) ?? { n: 0, best: 0, sum: 0 }; a.n++; a.best = Math.max(a.best, pk); a.sum += pk; academies.set(d.club, a);
  const nat = S(players.get(id)!.nationality); regenNat.set(nat, (regenNat.get(nat) ?? 0) + 1);
}
const academyTop = [...academies].filter(([, a]) => a.n >= 5).map(([club, a]) => ({ club, n: a.n, best: a.best, avg: r1(a.sum / a.n) })).sort((a, b) => b.best - a.best || b.avg - a.avg).slice(0, 25);

// aposentadorias: última temporada em player_development; quem se aposentou com pico ≥ 80
const retiredIds = ids.filter((id) => N(players.get(id)!.retired) === 1);
const retiredBySeason: Record<number, { n: number; ages: number[]; n80: number }> = {};
for (const id of retiredIds) {
  const last = lastDev.get(id)?.last; if (last == null) continue;
  const e = (retiredBySeason[last] ??= { n: 0, ages: [], n80: 0 });
  e.n++; e.ages.push(last + 1 - Number(S(players.get(id)!.birth_date).slice(0, 4))); if ((peak.get(id)?.ovr ?? 0) >= 80) e.n80++;
}
const retirements = Object.entries(retiredBySeason).map(([s, e]) => ({ season: N(s), n: e.n, n80: e.n80, age: r1(e.ages.reduce((a, b) => a + b, 0) / e.ages.length) })).sort((a, b) => a.season - b.season);
const notableRetired = retiredIds.filter((id) => (peak.get(id)?.ovr ?? 0) >= 80).map(pinfo).map((p) => ({ ...p, retiredAge: p.last != null ? p.last + 1 - Number(p.born) : null }))
  .sort((a, b) => b.peak - a.peak).slice(0, 50);

// ------------------------------------------------------------------ transferências
const transfers = all(`SELECT date, player_id, from_club_id, to_club_id, fee FROM transfers WHERE fee > 0 ORDER BY fee DESC LIMIT 40`).map((t) => ({ date: S(t.date), player: pname(S(t.player_id)), pid: S(t.player_id), from: t.from_club_id == null ? null : S(t.from_club_id), to: S(t.to_club_id), fee: N(t.fee) }));
const transferYears = all(`SELECT CAST(substr(date, 1, 4) AS INTEGER) y, COUNT(*) n, SUM(fee) total, MAX(fee) mx, COUNT(*) FILTER (WHERE fee > 0) paid FROM transfers GROUP BY y ORDER BY y`).map((r) => ({ y: N(r.y), n: N(r.n), paid: N(r.paid), total: N(r.total), max: N(r.mx) }));
const netSpend = all(`SELECT club, SUM(v) v FROM (SELECT to_club_id club, -fee v FROM transfers UNION ALL SELECT from_club_id club, fee v FROM transfers WHERE from_club_id IS NOT NULL) GROUP BY club`);
const net = Object.fromEntries(netSpend.map((r) => [S(r.club), N(r.v)]));

// ------------------------------------------------------------------ finanças por clube e temporada (ligas completas)
const finance: Record<string, Record<string, Record<string, number>>> = {};
for (const r of all(`SELECT club_id, substr(month, 1, 4) y, category, SUM(amount) a FROM finance_months GROUP BY club_id, y, category`)) {
  ((finance[S(r.club_id)] ??= {})[S(r.y)] ??= {})[S(r.category)] = N(r.a);
}

// ------------------------------------------------------------------ técnicos da IA
const coachSpells = all(`SELECT club_id, COUNT(*) n, COUNT(*) FILTER (WHERE end_reason = 'sacked') sacked FROM ai_coach_spells GROUP BY club_id`);
const sackings = Object.fromEntries(coachSpells.map((r) => [S(r.club_id), { spells: N(r.n), sacked: N(r.sacked) }]));
const sackYears = all(`SELECT CAST(substr(end_date, 1, 4) AS INTEGER) y, COUNT(*) n FROM ai_coach_spells WHERE end_reason = 'sacked' GROUP BY y ORDER BY y`).map((r) => ({ y: N(r.y), n: N(r.n) }));

// ------------------------------------------------------------------ clubes: série temporal (das fotos) dos 6 países + CONMEBOL nas continentais
const contClubs = new Set(continental.map((c) => c.club));
const trackedClubs = Object.keys(clubs).filter((id) => MAIN.includes(clubs[id]!.country) || contClubs.has(id));
const series: Record<string, Array<[number, string, number, number, number, number, number, number, number]>> = {};
for (const s of snaps) for (const c of s.clubs) {
  if (!trackedClubs.includes(c[0])) continue;
  (series[c[0]] ??= []).push([s.tag === 'inicio' ? s.season - 1 : s.season, c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8]]);
}
// principais jogadores de cada clube: mais jogos pelo clube e maior pico enquanto esteve lá (das fotos)
const clubStars: Record<string, Array<{ id: string; name: string; apps: number; goals: number; peak: number }>> = {};
const peakAt = new Map<string, Map<string, number>>(); // club -> player -> maior força numa foto
for (const s of snaps) for (const p of s.players) if (p[5]) { const m = peakAt.get(p[5]) ?? new Map(); m.set(p[0], Math.max(m.get(p[0]) ?? 0, p[6])); peakAt.set(p[5], m); }
for (const club of trackedClubs) {
  const byApps = new Map<string, { apps: number; goals: number }>();
  for (const [pid, c] of career) { const x = c.clubs.get(club); if (x) byApps.set(pid, x); }
  const pk = peakAt.get(club) ?? new Map();
  const cand = new Set([...[...byApps].sort((a, b) => b[1].apps - a[1].apps).slice(0, 8).map(([id]) => id), ...[...pk].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id]) => id)]);
  clubStars[club] = [...cand].map((id) => ({ id, name: pname(id), apps: byApps.get(id)?.apps ?? 0, goals: byApps.get(id)?.goals ?? 0, peak: pk.get(id) ?? peak.get(id)?.ovr ?? 0 }))
    .sort((a, b) => b.peak - a.peak || b.apps - a.apps).slice(0, 10);
}

// força média das 1ªs divisões ao longo do tempo
const leagueStrength: Record<string, Array<[number, number, number, number]>> = {};
for (const s of snaps) {
  const by = new Map<string, number[]>(), rep = new Map<string, number[]>(), bal = new Map<string, number[]>();
  for (const c of s.clubs) { const lg = leagues[c[1]]; if (!lg || lg.tier > 1) continue; (by.get(c[1]) ?? by.set(c[1], []).get(c[1])!).push(c[6]); (rep.get(c[1]) ?? rep.set(c[1], []).get(c[1])!).push(c[2]); (bal.get(c[1]) ?? bal.set(c[1], []).get(c[1])!).push(c[3]); }
  for (const [lg, arr] of by) (leagueStrength[lg] ??= []).push([s.tag === 'inicio' ? s.season - 1 : s.season, r1(arr.reduce((a, b) => a + b, 0) / arr.length), r1(rep.get(lg)!.reduce((a, b) => a + b, 0) / arr.length), Math.round(bal.get(lg)!.reduce((a, b) => a + b, 0) / arr.length)]);
}

const world = snaps.map((s) => ({ season: s.tag === 'inicio' ? s.season - 1 : s.season, ...s.counts, players66: s.players.length, p80: s.players.filter((p) => p[6] >= 80).length, p85: s.players.filter((p) => p[6] >= 85).length,
  regenShare: r1(100 * s.players.filter((p) => !basePlayers.has(p[0])).length / Math.max(1, s.players.length)),
  r80: r1(100 * s.players.filter((p) => p[6] >= 80 && !basePlayers.has(p[0])).length / Math.max(1, s.players.filter((p) => p[6] >= 80).length)) }));

const out = {
  generated: new Date().toISOString(), rebuiltSeasons, seasons: [snaps[0]!.season, snaps.at(-1)!.season], startDate: snaps[0]!.date, endDate: snaps.at(-1)!.date,
  countries, leagues, clubs: Object.fromEntries(trackedClubs.concat(Object.keys(clubs).filter((id) => !trackedClubs.includes(id) && (transfers.some((t) => t.from === id || t.to === id) || greatest.some((g) => g.club === id || g.mainClub === id || g.peakClub === id)))).map((id) => [id, clubs[id]])),
  main: MAIN, compNames, champions, continental, tables, scorers, trophies: trophies.filter((t) => t.country == null || MAIN.includes(t.country)).map((t) => [t.season, t.club, t.key]),
  greatest, topScorersAll, topAssistsAll, bestBySeason, regenBest, regenBySeason, academyTop, regenNat: [...regenNat].sort((a, b) => b[1] - a[1]).slice(0, 15), regenTotal: regens.length, generatedTotal: generated.length,
  retirements, notableRetired, retiredTotal: retiredIds.length,
  transfers, transferYears, net, finance, sackings, sackYears, series, clubStars, leagueStrength, world,
};
fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(out));
console.log(`data.json: ${(fs.statSync(path.join(dir, 'data.json')).size / 1e6).toFixed(1)} MB · clubes ${trackedClubs.length} · títulos ${trophies.length} · regens ${regens.length} · aposentados ${retiredIds.length}`);
