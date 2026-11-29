/**
 * Saga: um save inteiro simulado por várias temporadas, com o treinador sem clube (todos os clubes na IA), para ver o universo evoluir.
 * Nunca toca nos saves do jogo: cria a carreira num arquivo próprio (argumento `out`).
 *
 *   node --disable-warning=ExperimentalWarning lab/debug/saga.ts <pasta-de-saída> [temporadas=36] [semente=saga]
 *
 * Grava `<pasta>/career.db` (o save simulado) e `<pasta>/snap.jsonl`, uma linha por temporada com o que o banco sobrescreve
 * (saldo, reputação, torcida e elenco de cada clube; os melhores jogadores e onde estavam), tirada no dia da virada de julho.
 * Ligas completas (finanças, estatísticas individuais, base): as 1ª e 2ª divisões dos seis países principais (variável FULL muda).
 */
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { openDatabase } from '../../src/database/connection.ts';
import { createCareer } from '../../src/services/careerService.ts';
import { baseUniverse } from '../../src/services/universeService.node.ts';
import { advanceTime, getCareerState } from '../../src/database/repositories/competitionRepository.ts';
import { simulateMatchday } from '../../src/database/repositories/matchRepository.ts';
import { isSeasonComplete, startNextSeason } from '../../src/database/repositories/seasonRepository.ts';
import { fireCoach } from '../../src/database/repositories/boardRepository.ts';
import type { Coach } from '../../src/shared/types.ts';

const [outDir, seasonsArg, seedArg] = process.argv.slice(2);
if (!outDir) throw new Error('uso: saga.ts <pasta> [temporadas] [semente]');
const SEASONS = Number(seasonsArg ?? 36);
const FULL = (process.env.FULL ?? 'bra-1,bra-2,eng-1,eng-2,esp-1,esp-2,ger-1,ger-2,ita-1,ita-2,fra-1,fra-2').split(',');
fs.mkdirSync(outDir, { recursive: true });
const dbFile = path.join(outDir, 'career.db');
const snapFile = path.join(outDir, 'snap.jsonl');
if (fs.existsSync(dbFile)) throw new Error(`já existe: ${dbFile}`);
const N = (x: unknown) => Number(x);

const db = await openDatabase(dbFile);
{
  const u = baseUniverse();
  const world = { ...u.world, seed: seedArg ?? 'saga' };
  const start = world.clubs.find((c) => c.leagueId === 'eng-1')!;
  const coach: Coach = { firstName: 'Observador', lastName: 'Lab', birthDate: '1980-01-01', nationality: 'BRA', methodology: 'possession', reputation: 40, photoPath: null };
  createCareer(db, world, coach, start.id, new Date('2026-11-28T12:00:00Z'), u.applied, FULL);
  // treinador sai antes do 1º jogo: todos os clubes (inclusive o de partida) ficam com técnico da IA
  db.prepare("UPDATE career SET season_country = (SELECT country_id FROM clubs WHERE id = ?) WHERE id = 1").run(start.id);
  fireCoach(db, getCareerState(db).gameDate, 'Modo observador do laboratório.');
  fs.writeFileSync(snapFile, '');
  snapshot('inicio');
}

function snapshot(tag: string): void {
  const st = getCareerState(db);
  const clubs = db.prepare('SELECT id, league_id, reputation, balance, fans FROM clubs').all().map((c) => {
    const ps = db.prepare('SELECT overall, salary, market_value FROM players WHERE club_id = ? AND retired = 0 ORDER BY overall DESC').all(String(c.id));
    const top = ps.slice(0, 14).map((p) => N(p.overall));
    return [String(c.id), String(c.league_id), N(c.reputation), N(c.balance), N(c.fans), ps.length,
      top.length ? Math.round(top.reduce((s, x) => s + x, 0) / top.length * 10) / 10 : 0,
      ps.reduce((s, p) => s + N(p.salary), 0), ps.reduce((s, p) => s + N(p.market_value), 0)];
  });
  const players = db.prepare(`SELECT id, first_name, last_name, birth_date, nationality, position, club_id, overall, potential_hidden, market_value, youth_club_id
    FROM players WHERE retired = 0 AND overall >= 66`).all().map((p) => [String(p.id), `${p.first_name} ${p.last_name}`, String(p.birth_date), String(p.nationality),
    String(p.position), p.club_id == null ? null : String(p.club_id), N(p.overall), N(p.potential_hidden), N(p.market_value), p.youth_club_id == null ? null : String(p.youth_club_id)]);
  const counts = db.prepare(`SELECT COUNT(*) FILTER (WHERE retired = 0) AS active, COUNT(*) FILTER (WHERE retired = 1) AS retired,
    COUNT(*) FILTER (WHERE retired = 0 AND club_id IS NULL) AS free, AVG(overall) FILTER (WHERE retired = 0 AND club_id IS NOT NULL) AS avgOvr FROM players`).get()!;
  fs.appendFileSync(snapFile, JSON.stringify({ tag, date: st.gameDate, season: st.season, counts, clubs, players }) + '\n');
}

/**
 * O disco não comporta 36 temporadas de relatórios (cerca de 60 MB cada): relatórios com mais de 30 dias perdem lances, escalações e
 * estatísticas, e os jogadores ficam só com o essencial (minutos, nota, gols, assistências), o que o jogo ainda lê dos jogos recentes.
 * O placar fica em `fixtures` e `matches`. Só neste save de laboratório.
 */
function prune(date: string): void {
  const cut = new Date(Date.parse(date) - 30 * 86400000).toISOString().slice(0, 10);
  const rows = db.prepare("SELECT fixture_id, report_json FROM matches WHERE played_on < ? AND json_type(report_json, '$.events') IS NOT NULL").all(cut);
  const up = db.prepare('UPDATE matches SET report_json = ? WHERE fixture_id = ?');
  db.exec('BEGIN');
  for (const r of rows) {
    const j = JSON.parse(String(r.report_json)) as Record<string, unknown> & { players?: Array<Record<string, unknown>> };
    const slim = { v: j.v, detail: j.detail, home: j.home, away: j.away, homeGoals: j.homeGoals, awayGoals: j.awayGoals, decidedIn: j.decidedIn, winner: j.winner, pruned: 1,
      players: (j.players ?? []).map((p) => ({ id: p.id, name: p.name, team: p.team, minutes: p.minutes, rating: p.rating, goals: p.goals, assists: p.assists })) };
    up.run(JSON.stringify(slim), String(r.fixture_id));
  }
  // mais de 200 dias: só o placar
  const old = new Date(Date.parse(date) - 200 * 86400000).toISOString().slice(0, 10);
  db.prepare("UPDATE matches SET report_json = json_set(report_json, '$.players', json('[]')) WHERE played_on < ? AND json_array_length(report_json, '$.players') > 0").run(old);
  db.exec('COMMIT');
}

const scheduled = () => N(db.prepare("SELECT COUNT(*) AS n FROM fixtures WHERE status = 'scheduled'").get()!.n);
const t0 = performance.now();
let done = 0;
while (done < SEASONS) {
  const ts = performance.now();
  let guard = 0, matches = 0;
  for (;;) {
    if (guard++ > 3000) throw new Error('laço sem fim');
    const r = advanceTime(db, 'nextMatchday');
    if (r.pendingMatches > 0 || (!r.advanced && r.reason === 'pending_matches')) { simulateMatchday(db); matches++; continue; }
    if (!r.advanced && r.reason === 'season_complete' && isSeasonComplete(db)) break;
    if (!r.advanced) throw new Error(r.message);
  }
  snapshot(`fim-${getCareerState(db).season}`);
  startNextSeason(db, new Date('2026-11-28T12:00:00Z'), { quiet: true });
  prune(getCareerState(db).gameDate);
  done++;
  console.log(`temporada ${done}/${SEASONS} → ${getCareerState(db).season} · ${((performance.now() - ts) / 1000).toFixed(0)} s · dias de jogo ${matches} · pendentes ${scheduled()} · total ${((performance.now() - t0) / 60000).toFixed(1)} min`);
}
db.close();
console.log('fim');
