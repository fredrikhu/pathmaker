import type { AlignmentDescriptor } from './model';

// Which spells carry an alignment descriptor: the word in square brackets after the school, as in
// "School evocation [evil]". Read off the page of every spell in the catalogue on d20pfsrd. A spell
// not listed has none printed.
//
// "[see text]" is not listed. The summon spells, planar allies and bindings take the alignment of what
// they bring, which is in `summons.ts`. Elemental swarm brings nothing with an alignment. Align weapon
// takes the alignment the caster gives the weapon (`SpellDef.alignsWeapon`).
const BY_ALIGNMENT: Record<AlignmentDescriptor, string[]> = {
  chaotic: [
    'chaos-hammer', 'cloak-of-chaos', 'dispel-law', 'magic-circle-against-law', 'protection-from-law',
    'shard-of-chaos', 'word-of-chaos',
  ],
  evil: [
    'agonize', 'animate-dead', 'blasphemy', 'contagion', 'create-greater-undead', 'create-undead',
    'curse-water', 'cursed-earth', 'death-knell', 'desecrate', 'dispel-good', 'dread-bolt', 'epidemic',
    'fleshworm-infestation', 'greater-contagion', 'ki-leech', 'lesser-animate-dead',
    'magic-circle-against-good', 'nightmare', 'plague-carrier', 'plague-storm', 'protection-from-good',
    'symbol-of-pain', 'unhallow', 'unholy-aura', 'unholy-blight', 'unholy-ice', 'vision-of-hell',
  ],
  good: [
    'archons-aura', 'bestow-grace-of-the-champion', 'bless-water', 'consecrate', 'dispel-evil', 'hallow',
    'holy-aura', 'holy-ice', 'holy-smite', 'holy-sword', 'holy-word', 'magic-circle-against-evil',
    'protection-from-evil', 'sanctify-corpse', 'spear-of-purity',
  ],
  lawful: [
    'archons-aura', 'arrow-of-law', 'bestow-grace-of-the-champion', 'dictum', 'dispel-chaos',
    'magic-circle-against-chaos', 'order-s-wrath', 'protection-from-chaos', 'shield-of-law',
  ],
};

/** Spell id → its alignment descriptors. Two spells are both good and lawful. */
export const SPELL_ALIGNMENTS: Record<string, AlignmentDescriptor[]> = {};
for (const [alignment, ids] of Object.entries(BY_ALIGNMENT) as [AlignmentDescriptor, string[]][])
  for (const id of ids) (SPELL_ALIGNMENTS[id] ??= []).push(alignment);
