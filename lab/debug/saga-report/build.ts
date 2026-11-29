/**
 * Monta o relatório da saga: embute `<pasta>/data.json` (saga-analyze.ts) e `text.json` (textos escritos depois de ler os dados) em page.html.
 *
 *   node lab/debug/saga-report/build.ts <pasta> <saída.html> [text.json]
 */
import fs from 'node:fs';
import path from 'node:path';
const [dir, out, textArg] = process.argv.slice(2);
const here = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const safe = (s: string) => s.replace(/</g, '\u003c');
const data = fs.readFileSync(path.join(dir!, 'data.json'), 'utf8');
const text = fs.readFileSync(textArg ?? path.join(here, 'text.json'), 'utf8');
JSON.parse(text);
const page = fs.readFileSync(path.join(here, 'page.html'), 'utf8').replace('__DATA__', () => safe(data)).replace('__TEXT__', () => safe(text));
fs.mkdirSync(path.dirname(out!), { recursive: true });
fs.writeFileSync(out!, page);
console.log(`${out}: ${(page.length / 1e6).toFixed(2)} MB`);
