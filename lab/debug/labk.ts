/**
 * Laboratório com constantes do motor v2 sobrescritas só neste processo (calibração; nunca grava nada):
 *   K2OV=finBase=0.45,jogDef=0.85 node lab/debug/labk.ts calibracao engine=v2 n=4000 perFormation=2520 --sem-arquivos
 */
import { K2 } from '../../src/game/match-engine/v2/engine.ts';
for (const kv of (process.env.K2OV ?? '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); (K2 as Record<string, unknown>)[k!] = Number(v); }
await import('../cli.ts');
