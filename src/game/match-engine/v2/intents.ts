/**
 * Intenções de cada jogador no motor v2 (v0.12, Etapa B). A forma do time (`shape` em `engine.ts`) decide o alvo de cada jogador e
 * marca o motivo: é esse código que vai para o trajeto (um byte por jogador em cada quadro) e que a tela mostra ao clicar num
 * jogador. Puro, sem dependência do motor: usado também pela tela e pelos testes.
 */
import type { Position } from '../../../shared/types.ts';
import type { RoleDef } from '../playerRoles.ts';

export const INTENT = {
  // com a bola do time
  hold: 0, support: 1, width: 2, behind: 3, box: 4, drop: 5, overlap: 6, offer: 7,
  // sem a bola
  line: 10, block: 11, mark: 12, press: 13, cover: 14, recover: 15,
  // goleiro e lance
  keeper: 20, ball: 21, chase: 22,
} as const;
export type IntentCode = (typeof INTENT)[keyof typeof INTENT];

/** rótulo de cada intenção, como aparece na tela */
export const INTENT_LABEL: Record<number, string> = {
  [INTENT.hold]: 'Mantém a posição',
  [INTENT.support]: 'Apoio ao portador',
  [INTENT.width]: 'Dá amplitude',
  [INTENT.behind]: 'Infiltração às costas da defesa',
  [INTENT.box]: 'Ataca a área',
  [INTENT.drop]: 'Recua para receber',
  [INTENT.overlap]: 'Ultrapassagem pelo lado',
  [INTENT.offer]: 'Oferece-se na saída de bola',
  [INTENT.line]: 'Segura a linha defensiva',
  [INTENT.block]: 'Fecha espaço no bloco',
  [INTENT.mark]: 'Marcação',
  [INTENT.press]: 'Pressiona o portador',
  [INTENT.cover]: 'Cobertura de quem pressiona',
  [INTENT.recover]: 'Recomposição',
  [INTENT.keeper]: 'Goleiro: posição no gol',
  [INTENT.ball]: 'Com a bola',
  [INTENT.chase]: 'Corre para a bola',
};

/** corrida típica da função, sem a bola do adversário */
export type RunKind = 'behind' | 'drop' | 'overlap' | 'late';

/**
 * Corrida de cada função, tirada dos efeitos que a função já tem no motor (`fx`), sem tabela à parte:
 * - quem cai mais no impedimento (`offside` > 1: matador, atacante de velocidade) infiltra às costas da defesa;
 * - atacante ou meia que puxa para o meio-campo (`tilt.mid` ≥ 0,1: falso 9, armador) recua para receber;
 * - lateral ou ala com inclinação ofensiva (`tilt.att` > 0) ultrapassa pelo lado;
 * - meia que chega para finalizar (`shoot` ≥ 1,3: meia box-to-box, meia-atacante) entra na área de trás.
 */
export function runKind(slot: Position, role: RoleDef): RunKind | null {
  const fx = role.fx, tilt = fx.tilt ?? {};
  const fwd = slot === 'ST' || slot === 'CF' || slot === 'SS' || slot === 'LW' || slot === 'RW';
  const fb = slot === 'LB' || slot === 'RB' || slot === 'LWB' || slot === 'RWB';
  const mid = slot === 'CM' || slot === 'AM' || slot === 'LM' || slot === 'RM' || slot === 'DM';
  if ((fwd || slot === 'AM') && (tilt.mid ?? 0) >= 0.1) return 'drop';
  if (fwd && (fx.offside ?? 1) > 1) return 'behind';
  if (fb && (tilt.att ?? 0) > 0) return 'overlap';
  if (mid && slot !== 'DM' && (fx.shoot ?? 1) >= 1.3) return 'late';
  return null;
}
