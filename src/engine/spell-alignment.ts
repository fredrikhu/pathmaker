import type { AlignmentDescriptor, ClassDef, DeityDef, SpellDef } from '../content/model';
import type { Alignment, CastingBlock, OpposedAlignment, OpposedSpell } from './types';

// "A cleric can't cast spells of an alignment opposed to her own or her deity's (if she has one)."
// The same feature is printed for the druid, hunter, inquisitor and warpriest, and for no other class:
// an oracle, paladin, ranger or shaman is not bound by it, whatever they believe. `noOpposedSpells`
// marks the five.

/** Each descriptor's letter in a two-letter alignment code, and the descriptor it is opposed to. */
const ALIGNMENTS: { alignment: AlignmentDescriptor; letter: string; opposite: AlignmentDescriptor }[] = [
  { alignment: 'good', letter: 'G', opposite: 'evil' },
  { alignment: 'evil', letter: 'E', opposite: 'good' },
  { alignment: 'lawful', letter: 'L', opposite: 'chaotic' },
  { alignment: 'chaotic', letter: 'C', opposite: 'lawful' },
];
const partsOf = (code: Alignment | null | undefined) => ALIGNMENTS.filter((a) => code?.includes(a.letter));

/** The alignments whose spells a class cannot cast. The character's own alignment is given as the
 *  reason before the deity's, being the one the player can see at a glance. Neutral opposes nothing,
 *  so a neutral character of a neutral god casts everything. */
export function opposedAlignments(
  klass: Pick<ClassDef, 'noOpposedSpells'>,
  alignment: Alignment | null,
  deity: DeityDef | undefined,
): OpposedAlignment[] {
  if (!klass.noOpposedSpells) return [];
  const faith = deity && deity.id !== 'none' ? deity : undefined;
  const out: OpposedAlignment[] = [];
  for (const [who, code] of [['your alignment', alignment], [faith?.name, faith?.alignment]] as const)
    for (const { opposite } of partsOf(code))
      if (!out.some((o) => o.alignment === opposite)) out.push({ alignment: opposite, to: `${who} (${code})` });
  return out;
}

/** Why a class cannot cast a spell because of its alignment, or null when it can. */
export function opposedSpell(
  spell: SpellDef,
  klass: Pick<ClassDef, 'noOpposedSpells'>,
  alignment: Alignment | null,
  deity: DeityDef | undefined,
): OpposedSpell | null {
  const has = spell.castersAlignment ? partsOf(alignment).map((a) => a.alignment) : spell.alignments;
  if (!has) return null;
  const clash = opposedAlignments(klass, alignment, deity).find((o) => has.includes(o.alignment));
  return clash ? { alignment: clash.alignment, why: `${clash.alignment} spell, opposed to ${clash.to}` } : null;
}

/** What a caster can do with a spell whose alignment is settled when it is cast. */
export interface AlignmentAtCast {
  /** The limits that apply, in words: "No evil creatures: opposed to your alignment (NG)". Left out
   *  when nothing on the spell's lists is affected. */
  limits: string[];
  /** What a summon spell can bring, the highest list first. Empty for one with no lists. `barred` is the short reason a creature cannot be brought. */
  lists: { level: number; count: string; creatures: { name: string; yours?: true; barred?: string }[] }[];
  /** What the creatures marked as `yours` come with. Absent when there are none. */
  yours?: string;
}

/** The limits an alignment puts on a spell that takes it from the creature it summons or from the
 *  caster's choice, with the creatures its caster cannot bring marked. Null for any other spell.
 *  `inBonusSlot` applies the limit an alignment domain puts on the spell it grants. */
export function alignmentAtCast(
  spell: SpellDef,
  block: Pick<CastingBlock, 'opposedAlignments' | 'bonusSlot'>,
  alignment: Alignment | null,
  inBonusSlot = false,
): AlignmentAtCast | null {
  if (!spell.summons && !spell.alignsWeapon) return null;
  const opposed = block.opposedAlignments ?? [];
  const only = inBonusSlot ? block.bonusSlot?.onlyAligned?.[spell.id] : undefined;
  const own = partsOf(alignment).map((a) => a.alignment);
  // A spell with no lists can call anything, or make a weapon anything, so every limit bears on it.
  let limited = !spell.summons?.length;

  const lists = (spell.summons ?? []).map((group) => ({
    ...group,
    creatures: group.creatures.map((c) => {
      const has = c.yours ? own : c.alignments ?? [];
      const clash = opposed.find((o) => has.includes(o.alignment));
      if (clash) limited = true;
      const barred = clash ? `${clash.alignment}: opposed`
        : only && !only.some((a) => has.includes(a)) ? `not ${only.join(' or ')}` : undefined;
      return { name: c.name, ...(c.yours ? { yours: c.yours } : {}), ...(barred ? { barred } : {}) };
    }),
  }));

  const no = (what: string) => (spell.alignsWeapon ? `Can’t make the weapon ${what}` : `No ${what} creatures`);
  const just = (what: string) => (spell.alignsWeapon ? `Only to make the weapon ${what}` : `Only ${what} creatures`);
  const limits: string[] = [];
  if (limited)
    for (const to of new Set(opposed.map((o) => o.to)))
      limits.push(`${no(opposed.filter((o) => o.to === to).map((o) => o.alignment).join(' or '))}: opposed to ${to}`);
  if (only) limits.push(`${just(only.join(' or '))}: your domain grants it as a ${only.join(' or ')} spell`);

  // "Summoned with the celestial template, if you are good, and the fiendish template, if you are evil.
  // If you are neutral, you may choose which template to apply."
  const template = own.includes('good') ? 'the celestial template' : own.includes('evil') ? 'the fiendish template'
    : 'the celestial or the fiendish template, as you choose';
  const yours = lists.some((l) => l.creatures.some((c) => c.yours))
    ? `takes your alignment, whatever is usual for its kind, and ${template}` : undefined;
  return { limits, lists, ...(yours ? { yours } : {}) };
}
