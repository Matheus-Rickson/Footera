// Monta a página do relatório da bateria: page.tpl.html + <pasta>/data.json (lab/debug/analyze.ts) + lados (<pasta>/new_*.json,
// sides-v013.json com a medição da v0.13) + text.json (textos escritos depois de ler os dados). Grava <pasta>/bateria-20-mil.html.
//   node lab/debug/report/build.cjs <pasta>
const fs = require('fs');
const path = require('path');
const here = __dirname, dir = process.argv[2];
if (!dir) { console.error('uso: node lab/debug/report/build.cjs <pasta>'); process.exit(1); }
const J = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const D = J(path.join(dir, 'data.json'));
D.sides = { ...J(path.join(here, 'sides-v013.json')), newSynth: J(path.join(dir, 'new_synth.json')), newReal: J(path.join(dir, 'new_real.json')), newSwap: J(path.join(dir, 'new_realswap.json')) };
const text = fs.readFileSync(path.join(here, 'text.json'), 'utf8').trim();
JSON.parse(text);
const tpl = fs.readFileSync(path.join(here, 'page.tpl.html'), 'utf8');
const out = tpl.replace('/*__DATA__*/null', () => JSON.stringify(D).replace(/</g, '\u003c')).replace('/*__TEXT__*/null', () => text.replace(/</g, '\u003c'));
fs.writeFileSync(path.join(dir, 'bateria-20-mil.html'), out);
console.log('ok', out.length);
