import type { AlignmentDescriptor, ClassDef, DeityDef, SpellDef } from '../content/model';
import type { Alignment, OpposedSpell } from './types';

// "A cleric can't cast spells of an alignment opposed to her own or her deity's (if she has one)."
// The same feature is printed for the druid, hunter, inquisitor and warpriest, and for no other class:
// an oracle, paladin, ranger or shaman is not bound by it, whatever they believe. `noOpposedSpells`
// marks the five.

/** The letter of the two-letter alignment code each descriptor is opposed to. */
const OPPOSES: Record<AlignmentDescriptor, string> = { evil: 'G', good: 'E', chaotic: 'L', lawful: 'C' };

/** Why a class cannot cast a spell because of its alignment, or null when it can. The character's own
 *  alignment is given as the reason before the deity's, being the one the player can see at a glance.
 *  Neutral opposes nothing, so a neutral character of a neutral god casts everything. */
export function opposedSpell(
  spell: SpellDef,
  klass: Pick<ClassDef, 'noOpposedSpells'>,
  alignment: Alignment | null,
  deity: DeityDef | undefined,
): OpposedSpell | null {
  if (!klass.noOpposedSpells || !spell.alignments) return null;
  const faith = deity && deity.id !== 'none' ? deity : undefined;
  for (const [who, code] of [['your alignment', alignment], [faith?.name, faith?.alignment]] as const) {
    const clash = code && spell.alignments.find((a) => code.includes(OPPOSES[a]));
    if (clash) return { alignment: clash, why: `${clash} spell, opposed to ${who} (${code})` };
  }
  return null;
}
