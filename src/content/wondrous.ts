// Worn magic items — the "big six" ability boosters plus the standard defensive trio, which is what
// nearly every character above low level actually buys. Slots, costs and bonus types verified
// against d20pfsrd's individual item pages.
//
// Item families are generated from a single definition per family rather than hand-listing every
// tier, so a family's cost curve and bonus type can only be wrong in one place.

import type { Ability, Effect } from '../engine/types';
import { SKILLS } from './skills';

/** Body slots that matter for worn items. One item per slot, except rings (two). `slotless` is for
 *  items that take up no body slot at all, so any number of them work alongside everything else. */
export type BodySlot =
  | 'head' | 'headband' | 'eyes' | 'neck' | 'shoulders' | 'chest' | 'body'
  | 'belt' | 'wrists' | 'hands' | 'ring' | 'feet' | 'slotless';

export const BODY_SLOTS: BodySlot[] = [
  'head', 'headband', 'eyes', 'neck', 'shoulders', 'chest', 'body', 'belt', 'wrists', 'hands', 'ring', 'feet',
  'slotless',
];

/** How many items of a slot actually function at once. */
export const SLOT_CAPACITY: Record<BodySlot, number> = {
  head: 1, headband: 1, eyes: 1, neck: 1, shoulders: 1, chest: 1, body: 1,
  belt: 1, wrists: 1, hands: 1, ring: 2, feet: 1, slotless: Infinity,
};

export interface WondrousItemDef {
  id: string;
  name: string;
  slot: BodySlot;
  cost: number;
  /** The item's bonus value, for display ("+2"). 0 for items with no numeric bonus. */
  bonus: number;
  /** True for members of a +N family priced on the bonus² curve; false for flat-priced items. */
  tiered: boolean;
  desc: string;
  effects: Effect[];
  /** A power the wearer calls on at the table rather than wears all day. Using it is play state,
   *  never a build decision, so nothing here reaches the sheet until the play mat starts it. */
  activation?: WornPowerDef;
}

export type WornPowerDef =
  /** Lends the weapon it holds an enhancement bonus; the bigger the bonus, the shorter it lasts. */
  | { kind: 'weapon'; perDay: number; weaponEnhancement: { bonus: number; rounds: number }[] }
  /** Acts as a spell on the wearer, at the item's caster level. `uses` lasts `rounds` each time;
   *  `rounds` is a daily allowance of rounds, switched on and off as the wearer likes. */
  | {
      kind: 'spell'; spellId: string; casterLevel: number; perDay: number;
      /** What it costs to switch on. A command word is a standard action. */
      action: 'free' | 'standard';
      duration: { unit: 'uses'; rounds: number } | { unit: 'rounds' };
      /** For a spell cast on a weapon: the ids of the weapons the item can hold. */
      holds?: readonly string[];
    }
  /** Prepares again a spell that was prepared and cast today, of one of these spell levels. With
   *  more than one use a day, each use has to be on a different level. */
  | { kind: 'recall'; perDay: number; levels: readonly number[] };

/** "Any knife, dagger, sword, or similar weapon up to and including a greatsword." A two-bladed
 *  sword is left out: neither end of it goes in a scabbard. */
export const SCABBARD_BLADES = [
  'dagger', 'kukri', 'short-sword', 'longsword', 'scimitar', 'rapier', 'bastard-sword', 'falchion',
  'elven-curve-blade', 'greatsword',
] as const;

const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

/** Ability-boosting items: enhancement bonus, +2/+4/+6, priced bonus² × 1,000. */
function abilityItems(idBase: string, name: string, slot: BodySlot, ability: Ability, abilityName: string): WondrousItemDef[] {
  return [2, 4, 6].map((b) => ({
    id: `${idBase}-${b}`,
    name: `${name} +${b}`,
    slot,
    cost: b * b * 1_000,
    bonus: b,
    tiered: true,
    desc: `+${b} enhancement bonus to ${abilityName}.`,
    effects: [{ target: `ability:${ability}`, type: 'enhancement' as const, value: b, note: `${name} +${b}` }],
  }));
}

/** One item boosting several abilities, +2/+4/+6: two of the physical or mental three (belt of
 *  physical might, headband of mental prowess, bonus² × 2,500) or all three (belt of physical
 *  perfection, headband of mental superiority, bonus² × 4,000). For the pairs, "these bonuses are
 *  chosen when the belt is created and cannot be changed", so each pair is its own item, told apart
 *  by `short`, rather than a choice made at the table. */
function multiAbilityItems(
  idBase: string, name: string, slot: BodySlot, per: number,
  abilities: Ability[], long: string, short?: string,
): WondrousItemDef[] {
  return [2, 4, 6].map((b) => {
    const full = `${name} +${b}${short ? ` (${short})` : ''}`;
    return {
      id: `${idBase}-${b}`,
      name: full,
      slot,
      cost: b * b * per,
      bonus: b,
      tiered: true,
      desc: `+${b} enhancement bonus to ${long}.${abilities.includes('int') ? ' The skill ranks it grants, as a headband of vast intelligence, are not added to the sheet.' : ''}`,
      effects: abilities.map((ability) => ({
        target: `ability:${ability}`, type: 'enhancement' as const, value: b, note: full,
      })),
    };
  });
}

/** A +1..+5 family priced bonus² × `per`. */
function tieredItems(
  idBase: string, name: string, slot: BodySlot, per: number,
  effectFor: (b: number) => Effect, descFor: (b: number) => string,
): WondrousItemDef[] {
  return [1, 2, 3, 4, 5].map((b) => ({
    id: `${idBase}-${b}`,
    name: `${name} +${b}`,
    slot,
    cost: b * b * per,
    bonus: b,
    tiered: true,
    desc: descFor(b),
    effects: [effectFor(b)],
  }));
}

/** A single-price item granting a competence bonus to one or more skills. */
function skillItem(
  id: string, name: string, slot: BodySlot, cost: number,
  bonuses: { skill: string; value: number }[], desc: string,
): WondrousItemDef {
  return {
    id, name, slot, cost, bonus: bonuses[0].value, tiered: false, desc,
    effects: bonuses.map((b) => ({
      target: `skill:${b.skill}`, type: 'competence' as const, value: b.value, note: name,
    })),
  };
}

/** Charisma-based skills, for the circlet of persuasion's "Charisma-based checks". */
const CHA_SKILLS = SKILLS.filter((s) => s.ability === 'cha').map((s) => s.id);

export const WONDROUS_ITEMS: WondrousItemDef[] = [
  // ---- Ability boosters (belt / headband), 4,000 / 16,000 / 36,000 ----
  ...abilityItems('belt-strength', 'Belt of giant strength', 'belt', 'str', 'Strength'),
  ...abilityItems('belt-dexterity', 'Belt of incredible dexterity', 'belt', 'dex', 'Dexterity'),
  ...abilityItems('belt-constitution', 'Belt of mighty constitution', 'belt', 'con', 'Constitution'),
  ...abilityItems('headband-intelligence', 'Headband of vast intelligence', 'headband', 'int', 'Intelligence'),
  ...abilityItems('headband-wisdom', 'Headband of inspired wisdom', 'headband', 'wis', 'Wisdom'),
  ...abilityItems('headband-charisma', 'Headband of alluring charisma', 'headband', 'cha', 'Charisma'),
  // ---- Two abilities at once, 10,000 / 40,000 / 90,000 ----
  // Priced bonus² × 2,500 rather than the single-ability 1,000: one slot doing two items' work.
  ...multiAbilityItems('belt-might-str-dex', 'Belt of physical might', 'belt', 2_500, ['str', 'dex'], 'Strength and Dexterity', 'Str & Dex'),
  ...multiAbilityItems('belt-might-str-con', 'Belt of physical might', 'belt', 2_500, ['str', 'con'], 'Strength and Constitution', 'Str & Con'),
  ...multiAbilityItems('belt-might-dex-con', 'Belt of physical might', 'belt', 2_500, ['dex', 'con'], 'Dexterity and Constitution', 'Dex & Con'),
  ...multiAbilityItems('headband-prowess-int-wis', 'Headband of mental prowess', 'headband', 2_500, ['int', 'wis'], 'Intelligence and Wisdom', 'Int & Wis'),
  ...multiAbilityItems('headband-prowess-int-cha', 'Headband of mental prowess', 'headband', 2_500, ['int', 'cha'], 'Intelligence and Charisma', 'Int & Cha'),
  ...multiAbilityItems('headband-prowess-wis-cha', 'Headband of mental prowess', 'headband', 2_500, ['wis', 'cha'], 'Wisdom and Charisma', 'Wis & Cha'),
  // ---- All three at once, 16,000 / 64,000 / 144,000 ----
  ...multiAbilityItems('belt-perfection', 'Belt of physical perfection', 'belt', 4_000, ['str', 'dex', 'con'], 'Strength, Dexterity and Constitution'),
  ...multiAbilityItems('headband-superiority', 'Headband of mental superiority', 'headband', 4_000, ['int', 'wis', 'cha'], 'Intelligence, Wisdom and Charisma'),
  // ---- Defensive trio ----
  ...tieredItems('cloak-resistance', 'Cloak of resistance', 'shoulders', 1_000,
    (b) => ({ target: 'save:all', type: 'resistance', value: b, note: `Cloak of resistance +${b}` }),
    (b) => `+${b} resistance bonus on all saving throws.`),
  ...tieredItems('ring-protection', 'Ring of protection', 'ring', 2_000,
    (b) => ({ target: 'ac', type: 'deflection', value: b, note: `Ring of protection +${b}` }),
    (b) => `+${b} deflection bonus to AC.`),
  ...tieredItems('amulet-natural-armor', 'Amulet of natural armor', 'neck', 2_000,
    (b) => ({ target: 'ac', type: 'natural-armor', value: b, note: `Amulet of natural armor +${b}` }),
    (b) => `+${b} enhancement bonus to natural armor.`),
  // ---- Wrists: bracers of armor, +1..+8, bonus² × 1,000 ----
  // The armor bonus is the same type worn armor grants, so the engine's same-type rule already
  // stops these stacking with a suit of armor — the higher of the two simply wins.
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((b) => ({
    id: `bracers-armor-${b}`,
    name: `Bracers of armor +${b}`,
    slot: 'wrists' as BodySlot,
    cost: b * b * 1_000,
    bonus: b,
    tiered: true,
    desc: `+${b} armor bonus to AC. Does not stack with worn armor; the higher bonus applies.`,
    effects: [{ target: 'ac', type: 'armor' as const, value: b, note: `Bracers of armor +${b}` }],
  })),
  // ---- Skill items (single price, competence bonuses) ----
  skillItem('boots-elvenkind', 'Boots of elvenkind', 'feet', 2_500,
    [{ skill: 'acrobatics', value: 5 }], '+5 competence bonus on Acrobatics checks.'),
  skillItem('cloak-elvenkind', 'Cloak of elvenkind', 'shoulders', 2_500,
    [{ skill: 'stealth', value: 5 }], '+5 competence bonus on Stealth checks (hood drawn up).'),
  skillItem('eyes-of-the-eagle', 'Eyes of the eagle', 'eyes', 2_500,
    [{ skill: 'perception', value: 5 }], '+5 competence bonus on Perception checks.'),
  skillItem('gloves-swimming-climbing', 'Gloves of swimming and climbing', 'hands', 6_250,
    [{ skill: 'swim', value: 5 }, { skill: 'climb', value: 5 }],
    '+5 competence bonus on Swim and Climb checks.'),
  skillItem('vest-of-escape', 'Vest of escape', 'chest', 5_200,
    [{ skill: 'escape-artist', value: 6 }, { skill: 'disable-device', value: 4 }],
    '+6 competence bonus on Escape Artist and +4 on Disable Device checks.'),
  skillItem('circlet-of-persuasion', 'Circlet of persuasion', 'head', 4_500,
    CHA_SKILLS.map((skill) => ({ skill, value: 3 })),
    '+3 competence bonus on Charisma-based checks.'),
  // ---- Boots of striding and springing: speed is a total, the Acrobatics bonus is not ----
  // The +5 Acrobatics applies only to jumping, so it is carried as a condition and shown as an
  // annotation rather than folded into the Acrobatics total.
  {
    id: 'boots-striding-springing',
    name: 'Boots of striding and springing',
    slot: 'feet',
    cost: 5_500,
    bonus: 10,
    tiered: false,
    desc: '+10 ft. enhancement bonus to base land speed, and +5 competence on Acrobatics checks made to jump.',
    effects: [
      { target: 'speed', type: 'enhancement', value: 10, note: 'Boots of striding and springing' },
      { target: 'skill:acrobatics', type: 'competence', value: 5, note: 'Boots of striding and springing', condition: 'to jump' },
    ],
  },
  // ---- Luckstone: "saving throws, ability checks, and skill checks" ----
  // Initiative is on the list because "an initiative check is a Dexterity check". The other ability
  // checks (breaking down a door) have no number on the sheet.
  {
    id: 'stone-of-good-luck',
    name: 'Stone of good luck (luckstone)',
    slot: 'slotless',
    cost: 20_000,
    bonus: 1,
    tiered: false,
    desc: '+1 luck bonus on saving throws, skill checks and ability checks, initiative included.',
    effects: ['save:all', 'skill:all', 'init'].map((target) => (
      { target, type: 'luck' as const, value: 1, note: 'Luckstone' })),
  },
  // ---- Items whose effect the engine does not model as a number; carried for the description
  // and the gold they cost, with no bonus claimed anywhere. ----
  {
    id: 'goggles-of-night',
    name: 'Goggles of night',
    slot: 'eyes',
    cost: 12_000,
    bonus: 0,
    tiered: false,
    desc: 'Grants the wearer 60-foot darkvision.',
    effects: [],
  },
  // ---- Items with a power used at the table ----
  // None of these is a standing effect: the play mat's use button starts it, and it reaches the
  // sheet only while it runs.
  {
    id: 'boots-of-speed',
    name: 'Boots of speed',
    slot: 'feet',
    cost: 12_000,
    bonus: 0,
    tiered: false,
    desc: 'Free action: act as though hasted for up to 10 rounds per day; the rounds need not be consecutive.',
    effects: [],
    activation: { kind: 'spell', spellId: 'haste', casterLevel: 10, action: 'free', perDay: 10, duration: { unit: 'rounds' } },
  },
  {
    id: 'bracers-falcons-aim',
    name: 'Bracers of falcon’s aim',
    slot: 'wrists',
    cost: 4_000,
    bonus: 0,
    tiered: false,
    desc: 'Once per day on command, aspect of the falcon for 1 minute: +1 competence bonus on ranged attacks, +3 on Perception checks, and your bows and crossbows threaten on 19–20 for ×3. They must have been worn for 24 hours first.',
    effects: [],
    activation: { kind: 'spell', spellId: 'aspect-of-the-falcon', casterLevel: 3, action: 'standard', perDay: 1, duration: { unit: 'uses', rounds: 10 } },
  },
  {
    id: 'scabbard-of-vigor',
    name: 'Scabbard of vigor',
    slot: 'slotless',
    cost: 1_800,
    bonus: 0,
    tiered: false,
    desc: 'Once per day, as part of drawing the weapon it holds: that weapon gains an enhancement bonus on attack and damage rolls, your choice of +4 for 1 round, +3 for 3 rounds, +2 for 5 rounds or +1 for 10 rounds. Does not stack with the weapon’s own enhancement bonus; the higher applies.',
    effects: [],
    activation: {
      kind: 'weapon',
      perDay: 1,
      weaponEnhancement: [
        { bonus: 4, rounds: 1 }, { bonus: 3, rounds: 3 }, { bonus: 2, rounds: 5 }, { bonus: 1, rounds: 10 },
      ],
    },
  },
  {
    id: 'scabbard-of-keen-edges',
    name: 'Scabbard of keen edges',
    slot: 'slotless',
    cost: 16_000,
    bonus: 0,
    tiered: false,
    desc: 'Three times per day on command, casts keen edge on the knife, dagger or sword in it, up to the size of a greatsword: the blade’s threat range is doubled for 50 minutes. Does not stack with keen or Improved Critical.',
    effects: [],
    // Caster level 5th, and keen edge lasts 10 minutes a level.
    activation: {
      kind: 'spell', spellId: 'keen-edge', casterLevel: 5, action: 'standard', perDay: 3,
      duration: { unit: 'uses', rounds: 500 }, holds: SCABBARD_BLADES,
    },
  },
  // ---- Pearls of power, spell level² × 1,000 ----
  ...ORDINAL.map((nth, i): WondrousItemDef => ({
    id: `pearl-of-power-${i + 1}`,
    name: `Pearl of power (${nth})`,
    slot: 'slotless',
    cost: (i + 1) ** 2 * 1_000,
    bonus: 0,
    tiered: false,
    desc: `Once per day on command, recall one ${nth}-level spell you prepared and cast that day: it is prepared again, as if it had not been cast.`,
    effects: [],
    activation: { kind: 'recall', perDay: 1, levels: [i + 1] },
  })),
  {
    id: 'pearl-of-power-two-spells',
    name: 'Pearl of power (two spells)',
    slot: 'slotless',
    cost: 70_000,
    bonus: 0,
    tiered: false,
    desc: 'Twice per day on command, recall one spell of 6th level or lower that you prepared and cast that day, a different spell level each time: it is prepared again, as if it had not been cast.',
    effects: [],
    activation: { kind: 'recall', perDay: 2, levels: [1, 2, 3, 4, 5, 6] },
  },
];

export const wondrousItemById = new Map(WONDROUS_ITEMS.map((i) => [i.id, i]));
