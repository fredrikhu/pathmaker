import type { Effect, EnergyType } from '../engine/types';
import type { SpellAttackerDef, SpellBuffDef, SpellDamageDef } from './model';

// Resist energy's cast-time choice, offered by the play sheet and read back by its resolver.
const ENERGY_CHOICES: { id: EnergyType; name: string }[] = [
  { id: 'acid', name: 'Acid' }, { id: 'cold', name: 'Cold' }, { id: 'electricity', name: 'Electricity' },
  { id: 'fire', name: 'Fire' }, { id: 'sonic', name: 'Sonic' },
];

// Structured, engine-computed spell effects. Every number here is verified against that spell's
// own d20pfsrd page — the scaling clauses ("+1 per three levels, maximum +3") are exactly the kind
// of thing a summary gets subtly wrong, so they are read from the spell text and encoded literally.
//
// Only spells whose effect is an unconditional, typed bonus on the *caster's own* sheet get a buff.
// Miss chances (blur, displacement), area control (web, grease), target-dependent bonuses and
// anything that reshapes a roll stay prose: the engine cannot total them honestly.

// Durations are stored in combat rounds, the single unit the clock works in.
const MINUTE = 10;
const HOUR = 600;

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** The same bonus on both attack stats — nearly every attack buff hits melee and ranged alike. */
const attack = (value: number, type: Effect['type'], note: string): Effect[] => [
  { target: 'attack:melee', type, value, note },
  { target: 'attack:ranged', type, value, note },
];

/** A +4 enhancement to one ability for 1 minute per caster level — the shape shared by Bull's
 *  Strength and its five siblings (Cat's Grace, Bear's Endurance, Eagle's Splendor, Fox's Cunning,
 *  Owl's Wisdom). The score change flows out through the mod to everything derived from it. */
const abilityBuff = (ability: 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha', note: string): SpellBuffDef => ({
  scaling: '+4 enhancement to the ability, for 1 minute per caster level',
  at: (cl) => ({
    rounds: cl * MINUTE,
    effects: [{ target: `ability:${ability}`, type: 'enhancement', value: 4, note }],
  }),
});

export const SPELL_BUFFS: Record<string, SpellBuffDef> = {
  // The bonus belongs to one weapon and does not stack with its own enhancement or masterwork
  // bonus, so it is not an entry in `effects`; the attack lines settle which one applies.
  'magic-weapon': {
    scaling: '+1 enhancement on one weapon, for 1 minute per caster level',
    at: (cl) => ({ rounds: cl * MINUTE, effects: [], weaponEnhancement: 1 }),
  },
  // No minimum in the text, so below caster level 4 there is no bonus at all.
  'greater-magic-weapon': {
    scaling: '+1 enhancement per four caster levels (max +5) on one weapon, for 1 hour per caster level',
    caveat: 'Bypasses damage reduction as a magic weapon only, whatever the bonus. If it was cast on up to 50 arrows, bolts or bullets instead, pick the weapon that fires them; each loses the bonus once used.',
    at: (cl) => ({ rounds: cl * HOUR, effects: [], weaponEnhancement: clamp(Math.floor(cl / 4), 0, 5) }),
  },
  // Which weapons: "only on piercing or slashing weapons", and never a natural one. `castChoice`
  // offers those, and the attack line widens the range once however many effects would do it.
  'keen-edge': {
    scaling: 'doubles the threat range of one slashing or piercing weapon, for 10 minutes per caster level',
    caveat: 'Does not stack with keen or Improved Critical. For a weapon that shoots, and for shuriken, it is on up to 50 pieces of ammunition, and each loses it once used.',
    at: (cl) => ({ rounds: cl * 10 * MINUTE, effects: [], keenWeapon: true }),
  },
  // The bonus only matters against three kinds of effect, so it is an annotation on the saves.
  'remove-sickness': {
    scaling: '+4 morale on saves against disease, nausea and sickened effects, for 10 minutes per caster level',
    caveat: 'It also suppresses one you already had. If you are marked sickened or nauseated, switch that condition off while this runs, and back on if it outlasts the spell.',
    at: (cl) => ({
      rounds: cl * 10 * MINUTE,
      effects: [{ target: 'save:all', type: 'morale', value: 4, note: 'Remove Sickness', condition: 'against disease, nausea and sickened effects' }],
    }),
  },
  'divine-favor': {
    scaling: '+1 luck per three caster levels (min +1, max +3), for 1 minute',
    caveat: 'The luck bonus does not apply to spell damage.',
    at: (cl) => {
      const bonus = clamp(Math.floor(cl / 3), 1, 3);
      const note = `Divine Favor +${bonus}`;
      return {
        rounds: MINUTE, // a flat 1 minute — this spell does not scale its duration
        effects: [
          ...attack(bonus, 'luck', note),
          { target: 'damage:weapon', type: 'luck', value: bonus, note },
        ],
      };
    },
  },

  'mage-armor': {
    scaling: '+4 armor bonus, for 1 hour per caster level',
    at: (cl) => ({
      rounds: cl * HOUR,
      effects: [{ target: 'ac', type: 'armor', value: 4, note: 'Mage Armor' }],
    }),
  },

  shield: {
    scaling: '+4 shield bonus, for 1 minute per caster level',
    caveat: 'Also negates magic missile against you.',
    at: (cl) => ({
      rounds: cl * MINUTE,
      effects: [{ target: 'ac', type: 'shield', value: 4, note: 'Shield' }],
    }),
  },

  'shield-of-faith': {
    scaling: '+2 deflection, +1 more per six caster levels (max +5), for 1 minute per caster level',
    at: (cl) => {
      const bonus = clamp(2 + Math.floor(cl / 6), 2, 5);
      return {
        rounds: cl * MINUTE,
        effects: [{ target: 'ac', type: 'deflection', value: bonus, note: `Shield of Faith +${bonus}` }],
      };
    },
  },

  bless: {
    scaling: '+1 morale on attacks, for 1 minute per caster level',
    at: (cl) => ({
      rounds: cl * MINUTE,
      effects: [
        ...attack(1, 'morale', 'Bless'),
        // The save half is fear-specific, so it annotates the saves rather than inflating them.
        { target: 'save:all', type: 'morale', value: 1, note: 'Bless', condition: 'against fear effects' },
      ],
    }),
  },

  prayer: {
    scaling: '+1 luck on attacks, weapon damage, saves and skills, for 1 round per caster level',
    caveat: 'Foes in the area take −1 on the same rolls — track that on their side.',
    at: (cl) => ({
      rounds: cl,
      effects: [
        ...attack(1, 'luck', 'Prayer'),
        { target: 'damage:weapon', type: 'luck', value: 1, note: 'Prayer' },
        { target: 'save:all', type: 'luck', value: 1, note: 'Prayer' },
        { target: 'skill:all', type: 'luck', value: 1, note: 'Prayer' },
      ],
    }),
  },

  'expeditious-retreat': {
    scaling: '+30 ft base land speed, for 1 minute per caster level',
    at: (cl) => ({
      rounds: cl * MINUTE,
      effects: [{ target: 'speed', type: 'enhancement', value: 30, note: 'Expeditious Retreat' }],
    }),
  },

  barkskin: {
    scaling: '+2 natural armor, +1 more per three caster levels above 3rd (max +5), for 10 minutes per caster level',
    at: (cl) => {
      const bonus = clamp(2 + Math.floor(Math.max(0, cl - 3) / 3), 2, 5);
      return {
        rounds: cl * 10 * MINUTE,
        effects: [{ target: 'ac', type: 'natural-armor', value: bonus, note: `Barkskin +${bonus}` }],
      };
    },
  },

  haste: {
    scaling: '+1 attack, +1 dodge AC and Reflex, +30 ft speed, for 1 round per caster level',
    caveat: 'Also grants one extra attack at full BAB on a full attack. The speed increase caps at twice your normal speed, which the sheet does not enforce.',
    at: (cl) => ({
      rounds: cl,
      effects: [
        // The spell calls this simply "a +1 bonus on attack rolls" — untyped, unlike the dodge half.
        ...attack(1, 'untyped', 'Haste'),
        { target: 'ac', type: 'dodge', value: 1, note: 'Haste' },
        { target: 'save:ref', type: 'dodge', value: 1, note: 'Haste' },
        // "This increase counts as an enhancement bonus", so it does not add to longstrider's.
        { target: 'speed', type: 'enhancement', value: 30, note: 'Haste' },
      ],
    }),
  },

  // An ability buff rather than a flat bonus: raising Strength flows out to melee attack, damage,
  // CMB, Climb and everything else derived from it, exactly as a belt of giant strength does.
  'bulls-strength': {
    scaling: '+4 enhancement to Strength, for 1 minute per caster level',
    at: (cl) => ({
      rounds: cl * MINUTE,
      effects: [{ target: 'ability:str', type: 'enhancement', value: 4, note: "Bull's Strength" }],
    }),
  },

  // Both bonuses are evil-specific, so both are annotations. The save panel offers them as a
  // switch at the moment you roll, which is when you know what you are saving against.
  'protection-from-evil': {
    scaling: '+2 deflection AC and +2 on saves, against evil creatures, for 1 minute per caster level',
    caveat: 'Also grants a second save against ongoing mental control, and blocks bodily contact by summoned creatures.',
    at: (cl) => ({
      rounds: cl * MINUTE,
      effects: [
        { target: 'ac', type: 'deflection', value: 2, note: 'Protection from Evil', condition: 'against evil creatures' },
        { target: 'save:all', type: 'resistance', value: 2, note: 'Protection from Evil', condition: 'against evil creatures' },
      ],
    }),
  },

  // A resistance, not a stat bonus, and its energy type is chosen when you cast — the first buff
  // to take a cast-time parameter. Resist 10, rising to 20 at CL 7 and 30 at CL 11.
  'resist-energy': {
    scaling: 'resist 10 against a chosen energy type (20 at CL 7, 30 at CL 11), for 10 minutes per caster level',
    param: { label: 'Energy type', options: ENERGY_CHOICES },
    at: (cl, param) => {
      const amount = cl >= 11 ? 30 : cl >= 7 ? 20 : 10;
      // Default to the first option so a route that cannot prompt still produces a valid resistance;
      // the timer label names the type, so a wrong default is visible and correctable.
      const type = (ENERGY_CHOICES.some((c) => c.id === param) ? param : ENERGY_CHOICES[0].id) as EnergyType;
      return { effects: [], rounds: cl * 10 * MINUTE, resistances: [{ type, amount, note: 'Resist Energy' }] };
    },
  },

  // A depleting pool, not a flat reduction: protection from energy soaks the whole chosen type
  // until 12 points per caster level (max 120) are spent, then discharges. Same cast-time type
  // choice as resist energy; the pool lives on the timer and shrinks as damage is applied.
  'protection-from-energy': {
    scaling: 'absorbs 12 points per caster level of a chosen energy type (max 120), for 10 minutes per level or until spent',
    param: { label: 'Energy type', options: ENERGY_CHOICES },
    caveat: 'Absorbs the whole type until its pool is exhausted, then ends. Overlaps resist energy rather than stacking.',
    at: (cl, param) => {
      const type = (ENERGY_CHOICES.some((c) => c.id === param) ? param : ENERGY_CHOICES[0].id) as EnergyType;
      return { effects: [], rounds: cl * 10 * MINUTE, absorb: { type, amount: Math.min(cl * 12, 120) } };
    },
  },

  // Not a stat bonus at all: stoneskin reduces incoming damage, so it rides `dr` rather than
  // `effects`. Its discharge (10 points prevented per caster level) is not tracked — see caveat.
  stoneskin: {
    scaling: 'DR 10/adamantine, for 10 minutes per caster level',
    caveat: 'Discharges once it has prevented 10 points of damage per caster level (max 150) — the sheet does not count that down for you.',
    at: (cl) => ({
      rounds: cl * 10 * MINUTE,
      effects: [],
      dr: [{ amount: 10, bypass: 'adamantine', note: 'Stoneskin' }],
    }),
  },

  aid: {
    scaling: '+1 morale on attacks, plus 1d8 + caster level temporary HP, for 1 minute per caster level',
    caveat: 'Roll the temporary hit points and enter them in the HP tracker.',
    at: (cl) => ({
      rounds: cl * MINUTE,
      effects: [
        ...attack(1, 'morale', 'Aid'),
        { target: 'save:all', type: 'morale', value: 1, note: 'Aid', condition: 'against fear effects' },
      ],
    }),
  },

  // The five siblings of Bull's Strength — each a +4 enhancement to one ability for 1 minute per
  // caster level. Like the belts and headbands, raising the score flows out to everything derived
  // from it (a Con buff raises HP across every level, Dex reaches AC/Reflex/ranged, and so on).
  'cats-grace': abilityBuff('dex', "Cat's Grace"),
  'bears-endurance': abilityBuff('con', "Bear's Endurance"),
  'eagles-splendor': abilityBuff('cha', "Eagle's Splendor"),
  'foxs-cunning': abilityBuff('int', "Fox's Cunning"),
  'owls-wisdom': abilityBuff('wis', "Owl's Wisdom"),

  // A +10 ft enhancement to speed for 1 hour per level. Same type as expeditious retreat, so the
  // engine's stacking rule already keeps the larger of the two rather than adding them.
  longstrider: {
    scaling: '+10 ft base land speed, for 1 hour per caster level',
    at: (cl) => ({
      rounds: cl * HOUR,
      effects: [{ target: 'speed', type: 'enhancement', value: 10, note: 'Longstrider' }],
    }),
  },

  // Morale bonuses on the rolls the spell names — no weapon damage, unlike Prayer/Good Hope.
  heroism: {
    scaling: '+2 morale on attacks, saves, and skill checks, for 10 minutes per caster level',
    at: (cl) => ({
      rounds: cl * 10 * MINUTE,
      effects: [
        ...attack(2, 'morale', 'Heroism'),
        { target: 'save:all', type: 'morale', value: 2, note: 'Heroism' },
        { target: 'skill:all', type: 'morale', value: 2, note: 'Heroism' },
      ],
    }),
  },
  'greater-heroism': {
    scaling: '+4 morale on attacks, saves, and skill checks, for 1 minute per caster level',
    caveat: 'Also grants immunity to fear and 8 temporary hit points — enter those in the HP tracker.',
    at: (cl) => ({
      rounds: cl * MINUTE,
      effects: [
        ...attack(4, 'morale', 'Greater Heroism'),
        { target: 'save:all', type: 'morale', value: 4, note: 'Greater Heroism' },
        { target: 'skill:all', type: 'morale', value: 4, note: 'Greater Heroism' },
      ],
    }),
  },
  // Good Hope's morale bonus reaches weapon damage as well, which Heroism's does not.
  'good-hope': {
    scaling: '+2 morale on attacks, weapon damage, saves, ability checks, and skill checks, for 1 minute per caster level',
    at: (cl) => ({
      rounds: cl * MINUTE,
      effects: [
        ...attack(2, 'morale', 'Good Hope'),
        { target: 'damage:weapon', type: 'morale', value: 2, note: 'Good Hope' },
        { target: 'save:all', type: 'morale', value: 2, note: 'Good Hope' },
        { target: 'skill:all', type: 'morale', value: 2, note: 'Good Hope' },
      ],
    }),
  },

  // ---- Advanced Player's Guide ----
  // Three of the batch's nineteen spells reduce to an unconditional typed bonus. The rest do not,
  // and are deliberately left as prose: Gravity Bow, Lead Blades and Strong Jaw change a damage
  // *die* rather than adding to a roll; Bristle is a per-round trade the player makes; Blessing of
  // Fervor is a menu chosen fresh each round; Ill Omen and Timely Inspiration reshape a d20 rather
  // than modify it. The engine cannot total any of those honestly.
  'weapon-of-awe': {
    scaling: '+2 sacred bonus on damage rolls, for 1 minute per caster level',
    caveat: 'The bonus rides the one weapon touched, not every attack you make; a critical hit from it leaves the target shaken for 1 round with no save.',
    at: (cl) => ({
      rounds: cl * MINUTE,
      effects: [{ target: 'damage:weapon', type: 'sacred', value: 2, note: 'Weapon of Awe' }],
    }),
  },

  'aspect-of-the-falcon': {
    scaling: '+1 competence on ranged attacks and +3 competence on Perception, for 1 minute per caster level',
    caveat: 'Your bows and crossbows also threaten on 19–20 for ×3, which does not stack with Improved Critical or a keen weapon.',
    at: (cl) => ({
      rounds: cl * MINUTE,
      effects: [
        { target: 'attack:ranged', type: 'competence', value: 1, note: 'Aspect of the Falcon' },
        { target: 'skill:perception', type: 'competence', value: 3, note: 'Aspect of the Falcon' },
      ],
    }),
  },

  'cloak-of-winds': {
    scaling: '−4 on ranged attacks against you, for 1 minute per caster level',
    caveat: 'Windstorm-strength winds also cannot check or blow you away, and a Tiny or smaller creature attacking you in melee must save or be knocked prone and hurled back.',
    at: (cl) => ({
      rounds: cl * MINUTE,
      // Recorded against AC, where the roll it spoils is resolved, and left conditional so it is
      // annotated rather than folded into a single AC number that would be wrong in melee.
      effects: [{ target: 'ac', type: 'untyped', value: 4, note: 'Cloak of Winds', condition: 'against ranged attacks' }],
    }),
  },

  // ---- Ultimate Magic ----
  // Remove sickness, above, is the book's other one. Not here because the numbers fall on someone
  // else: archon's aura, aura of doom, vision of hell, the symbols. Badger's ferocity is keen edge
  // for as long as you concentrate, which is not a length a timer can count down. Bestow grace of
  // the champion adds the target's own Charisma, which `at` is not told.
  'protective-penumbra': {
    scaling: '+2 on saves against hazards of bright light, for 10 minutes per caster level',
    caveat: 'You also ignore the penalties of light blindness and light sensitivity. If you are marked dazzled or blinded by light, switch that condition off while this runs.',
    at: (cl) => ({
      rounds: cl * 10 * MINUTE,
      effects: [{ target: 'save:all', type: 'untyped', value: 2, note: 'Protective Penumbra', condition: 'against nonmagical hazards of bright light' }],
    }),
  },
  'blessing-of-the-mole': {
    scaling: '+2 competence on Stealth, for 1 minute per caster level',
    caveat: 'You also have darkvision 30 ft.',
    at: (cl) => ({
      rounds: cl * MINUTE,
      effects: [{ target: 'skill:stealth', type: 'competence', value: 2, note: 'Blessing of the Mole' }],
    }),
  },
  // The page calls it "the standard +8 bonus", which is the racial one a swim speed always brings, so
  // it adds nothing for a creature that swims already.
  'ride-the-waves': {
    scaling: '+8 on Swim, from a swim speed of 30 ft, for 1 hour per caster level',
    caveat: 'You also breathe water, have a swim speed of 30 ft, and can take 10 on Swim checks even when distracted or endangered.',
    at: (cl) => ({
      rounds: cl * HOUR,
      effects: [{ target: 'skill:swim', type: 'racial', value: 8, note: 'Ride the Waves' }],
    }),
  },
  // Both bonuses are only for what is inside the area, so both are annotations.
  'circle-of-clarity': {
    scaling: '+4 on saves to see through figments and glamers, and half your caster level (max +10) on Perception, within 20 ft of its center, for 1 round per caster level',
    caveat: 'Concealment short of total is also negated in the area.',
    at: (cl) => ({
      rounds: cl,
      effects: [
        { target: 'save:will', type: 'untyped', value: 4, note: 'Circle of Clarity', condition: 'to recognize figments and glamers in the area' },
        { target: 'skill:perception', type: 'untyped', value: Math.min(Math.floor(cl / 2), 10), note: 'Circle of Clarity', condition: 'to notice creatures or objects in the area' },
      ],
    }),
  },

  // ---- Monster Codex ----
  ironskin: {
    scaling: '+4 natural armor, +1 more per four caster levels above 4th (max +7), for 1 minute per caster level',
    caveat: 'You may dismiss it — no action, but you must be conscious and aware — to turn a confirmed critical hit or sneak attack from a physical weapon into a normal hit.',
    // The printed text says "+1 for every 4 caster levels above 4th, to a maximum of +7 at 15th
    // level", which does not add up: that clause reaches +7 at 16th, and d20pfsrd flags the "15th"
    // as an error with no Paizo ruling since. The clause is encoded, not the cap level.
    at: (cl) => {
      const bonus = clamp(4 + Math.floor(Math.max(0, cl - 4) / 4), 4, 7);
      return {
        rounds: cl * MINUTE,
        // Typed like Barkskin: both are enhancement bonuses to natural armor, so neither stacks
        // with the other or with an amulet of natural armor.
        effects: [{ target: 'ac', type: 'natural-armor', value: bonus, note: `Ironskin +${bonus}` }],
      };
    },
  },
};

/** Per-caster-level dice, capped: "1d6 per level, maximum 10d6". */
const perLevel = (die: number, maxDice: number, label?: string): SpellDamageDef => ({
  ...(label ? { label } : {}),
  at: (cl) => `${clamp(cl, 1, maxDice)}d${die}`,
});

/** The four alignment bolts, one shape: 1d8 per two caster levels (max 5d8) to a creature of the
 *  opposed alignment, half that to one on neither side, and 1d6 per caster level (max 10d6) to an
 *  opposed outsider, with a rider that a Will save prevents along with half the damage. */
const alignmentBolt = (foe: string, rider: string): SpellDamageDef => ({
  at: (cl) => `${clamp(Math.floor(cl / 2), 1, 5)}d8`,
  note: (cl) => `to ${foe} creatures, half to neutral ones; ${foe} outsiders take ${clamp(cl, 1, 10)}d6 and are ${rider} for 1 round`,
});

/** The javelins of holy ice and unholy ice, rolled one at a time because each needs its own hit. The
 *  last point is only for what the water harms, so it is said rather than added. */
const iceJavelins = (water: string): SpellDamageDef => ({
  at: () => '1d6+1',
  note: (cl) => {
    const n = clamp(cl, 1, 15);
    return `per javelin, 1 of it cold, and 1 more to creatures ${water} water harms; ${n} javelin${n === 1 ? '' : 's'}, each an attack at your base attack bonus + Wis`;
  },
});

// Self-directed attackers. Both act once a round on your turn, so they belong on the mat as a
// running effect that prompts a roll, not as a bonus to your own numbers. Damage and scaling are
// read from each spell's own page; the attack bonus is filled in from the caster at cast time.
export const SPELL_ATTACKERS: Record<string, SpellAttackerDef> = {
  'spiritual-weapon': {
    scaling: '1d8 force + 1 per three caster levels (max +5), attacks with your BAB + Wis, for 1 round per caster level',
    attacks: true,
    attackAbility: 'wis',
    dmgType: 'force',
    // The weapon takes your deity's favored weapon's form and crit; ×2 is the common case and the
    // fallback, since the engine does not know the deity here.
    crit: '×2',
    caveat: "Takes your deity's favored weapon's threat range and multiplier — ×2 shown as the default. Uses your BAB from cast time, so later buffs to it do not carry.",
    at: (cl) => {
      const bonus = clamp(Math.floor(cl / 3), 0, 5);
      return { damage: bonus ? `1d8+${bonus}` : '1d8', rounds: cl };
    },
  },
  'flaming-sphere': {
    scaling: '3d6 fire, Reflex negates, for 1 round per caster level',
    attacks: false,
    dmgType: 'fire',
    save: 'Reflex negates',
    caveat: 'Directing it each round is a move action. Moving it into a creature deals the damage; the target rolls the save.',
    at: (cl) => ({ damage: '3d6', rounds: cl }),
  },
};

export const SPELL_DAMAGE: Record<string, SpellDamageDef> = {
  // --- Fixed ---
  'acid-splash': { at: () => '1d3' },
  'ray-of-frost': { at: () => '1d3' },
  'disrupt-undead': { at: () => '1d6' },
  'acid-arrow': {
    at: () => '2d4',
    note: (cl) => `and again each round for ${clamp(Math.floor(cl / 3), 0, 6)} more round(s)`,
  },
  'call-lightning': { at: () => '3d6', note: () => 'per bolt, one bolt per round' },
  'ice-storm': { at: () => '3d6 + 2d6', note: () => '3d6 bludgeoning + 2d6 cold' },

  // --- Scaling with caster level ---
  'burning-hands': perLevel(4, 5),
  fireball: perLevel(6, 10),
  'lightning-bolt': perLevel(6, 10),
  'flame-strike': perLevel(6, 15),
  'cone-of-cold': perLevel(6, 15),
  'chain-lightning': perLevel(6, 20),
  'horrid-wilting': perLevel(6, 20),
  'polar-ray': perLevel(6, 25),
  disintegrate: { at: (cl) => `${clamp(cl * 2, 2, 40)}d6` },
  'vampiric-touch': { at: (cl) => `${clamp(Math.floor(cl / 2), 1, 10)}d6`, note: () => 'you gain the damage dealt as temporary HP' },
  'searing-light': {
    at: (cl) => `${clamp(Math.floor(cl / 2), 1, 5)}d8`,
    note: () => 'vs undead 1d6/level (max 10d6); vs objects 1d6 per two levels',
  },
  'produce-flame': { at: (cl) => `1d6+${clamp(cl, 1, 5)}` },

  // Magic missile fires more missiles rather than bigger dice, so the whole volley is one roll
  // against a single target — split it if you aim at several.
  'magic-missile': {
    at: (cl) => {
      const missiles = clamp(1 + Math.floor((cl - 1) / 2), 1, 5);
      return `${missiles}d4+${missiles}`;
    },
    note: (cl) => {
      const missiles = clamp(1 + Math.floor((cl - 1) / 2), 1, 5);
      return `${missiles} missile${missiles === 1 ? '' : 's'} of 1d4+1 — split between targets if you like`;
    },
  },
  'scorching-ray': {
    at: () => '4d6',
    note: (cl) => {
      const rays = clamp(1 + Math.floor(Math.max(0, cl - 3) / 4), 1, 3);
      return `per ray, ${rays} ray${rays === 1 ? '' : 's'}, each a ranged touch attack`;
    },
  },

  'shocking-grasp': { at: (cl) => `${clamp(cl, 1, 5)}d6`, note: () => '+3 to hit against metal armour or a foe holding metal' },
  'sound-burst': { at: () => '1d8', note: () => 'sonic; a failed Fortitude save also stuns for 1 round' },
  shout: { at: () => '5d6', note: () => 'sonic cone; a failed Fortitude save also deafens for 2d6 rounds' },
  'flame-blade': { at: (cl) => `1d8+${clamp(Math.floor(cl / 2), 0, 10)}`, note: () => 'fire, on a melee touch attack with the blade' },
  'call-lightning-storm': { at: () => '3d10', note: () => 'per bolt, one bolt per round' },

  // --- Ultimate Magic ---
  'arrow-of-law': alignmentBolt('chaotic', 'dazed'),
  'dread-bolt': alignmentBolt('good', 'sickened'),
  'shard-of-chaos': alignmentBolt('lawful', 'slowed'),
  'spear-of-purity': alignmentBolt('evil', 'blinded'),
  'sands-of-time': { at: (cl) => `3d6+${clamp(cl, 1, 15)}`, note: () => 'to an object, construct or undead only' },
  'fleshworm-infestation': { at: () => '1d6', note: () => 'each round it fails its Fortitude save, with 2 points of Dexterity damage' },
  'terrible-remorse': { at: () => '1d8', note: () => 'plus the target’s own Strength modifier, each round it fails its Will save' },
  'holy-ice': iceJavelins('holy'),
  'unholy-ice': iceJavelins('unholy'),
  serenity: { at: () => '3d6', note: () => 'nonlethal, each round it tries to harm another creature' },
  'cold-ice-strike': perLevel(6, 15),
  'polar-midnight': { at: () => '5d6', note: () => 'cold, each round, with 1d6 points of Dexterity damage unless it makes its Fortitude save' },

  // Inflict wounds — the mirror of cure, dealing negative energy (and healing undead instead).
  'inflict-light-wounds': { at: (cl) => `1d8+${clamp(cl, 1, 5)}`, note: () => 'negative energy — heals undead instead' },
  'inflict-moderate-wounds': { at: (cl) => `2d8+${clamp(cl, 1, 10)}`, note: () => 'negative energy — heals undead instead' },
  'inflict-serious-wounds': { at: (cl) => `3d8+${clamp(cl, 1, 15)}`, note: () => 'negative energy — heals undead instead' },
  'inflict-critical-wounds': { at: (cl) => `4d8+${clamp(cl, 1, 20)}`, note: () => 'negative energy — heals undead instead' },

  // --- Healing (and the temporary hit points Aid / False Life grant) ---
  'cure-light-wounds': { label: 'healed', at: (cl) => `1d8+${clamp(cl, 1, 5)}` },
  'cure-moderate-wounds': { label: 'healed', at: (cl) => `2d8+${clamp(cl, 1, 10)}` },
  'cure-serious-wounds': { label: 'healed', at: (cl) => `3d8+${clamp(cl, 1, 15)}` },
  'cure-critical-wounds': { label: 'healed', at: (cl) => `4d8+${clamp(cl, 1, 20)}` },
  'symbol-of-healing': { label: 'healed', at: (cl) => `2d8+${clamp(cl, 1, 15)}`, note: () => 'to each creature within 60 ft, once in 24 hours; undead take it as damage, Will half' },
  aid: { label: 'temporary HP', at: (cl) => `1d8+${clamp(cl, 1, 10)}` },
  'false-life': { label: 'temporary HP', at: (cl) => `1d10+${clamp(cl, 1, 10)}` },
};
