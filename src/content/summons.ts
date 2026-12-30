import type { AlignmentDescriptor, SummonedCreature, SummonGroup } from './model';

// "When you use a summoning spell to summon a creature with an alignment or elemental subtype, it is a
// spell of that type." So a summon spell has no alignment of its own: it has the creature's. Which
// creature is only known at the cast, and the spell falls into one of three kinds.

/** Table: Summon Monster, 1st to 9th level, as printed on the spell's page. `*` marks a creature that
 *  "always has an alignment that matches yours"; the brackets give an alignment subtype. The table
 *  calls the salamander evil, though its own page prints no such subtype; the table is followed. The
 *  optional additions from the Adventure Paths are left out. */
const MONSTERS: string[][] = [
  [
    'Dire rat*', 'Dog*', 'Dolphin*', 'Eagle*', 'Fire beetle*', 'Poisonous frog*', 'Pony (horse)*',
    'Viper (snake)*',
  ],
  [
    'Ant, giant (worker)*', 'Elemental (Small)', 'Giant centipede*', 'Giant frog*', 'Giant spider*',
    'Goblin dog*', 'Horse*', 'Hyena*', 'Lemure (devil) [evil, lawful]', 'Octopus*', 'Squid*', 'Wolf*',
  ],
  [
    'Ant, giant (soldier)*', 'Ape*', 'Aurochs (herd animal)*', 'Boar*', 'Cheetah*', 'Constrictor snake*',
    'Crocodile*', 'Dire bat*', 'Dretch (demon) [chaotic, evil]', 'Electric eel*',
    'Lantern archon [good, lawful]', 'Leopard (cat)*', 'Monitor lizard*', 'Shark*', 'Wolverine*',
  ],
  [
    'Ant, giant (drone)*', 'Bison (herd animal)*', 'Deinonychus (dinosaur)*', 'Dire ape*', 'Dire boar*',
    'Dire wolf*', 'Elemental (Medium)', 'Giant scorpion*', 'Giant wasp*', 'Grizzly bear*',
    'Hell hound [evil, lawful]', 'Hound archon [good, lawful]', 'Lion*', 'Mephit (any)',
    'Pteranodon (dinosaur)*', 'Rhinoceros*',
  ],
  [
    'Ankylosaurus (dinosaur)*', 'Babau (demon) [chaotic, evil]', 'Bearded devil [evil, lawful]',
    'Bralani azata [chaotic, good]', 'Dire lion*', 'Elemental (Large)', 'Giant moray eel*',
    'Kyton [evil, lawful]', 'Orca (dolphin)*', 'Salamander [evil]', 'Woolly rhinoceros*', 'Xill [evil]',
  ],
  [
    'Dire bear*', 'Dire tiger*', 'Elasmosaurus (dinosaur)*', 'Elemental (Huge)', 'Elephant*',
    'Erinyes (devil) [evil, lawful]', 'Giant octopus*', 'Invisible stalker',
    'Lillend azata [chaotic, good]', 'Shadow demon [chaotic, evil]', 'Succubus (demon) [chaotic, evil]',
    'Triceratops (dinosaur)*',
  ],
  [
    'Bebilith [chaotic, evil]', 'Bone devil [evil, lawful]', 'Brachiosaurus (dinosaur)*',
    'Dire crocodile*', 'Dire shark*', 'Elemental (greater)', 'Giant squid*', 'Mastodon (elephant)*',
    'Roc*', 'Tyrannosaurus (dinosaur)*', 'Vrock (demon) [chaotic, evil]',
  ],
  [
    'Barbed devil [evil, lawful]', 'Elemental (elder)', 'Hezrou (demon) [chaotic, evil]',
  ],
  [
    'Astral deva (angel) [good]', 'Ghaele azata [chaotic, good]', 'Glabrezu (demon) [chaotic, evil]',
    'Ice devil [evil, lawful]', 'Nalfeshnee (demon) [chaotic, evil]', 'Trumpet archon [good, lawful]',
  ],
];

const parse = (entry: string): SummonedCreature => {
  const [, name, star, subtypes] = /^(.*?)(\*)?(?: \[(.*)\])?$/.exec(entry)!;
  return {
    name,
    ...(star ? { yours: true as const } : {}),
    ...(subtypes ? { alignments: subtypes.split(', ') as AlignmentDescriptor[] } : {}),
  };
};
const LISTS = MONSTERS.map((names) => names.map(parse));

/** "One creature from the 5th-level list, 1d3 creatures of the same kind from the 4th-level list, or
 *  1d4+1 creatures of the same kind from a lower-level list." */
const monsters = (level: number): SummonGroup[] =>
  LISTS.slice(0, level).map((creatures, i) => ({
    level: i + 1,
    count: i + 1 === level ? '1' : i + 2 === level ? '1d3' : '1d4+1',
    creatures,
  })).reverse();

/** Spells that take the alignment of the creature they bring. Those with no list call any creature
 *  the caster names or their deity sends. */
export const SPELL_SUMMONS: Record<string, SummonGroup[]> = {
  ...Object.fromEntries(['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix'].map((n, i) => [`summon-monster-${n}`, monsters(i + 1)])),
  'lesser-planar-ally': [], 'planar-ally': [], 'greater-planar-ally': [],
  'lesser-planar-binding': [], 'planar-binding': [], 'greater-planar-binding': [],
  gate: [],
};

/** Spells whose every creature has the caster's alignment, "regardless of their usual alignment", so
 *  that the spell has it too. All of nature's ally, and the monster lists that are animals alone. */
export const CASTERS_ALIGNMENT = new Set([
  'summon-monster-i', 'summon-minor-monster',
  'summon-natures-ally-i', 'summon-natures-ally-ii', 'summon-natures-ally-iii', 'summon-natures-ally-iv',
  'summon-natures-ally-v', 'summon-natures-ally-vi', 'summon-natures-ally-vii', 'summon-natures-ally-viii',
  'summon-natures-ally-ix',
]);
