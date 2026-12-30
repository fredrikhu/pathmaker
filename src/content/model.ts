import type { Ability, Alignment, DamageReduction, EnergyResistance, EnergyType, Effect, Predicate } from '../engine/types';
import type { BabProgression, CasterProgression, SpellTable } from '../engine/progression';

/** What a suit of armour is, for proficiency: the three armour categories, plus two for shields.
 *  The tower shield is its own category because it needs its own proficiency — only the fighter's
 *  class list and the Tower Shield Proficiency feat reach it, and Shield Proficiency explicitly
 *  does not. An `ArmorDef`'s category and a class's proficiency tokens are the same vocabulary,
 *  so the two cannot drift. */
export type ArmorCategory = 'light' | 'medium' | 'heavy' | 'shield' | 'tower-shield';

export interface RacialTraitDef {
  id: string;
  name: string;
  desc: string;
  effects?: Effect[];
  /** Extra choice slots this trait opens (e.g. human bonus feat). */
  grantsFeatSlot?: string;
  /** A specific feat this trait hands out (half-elf Adaptability → Skill Focus, half-orc Shaman's
   *  Apprentice → Endurance). Shown read-only in the Feats step, with a parameter picker when the
   *  feat needs one. Use `grantsFeatSlot` instead when the choice of feat is the player's. */
  grantsFeat?: string;
  /** Extra skill ranks per level (human Skilled). */
  skillRanksPerLevel?: number;
  /** Racial Weapon Familiarity. `proficient` grants outright proficiency with those weapons;
   *  `martial` reclassifies exotic weapons as martial, which only helps a character whose class
   *  already has martial proficiency. Living on the trait (not the race) means an alternate
   *  trait that replaces Weapon Familiarity correctly takes the proficiency away with it. */
  weaponFamiliarity?: { proficient?: string[]; martial?: string[] };
  /** Racial energy resistance (aasimar, tiefling, the elemental-blooded races). Structured so the
   *  play sheet can subtract it, rather than only describing it. */
  energyResistance?: { type: EnergyType; amount: number }[];
  /** Special senses this trait grants ("Darkvision 60 ft", "Low-light vision", "Scent"), surfaced
   *  as badges on the play mat so a player doesn't have to remember them. */
  senses?: string[];
  /** Innate spell-like abilities. `uses` is per-day, or 'at-will'; a per-day count is tracked as a
   *  pool on the mat so a player can tick each casting off (reset by Rest). */
  spellLikeAbilities?: { name: string; uses: number | 'at-will'; note?: string }[];
  /** Natural attacks this trait grants (lizardfolk claws, tengu bite). Computed into full attack
   *  lines on the play sheet — the alt-trait that replaces the trait takes the attack with it. */
  naturalAttacks?: NaturalAttackDef[];
}

/** A natural attack (bite, claw, gore, slam, …). Its damage die is authored for a Medium creature
 *  and stepped for size; the engine turns it into an attack line with the right Strength multiplier
 *  (1½× when it is the creature's only natural attack, 1× primary, ½× secondary or alongside a
 *  manufactured weapon) and the −5 secondary penalty. */
export interface NaturalAttackDef {
  /** Display name of the attack form, e.g. "Bite", "Claw". */
  name: string;
  /** How many of this attack the creature makes (2 for two claws). */
  count: number;
  /** Damage die at Medium size, e.g. "1d3". */
  damage: string;
  /** Damage type string for display, e.g. "B/P/S" (bite) or "S" (claw). */
  dmgType: string;
  /** Primary natural attacks use full attack bonus + full Str; secondary take −5 and ½ Str. */
  primary: boolean;
  /** A rules caveat not folded into the numbers (kitsune's bite is "true form only"). */
  note?: string;
}

export interface AltTraitDef extends RacialTraitDef {
  replaces: string[]; // standard trait ids
}

export interface RaceDef {
  id: string;
  name: string;
  sub: string;
  desc: string;
  size: 'small' | 'medium';
  speed: number;
  /** "Slow and Steady": land speed is never reduced by armor or encumbrance (dwarf, duergar, oread). */
  speedNeverReduced?: boolean;
  /** Non-land movement modes (fly/swim/climb/burrow), in feet. Display only. */
  speeds?: { fly?: number; swim?: number; climb?: number; burrow?: number };
  /** Fixed modifiers, or 'choice' for the floating +2 (human, half-elf, half-orc). */
  abilityMods: Partial<Record<Ability, number>> | 'choice';
  traits: RacialTraitDef[];
  altTraits: AltTraitDef[];
  languagesAuto: string[];
  languagesBonus: string[];
  /** Variant heritages (aasimar, tiefling): a "pick one" that replaces the race's default ability
   *  spread, its 1/day spell-like ability, and its skill bonuses with the heritage's own. */
  heritages?: HeritageDef[];
  /** The standard-trait ids a chosen heritage supersedes — the default Skilled and spell-like-ability
   *  traits, which the heritage replaces with its own skill bonuses and SLA. */
  heritageReplaces?: string[];
  /** Alternative favored-class bonuses this race offers, keyed by class id. When the character's
   *  favored class matches, each level can take this instead of the usual +1 HP / +1 skill rank. */
  favoredClassBonuses?: Record<string, FavoredClassBonusDef>;
}

/** A race's alternative favored-class bonus for one class (ARG Favored Class Options). Most are
 *  surfaced and tracked rather than folded into a stat: many are fractional accumulators or content
 *  ("one extra spell known") that the sheet counts up rather than computes. */
export interface FavoredClassBonusDef {
  /** What one selection grants, in a short line. */
  desc: string;
  /** Denominator when the bonus is a fraction ("+1/2" → 2, "+1/6" → 6). Taking it `fraction` times
   *  yields one whole benefit; the tracker shows the completed wholes. Omitted for whole/each-time
   *  bonuses and for content ones ("one extra spell known"). */
  fraction?: number;
}

/** One of a race's variant heritages (Angel-Blooded aasimar, Demon-Spawn tiefling). Choosing it swaps
 *  the race's default ability modifiers, its 1/day spell-like ability, and its two skill bonuses. */
export interface HeritageDef {
  id: string;
  /** Full name including the fiend/celestial type, e.g. "Angel-Blooded (Angelkin)". */
  name: string;
  /** Ability modifiers that replace the race's default spread. */
  abilityMods: Partial<Record<Ability, number>>;
  /** The 1/day spell-like ability that replaces the race's default (aasimar daylight, tiefling
   *  darkness). Tracked as a pool on the play mat like any other SLA. */
  spellLikeAbility: { name: string; uses: number | 'at-will'; note?: string };
  /** The heritage's skill bonuses (two skills at +2), replacing the race's default Skilled pair. */
  effects?: Effect[];
  desc: string;
}

export interface ClassFeatureDef {
  id: string;
  name: string;
  desc: string;
  effects?: Effect[];
  /** A feat this feature hands out (source-feature grants like the shield order's Stem the Tide →
   *  Stand Still). Prerequisites are bypassed, as with any bonus feat. */
  grantsFeat?: string;
  /** A choice of feats the feature hands out; the player picks one (the necromancy school's Power
   *  over Undead → Command Undead or Turn Undead). Prerequisites are bypassed. */
  grantsFeatChoice?: string[];
  /** While the character has this feature, its class's levels count as levels in other classes
   *  when qualifying for feats, in *every* feat slot (the brawler's Martial Training, the magus's
   *  Fighter Training). Compare `BonusFeatsDef.levelsCountAs`, which covers a class's own bonus
   *  slots only. */
  countsAsClassLevels?: CountsAsClassLevelsDef;
}

/** How a feature turns its class's level into levels of another class, for feat prerequisites. */
export interface CountsAsClassLevelsDef {
  /** The classes whose levels this stands in for: `['fighter']`, or `['fighter', 'monk']`. */
  as: string[];
  /** The class level that counts: all of it, half of it (rounded down), or it less 3. */
  amount: 'full' | 'half' | 'minus-3';
  /** Real levels in the named class add on, where the rules say "these levels stack" (magus,
   *  kensai). Without it the higher of the two counts, as for the warpriest. */
  stacks?: boolean;
  /** Only for feats applied to these weapons. `unarmed-or-monk`: unarmed strikes and weapons with
   *  the monk special quality (Martial Arts Master). `chosenVia`: the one weapon picked for the
   *  feat that feature grants (the kensai's chosen weapon is his Weapon Focus weapon). */
  weapons?: 'unarmed-or-monk' | { chosenVia: string };
}

/** A class feature tagged with the class level at which it is gained. */
export interface LeveledFeatureDef extends ClassFeatureDef {
  level: number;
}

export interface SpellcastingDef {
  kind: 'prepared-book' | 'spontaneous' | 'prepared-list';
  ability: Ability;
  /** The spell list this class casts from. Was a hand-written union duplicating `SpellList`; the
   *  two had already drifted once (SpellList gained 'paladin'/'ranger' while this lagged, leaving
   *  both classes resolving almost no spells), so it now simply *is* SpellList. */
  list: SpellList;
  /** Slot/known progression speed ('full' 9-level, 'six', or 'four'). Drives caster level. */
  progression?: CasterProgression;
  /** Which verified slot/known table this class uses. Only set when the table is encoded;
   *  absent ⇒ no slot numbers are shown (e.g. arcanist, vampire-hunter). */
  table?: SpellTable;
  /** Spell slots per day at class level 1, index = spell level. */
  slots1: number[];
  /** Spontaneous: spells known at level 1, index = spell level. */
  known1?: number[];
  /** prepared-book: number of 1st-level spells in the starting spellbook (plus all cantrips). */
  bookPicks1?: 'threePlusInt';
  /** Diminished Spellcasting: one fewer slot of each spell level per day (min 0). Set by an archetype
   *  via `spellcastingMod.diminished`; consumed by `spellSlotsPerDay`. Cantrips are unaffected. */
  diminished?: boolean;
  /** Diminished spells *known*: one fewer spell known of every spell level (min 0), **including
   *  cantrips** — the Crossblooded sorcerer's drawback. Distinct from `diminished` (slots/day, which
   *  spares cantrips). Set by an archetype via `spellcastingMod.diminishedKnown`; consumed by
   *  `spellsKnownPerLevel`. Only meaningful for spontaneous casters. */
  diminishedKnown?: boolean;
}

export type ClassChoiceKind =
  | 'wizard-school'
  | 'wizard-opposition'
  | 'arcane-bond'
  | 'cleric-domains'
  | 'warpriest-blessings'
  | 'sorcerer-bloodline'
  | 'oracle-revelation'
  | 'eidolon-evolutions'
  /** Pick a companion creature from the catalogue; the options are the `CompanionDef`s of the
   *  matching kind (animal companion species, eidolon base form, familiar animal). */
  | 'companion'
  | 'list';

/** What an evolution actually changes on the eidolon's stat block. Only the evolutions whose
 *  effect is unambiguous carry one — an evolution that says "select one natural attack" or "choose
 *  an energy type" needs a choice this model does not offer, and is marked `manual` instead so the
 *  sheet can say the numbers don't include it rather than quietly pretending they do. */
export interface EvolutionApply {
  /** Natural attacks granted, at Medium size; the engine scales them if the eidolon is Large. */
  attacks?: CompanionAttackDef[];
  abilities?: Partial<Record<Ability, number>>;
  naturalArmor?: number;
  size?: CreatureSize;
  /** Movement gained. `'base'` means "equal to base land speed", `'half'` half of it, a number
   *  that many feet. `baseBonus` raises the land speed itself (each pair of legs, +10 ft). */
  speed?: {
    climb?: 'base' | number;
    swim?: 'base' | number;
    fly?: 'base' | number;
    burrow?: 'half' | number;
    baseBonus?: number;
  };
  senses?: string[];
  special?: string[];
  /** The evolution needs a choice the model doesn't carry (which attack, which energy type), so
   *  its effect is listed for the player rather than folded into the block. */
  manual?: boolean;
}

/** One eidolon evolution: a point-buy purchase from the summoner's evolution pool. */
export interface EvolutionDef {
  id: string;
  name: string;
  /** Evolution-point cost (1–4). */
  cost: number;
  desc: string;
  /** Minimum summoner level to select. Omitted ⇒ 1. */
  minLevel?: number;
  /** Base form(s) that may take this evolution (biped/quadruped/serpentine). Omitted ⇒ any. */
  forms?: string[];
  /** True if the evolution can be selected more than once (each purchase costs `cost` again).
   *  The builder renders these with a stepper; one-shot evolutions get a take/remove toggle. */
  multi?: boolean;
  /** The mechanical change it makes, when that change is unambiguous. */
  apply?: EvolutionApply;
}

// ---------- Companion creatures (animal companions, eidolons, familiars) ----------

/** Creature sizes a companion can be. Only the range the companion tables reach is modelled —
 *  no Gargantuan animal companions exist in the material we author. */
export type CreatureSize = 'diminutive' | 'tiny' | 'small' | 'medium' | 'large';

/** One natural attack line on a companion, as the source table prints it ("2 claws (1d4)").
 *  `damage` is the die at the creature's *authored* size, so it is restated by an advancement
 *  entry rather than derived — the printed tables do not step uniformly. */
export interface CompanionAttackDef {
  /** Attack name, singular ("bite", "claw", "talon", "hoof", "gore", "slam", "tail slap"). */
  name: string;
  /** How many of this attack the creature makes (2 claws). */
  count: number;
  damage: string;
  /** Secondary natural attacks take −5 to hit and add ½ Str (a horse's hooves). Primary otherwise. */
  secondary?: boolean;
  /** Rider printed with the attack, e.g. "plus trip", "plus grab", "plus poison". */
  note?: string;
}

export interface CompanionSpeedDef {
  base: number;
  fly?: number;
  /** Manoeuvrability printed with a fly speed ("good", "average", "poor"). */
  flyManeuver?: string;
  climb?: number;
  swim?: number;
  burrow?: number;
}

/** A companion's printed starting statistics — the block before any level advancement. */
export interface CompanionStatsDef {
  size: CreatureSize;
  speed: CompanionSpeedDef;
  /** Natural armour bonus printed on the creature itself, before the companion table's. */
  naturalArmor: number;
  attacks: CompanionAttackDef[];
  abilities: Record<Ability, number>;
  senses?: string[];
  specialAttacks?: string[];
  specialQualities?: string[];
}

/** The one-off advancement an animal companion gets on reaching 4th or 7th effective level.
 *  `attacks` replaces the list wholesale, because the printed tables restate every attack. */
export interface CompanionAdvanceDef {
  /** Effective companion level at which it lands (4 or 7 in all published entries). */
  level: number;
  size?: CreatureSize;
  /** *Added* to the creature's own natural armour, not a replacement. */
  naturalArmor?: number;
  attacks?: CompanionAttackDef[];
  abilityAdj?: Partial<Record<Ability, number>>;
  specialAttacks?: string[];
  specialQualities?: string[];
}

export type CompanionKind = 'animal' | 'eidolon' | 'familiar';

/** A companion creature the character can be given: an animal companion's species, an eidolon's
 *  base form, or a familiar's animal. All three share the stat-block shape; which advancement
 *  table drives them comes from `kind`. */
export interface CompanionDef {
  id: string;
  name: string;
  kind: CompanionKind;
  desc?: string;
  start: CompanionStatsDef;
  /** Animal companions only — eidolons advance by evolution, familiars not at all. */
  advance?: CompanionAdvanceDef;
  /** Eidolon base forms only: which saves are good (the rest are poor). */
  goodSaves?: ('fort' | 'ref' | 'will')[];
  /** Eidolon base forms only: evolutions the form grants free, costing no pool points. Repeated
   *  ids mean the form grants that evolution more than once (quadruped's two leg pairs). */
  freeEvolutions?: string[];
  /** Familiars only: what the *master* gains for keeping it. */
  masterBenefit?: string;
}

/** How a class grants a companion creature: which slot names it, which table drives it, and how
 *  its effective level derives from the class level. Living on the class (not a feature) keeps it
 *  reachable from `effectiveClass`, so an archetype can change it with the rest of the class. */
export interface CompanionSourceDef {
  /** The class-choice slot that names the creature. */
  choiceId: string;
  kind: CompanionKind;
  /** Card heading, e.g. "Animal Companion", "Eidolon", "Mount". */
  label: string;
  /** Effective companion level = class level − `levelOffset` (the ranger's −3). Omitted ⇒ 0. */
  levelOffset?: number;
  /** Class level the companion first arrives at (the paladin's mount at 5th). Omitted ⇒ 1. */
  minLevel?: number;
}

/** The source-power tables the engine can inject from a chosen source (bloodline, school, spirit…).
 *  Each maps to a content table plus the feature-id prefix used for `suppressSourcePowers`. Classes
 *  carry these natively; an archetype can grant one to a class that lacks it via `sourceLines`. */
export type SourceTableId =
  | 'sorcerer-bloodline-powers'
  | 'sorcerer-bloodline-spells'
  | 'bloodrager-bloodline-powers'
  | 'bloodrager-bloodline-spells'
  | 'shaman-spirit-abilities'
  | 'oracle-final-revelations'
  | 'oracle-curse-abilities'
  | 'wizard-school-powers'
  | 'cavalier-order-abilities'
  | 'shifter-aspect-abilities'
  | 'witch-patron-spells';

export interface ClassChoiceDef {
  id: string; // slot suffix, e.g. "school"
  label: string;
  kind: ClassChoiceKind;
  count: number;
  /** Class levels at which this choice is granted. Omitted ⇒ [1] (a one-time level-1 pick).
   *  The engine emits one slot per granted level ≤ the character's level, keyed `<id>-L<level>`
   *  for levels > 1 (the level-1 grant keeps the bare `<id>` key for back-compat). */
  levels?: number[];
  /** For kind: 'list' — the pick-one(-or-more) options, defined inline as data. */
  options?: { id: string; name: string; desc: string }[];
  /** Only emit this slot when another slot holds a given value — the druid's animal companion
   *  appears only if Nature Bond took the companion branch, the wizard's familiar only if Arcane
   *  Bond did. An unmet requirement emits nothing and raises no issue; the decision is kept. */
  requires?: { choiceId: string; value: string };
  /** Like `requires`, but checked per granted level: this choice's slot at level L appears only when
   *  `<choiceId>-L<L>` holds `value`. The Primalist bloodrager's rage-power picks appear only at the
   *  levels (4/8/12/16/20) where the primal choice took rage powers rather than a bloodline power. */
  requiresPerLevel?: { choiceId: string; value: string };
  /** For kind: 'companion' — which companion catalogue to offer. */
  companionKind?: CompanionKind;
  /** For kind: 'companion' — restrict the offer to these creature ids, in place of the whole
   *  catalogue of that kind. The Wild Caller's plant eidolons replace the four standard base
   *  forms rather than joining them. */
  companionIds?: string[];
}

/** A class archetype: removes some of the base class's features and grants alternates in their
 *  place at set levels. `replaces` lists the class-feature ids removed; `grants` are the leveled
 *  replacements. Optionally alters weapon/armor proficiency and spellcasting. (Class-skill changes
 *  remain out of the current model.) */
export interface ArchetypeDef {
  id: string;
  classId: string;
  name: string;
  desc: string;
  replaces: string[];
  grants: LeveledFeatureDef[];
  /** Proficiency changes layered on the class's. Both sides affect attack math: armour you are not
   *  proficient with applies its check penalty to your attack rolls. Arcane spell failure is still
   *  display-only. */
  proficiencies?: {
    weapons?: { add?: string[]; remove?: string[] };
    armor?: { add?: ArmorCategory[]; remove?: ArmorCategory[] };
  };
  /** Spellcasting change: omit the field to keep the class's casting, `null` to remove it entirely,
   *  or a full SpellcastingDef to replace it. */
  spellcasting?: SpellcastingDef | null;
  /** Partial-casting tweaks that keep the class's spellcasting but adjust it — for archetypes with
   *  Diminished Spellcasting (one fewer slot of each level per day, min 0; bonus slots from a high
   *  ability still apply) or a changed casting stat / spell list. Merged onto the effective casting;
   *  ignored when `spellcasting` replaces or removes casting outright (there is nothing to modify). */
  spellcastingMod?: {
    diminished?: boolean;
    /** One fewer spell known of every level *including cantrips* (Crossblooded). */
    diminishedKnown?: boolean;
    ability?: Ability;
    list?: SpellcastingDef['list'];
  };
  /** Subsystem / choice-slot changes: `remove` drops class-choice slots by id (rage powers, talents,
   *  discoveries, and the structural picks — domains, school, bloodline, mystery, patron, nature bond),
   *  and `add` grants new ones. To *change* a choice (e.g. two domains → one), remove its id and add a
   *  replacement. */
  choices?: { remove?: string[]; add?: ClassChoiceDef[] };
  /** Class-skill list changes: skill ids to add to or remove from the class's class-skill list
   *  (e.g. the Cloistered Cleric adds all Knowledge skills and loses heavy-armor training). */
  classSkills?: { add?: string[]; remove?: string[] };
  /** Bonus-feat-slot changes: the class levels (matching `ClassDef.bonusFeats.levels`) to add or
   *  remove a bonus-feat slot at. Removing every level drops the bonus-feat line entirely; adding to
   *  a class with no bonus feats creates one. Used by archetypes that trade bonus feats for other
   *  abilities (e.g. the Sensei loses its feats at 2nd/6th/10th/14th). */
  bonusFeatSlots?: { add?: number[]; remove?: number[] };
  /** Races this archetype is limited to, when the published archetype is race-locked (the wizard's
   *  Spellbinder is elf only). Nothing locks — a mismatch raises a non-blocking Issue, the same way
   *  a class's alignment requirement does. Absent means any race may take it. */
  races?: string[];
  /** Alignment restriction changes. `null` lifts the class's restriction entirely (the Martial
   *  Artist monk, who may be of any alignment); an array narrows or replaces it. Omit to keep the
   *  class's own. */
  alignment?: Alignment[] | null;
  /** Companion creatures this archetype grants, replacing the class's own list. A class that grants
   *  none can gain one this way (the Wild Child brawler's animal companion, the Bloodrider's feral
   *  mount); the matching pick must be added through `choices.add`. */
  companions?: CompanionSourceDef[];
  /** The archetype fuses the class's companion into the character rather than leaving it a separate
   *  creature — the Synthesist summoner. The character takes the companion's physical ability
   *  scores and natural armour, and its hit points become temporary hit points. Which companion is
   *  fused comes from the class's own `companions` entry, so the two cannot disagree. */
  fusedCompanion?: boolean;
  /** Suppress specific source-granted powers (bloodline powers, order abilities, school powers…) that
   *  the archetype removes. These come from a *chosen source* via the engine's `sourceFeatures`, not
   *  the class's own feature list, so `replaces` can't reach them. Keyed by the engine prefix and the
   *  levels to drop — e.g. `{ prefix: 'sorc-bl', levels: [1, 9] }` for the Tattooed Sorcerer dropping
   *  the 1st- and 9th-level bloodline powers (prefixes: 'sorc-bl' sorcerer bloodline powers, 'br-bl'
   *  bloodrager bloodline powers, 'wiz-school' wizard school powers, 'cav-ord' cavalier order, etc.). */
  suppressSourcePowers?: { prefix: string; levels: number[] }[];
  /** Conditional source-power suppression: at each listed level, drop the source power only when a
   *  per-level choice (`<choiceId>-L<level>`) selects `swapValue`. The Primalist bloodrager keeps its
   *  bloodline power or trades it for rage powers at 4/8/12/16/20 — so the suppression is decided by
   *  the player's per-level pick, not fixed like `suppressSourcePowers`. */
  conditionalSuppress?: { prefix: string; levels: number[]; choiceId: string; swapValue: string }[];
  /** Source-backed power lines this archetype grants to a class that does not natively have them —
   *  the Blood Arcanist gains sorcerer *bloodline powers* on the arcanist, the School Savant gains
   *  wizard *school powers*. Pair each entry with a `choices.add` that actually offers the pick.
   *  Naming only some of a source's tables is meaningful: the Blood Arcanist takes the bloodline
   *  powers but explicitly not the bonus spells, so it declares only the powers table. The chosen
   *  source's own class-skill grant is likewise not conferred (that belongs to the native class). */
  sourceLines?: { choiceId: string; table: SourceTableId }[];
  /** Damage-reduction change. The barbarian/bloodrager DR is a numeric class progression (not a
   *  feature `replaces` can reach), so an archetype that trades it away sets `null` (e.g. Steelblood's
   *  Blood Deflection), or provides a `{ levels, bypass }` table to override it. Omitted ⇒ unchanged. */
  damageReduction?: { levels: number[]; bypass: string } | null;
}

/** A class's bonus feat slots. */
export interface BonusFeatsDef {
  /** The class levels a slot opens at. */
  levels: number[];
  /** Only combat feats may fill these slots. */
  combatOnly?: boolean;
  label?: string;
  /** For feats taken *in these slots only*, this class's levels count as levels in the named
   *  class when checking prerequisites — the warpriest's levels count as fighter levels, which is
   *  how a warpriest reaches Weapon Specialization. The higher of the two is used, not the sum:
   *  whether real levels in that class add on is unsettled, and the higher is the reading no GM
   *  objects to. General feat slots are unaffected. */
  levelsCountAs?: string;
}

export interface ClassDef {
  id: string;
  name: string;
  sub: string;
  desc: string;
  hitDie: number;
  bab: BabProgression;
  goodSaves: ('fort' | 'ref' | 'will')[];
  skillRanks: number;
  classSkills: string[];
  startingGold: number;
  alignment?: Alignment[];
  proficiencies: {
    weapons: ('simple' | 'martial')[] | string[];
    armor: ArmorCategory[];
  };
  /** Level-1 class features. Retained as the fallback while per-level `features` are authored
   *  The per-level progression below is the only place a class's features live. */
  /** Full per-level feature progression, attached from `CLASS_PROGRESSION` at module load. Optional
   *  only because it is assigned there rather than in each class literal; a golden asserts every
   *  class has one, so nothing reads a fallback. */
  features?: LeveledFeatureDef[];
  /** Archetypes for this class — each swaps a set of class features for alternates. */
  archetypes?: ArchetypeDef[];
  /** Class bonus feat slots, e.g. fighter at every even level, wizard at 5/10/15/20. */
  bonusFeats?: BonusFeatsDef;
  /** Fixed feats the class confers automatically (not player choices), e.g. warpriest's Weapon
   *  Focus, wizard's Scribe Scroll, monk's Improved Unarmed Strike / Stunning Fist. Shown read-only
   *  in the Feats step and folded into the character's feat set for prerequisites. */
  grantedFeats?: { level: number; feat: string; note?: string }[];
  choices?: ClassChoiceDef[];
  /** Companion creatures this class grants (animal companion, eidolon, familiar, mount). A class
   *  may grant more than one only in principle; every published class here grants at most one. */
  companions?: CompanionSourceDef[];
  spellcasting?: SpellcastingDef;
  /** The "Chaotic, Evil, Good, and Lawful Spells" feature: this class cannot cast spells of an
   *  alignment opposed to its own or its deity's. */
  noOpposedSpells?: true;
}

export interface SkillDef {
  id: string;
  name: string;
  ability: Ability;
  acp: boolean;
  trainedOnly: boolean;
}

export interface FeatDef {
  id: string;
  name: string;
  types: ('combat' | 'general' | 'metamagic' | 'item-creation')[];
  reqText: string;
  benefit: string;
  prerequisites?: Predicate;
  effects?: Effect[];
  /** Feat takes a parameter (Weapon Focus, Skill Focus…). Options carry a stable `id` (a weapon or
   *  skill id) alongside the display name, so the stored choice survives a rename and can be matched
   *  against the catalogue rather than string-matched on a label. */
  param?: { label: string; options: { id: string; name: string }[] };
}

export interface TraitDef {
  id: string;
  name: string;
  category: 'combat' | 'faith' | 'magic' | 'social' | 'drawback';
  desc: string;
  effects?: Effect[];
  bonusGold?: number; // Rich Parents
  /** Skills the trait makes class skills outright ("Sense Motive is always a class skill for you"). */
  classSkills?: string[];
  /** A trait that lets the player pick a skill (Criminal: Disable Device, Intimidate or Sleight of
   *  Hand). The pick is stored under `trait-params[traitId]`; the chosen skill gains `bonus` as a
   *  trait bonus (when set) and becomes a class skill (when `classSkill`). */
  param?: { label: string; options: { id: string; name: string }[]; bonus?: number; classSkill?: boolean };
  /** "Use your Intelligence modifier instead of Charisma" (Bruising Intellect). Applies to `skills`,
   *  or to the skill picked via `param` when `skills` is absent (Clever Wordplay). The text says
   *  "may", so the engine takes the better of the two modifiers. `caveat` names the uses the swap
   *  does not cover, for the breakdown (Student of Philosophy: not gathering information or feinting). */
  abilitySwap?: { ability: Ability; skills?: string[]; caveat?: string };
}

export interface WeaponDef {
  id: string;
  name: string;
  cost: number;
  weight: number;
  dmg: string;
  crit: string;
  range?: number;
  dmgType: string;
  /** Proficiency group. Firearms are exotic in spirit but form their own group: Exotic Weapon
   *  Proficiency (firearms) grants all of them at once, rather than one weapon at a time. */
  group: 'simple' | 'martial' | 'exotic' | 'firearms';
  hands: 'light' | 'one' | 'two' | 'ranged';
  /** Caveat surfaced on the attack line — e.g. a weapon whose second mode is not modelled. */
  note?: string;
  /** Projectile weapons that add the full Strength modifier to damage, as thrown weapons do —
   *  the sling and the halfling sling staff. */
  strToDamage?: boolean;
  /** Thrown-only weapons (dart, javelin, shuriken, bola): `hands` is 'ranged' and the weapon is
   *  thrown in its only mode. Like a thrown melee weapon it adds Str to damage (½× off-hand), never
   *  1½×, and reaches five range increments rather than ten. */
  thrown?: boolean;
  /** Composite bows, which are built to a Strength rating: the rating caps how much of the
   *  wielder's Strength bonus reaches damage, and shooting a bow rated above your own Strength
   *  costs −2 to hit. `costPerPoint` gp is added per point of rating. */
  composite?: { costPerPoint: number };
  /** Firearm-only stats (Ultimate Combat). Present ⇒ the weapon follows the firearm rules:
   *  it resolves against touch AC at close range, misfires, and reloads by the action listed. */
  firearm?: FirearmDef;
  /** The monk special quality: a monk may flurry with it, and the Martial Artist's Martial Arts
   *  Master counts monk levels as fighter levels for feats applied to it. */
  monk?: boolean;
}

export interface FirearmDef {
  /** Early firearms touch-attack within one range increment and cap at five; advanced firearms
   *  touch-attack within five increments and cap at ten. */
  era: 'early' | 'advanced';
  /** Whether it is wielded in one or two hands. `WeaponDef.hands` is 'ranged' for every ranged
   *  weapon, so the grip that drives reload time and the one-handed firing penalty lives here. */
  grip: 'one' | 'two';
  /** Natural attack rolls that misfire, as printed ("1" or "1–2"). */
  misfire: string;
  /** Radius of the explosion when a misfire is rolled on an already-broken firearm, in feet.
   *  Absent where the table prints "see text" rather than a distance. */
  burst?: number;
  /** Shots held at once. For early firearms this is usually the number of barrels. */
  capacity: number;
  /** Fires a cone of pellets as an alternative to a single bullet. `cone` is omitted where the
   *  weapon's description does not restate the cone size. */
  scatter?: { cone?: number };
}

export interface ArmorDef {
  id: string;
  name: string;
  cost: number;
  weight: number;
  acBonus: number;
  maxDex: number | null;
  acp: number;
  asf: number;
  slot: 'armor' | 'shield';
  category: ArmorCategory;
}

export interface GearDef {
  id: string;
  name: string;
  cost: number;
  weight: number;
  note?: string;
  /** Used up when used — potions, alchemical splashes, torches, ammunition bundles (phase 5).
   *  Ammunition is tracked per listed bundle ("Arrows (20)"), not per arrow. */
  consumable?: boolean;
  /** Charged item (a wand holds 50 charges when full); tracked per charge in play. */
  charges?: number;
}

export interface DeityDef {
  id: string;
  name: string;
  alignment: Alignment;
  domains: string[];
  portfolio: string;
}

/** A spell that puts a running, numeric effect on the caster's own sheet.
 *
 *  Only spells whose bonus is unconditional and expressible as a typed bonus carry one. Anything
 *  that depends on the target ("+2 AC against evil"), grants a miss chance, or changes the shape of
 *  a roll stays prose — the same line the rest of the engine draws between totals and annotations.
 *
 *  `at(casterLevel)` is a function rather than a table because the scaling rules genuinely differ:
 *  "+1 per three levels, max +3" and "+2, plus 1 per six levels, max +5" have no common shape. */
export interface SpellBuffDef {
  /** `param` is the cast-time choice (resist energy's energy type), when the spell has one. */
  at(casterLevel: number, param?: string): {
    effects: Effect[];
    rounds: number;
    /** Damage reduction / energy resistance the spell grants, which are not stat bonuses. */
    dr?: DamageReduction[];
    resistances?: EnergyResistance[];
    /** A depleting absorption pool (protection from energy): soaks `amount` points of `type`. */
    absorb?: { type: EnergyType; amount: number };
    /** An enhancement bonus on one weapon's attack and damage rolls (magic weapon). Which weapon is
     *  a cast-time choice, but from what the character owns, so it is not a fixed `param` list:
     *  `castChoice` in `engine/buffs.ts` offers it. */
    weaponEnhancement?: number;
    /** Doubles one weapon's threat range (keen edge), the weapon again a cast-time choice. */
    keenWeapon?: true;
  };
  /** How the spell scales, in words, for the play sheet's cast button. */
  scaling: string;
  /** Parts of the spell the engine does not compute — an extra attack, temporary hit points —
   *  surfaced on the running-effect so the reader is not misled by what the numbers omit. */
  caveat?: string;
  /** A choice made at cast time — resist energy picks its energy type. The first option is the
   *  default when a route can't prompt for it (the prepared-list cast button). */
  param?: { label: string; options: { id: string; name: string }[] };
}

/** A spell that puts a self-directed attacker onto the field — spiritual weapon, flaming sphere.
 *  It acts each round on the caster's turn, so it lives on the play mat as a running effect that
 *  prompts a roll rather than as a bonus to the caster's own numbers. */
export interface SpellAttackerDef {
  scaling: string;
  /** True ⇒ it makes an attack roll each round (spiritual weapon). False ⇒ no attack roll; the
   *  target rolls the save instead (flaming sphere). */
  attacks: boolean;
  /** Ability whose modifier is added to its attack roll — spiritual weapon adds Wisdom, not the
   *  caster's casting ability, whatever that is. Only meaningful when `attacks`. */
  attackAbility?: Ability;
  /** Weapon crit string for its threat range, when it strikes like a weapon. */
  crit?: string;
  dmgType: string;
  /** What a target rolls to avoid the damage, when there is no attack roll ("Reflex negates"). */
  save?: string;
  /** Damage per hit and duration in rounds, from caster level. */
  at(casterLevel: number): { damage: string; rounds: number };
  caveat?: string;
}

/** Damage a spell deals, as a dice formula at a given caster level ("5d6" for a fireball at CL 5).
 *  Only spells whose damage is a plain formula carry this; anything conditional stays prose. */
export interface SpellDamageDef {
  at(casterLevel: number): string;
  /** What the roll represents when it is not simply "damage" — "healed", "temporary HP". */
  label?: string;
  /** Caster-level detail the formula alone does not carry ("4 missiles", "2 rays"). */
  note?(casterLevel: number): string;
}

// Must stay a superset of SpellcastingDef['list'] — the engine filters a caster's spells by
// `s.lists.includes(sc.list)`, so a list a class can cast from but no spell can be tagged with
// silently resolves to an empty spellbook.
export type SpellList =
  | 'arcane' | 'bard' | 'divine' | 'druid' | 'witch' | 'paladin' | 'ranger'
  | 'inquisitor' | 'magus' | 'alchemist' | 'bloodrager' | 'summoner' | 'shaman' | 'hunter';

/** A non-Core source book. One entry per book we have actually authored from, so a typo is a
 *  typecheck failure rather than a spell that silently escapes the Core audit. */
export type SpellSource = 'APG' | 'Ultimate Magic' | 'Monster Codex';

/** The descriptors that make a spell one of an alignment. */
export type AlignmentDescriptor = 'chaotic' | 'evil' | 'good' | 'lawful';

export interface SummonedCreature {
  name: string;
  /** Its alignment subtypes, which the spell that summons it takes on. */
  alignments?: AlignmentDescriptor[];
  /** Marked `*` in the table: it has the summoner's alignment, whatever is usual for its kind. */
  yours?: true;
}

/** How many creatures a summon spell brings from one of its lists. */
export interface SummonGroup {
  /** The level of the list, 1 to 9. */
  level: number;
  /** "1", "1d3" or "1d4+1". */
  count: string;
  creatures: SummonedCreature[];
}

export interface SpellDef {
  id: string;
  name: string;
  /** The spell's level on most of its lists; the default when `levelByList` has no entry. */
  level: number;
  school: string;
  lists: SpellList[];
  /** Per-list level overrides for spells whose level differs by list (e.g. Hold Person is bard 2
   *  but sorcerer/wizard 3). A list absent here uses the flat `level`. */
  levelByList?: Partial<Record<SpellList, number>>;
  /** Set when only one of the classes that share a list gets the spell (oracle's vessel, which is
   *  not a cleric spell). `castableBy` applies it. */
  onlyClass?: string;
  /** Alignment descriptors ("[evil]"), attached from `SPELL_ALIGNMENTS`. Absent for a spell with none. */
  alignments?: AlignmentDescriptor[];
  /** The spell has whatever alignment its caster has: everything it can summon does. */
  castersAlignment?: true;
  /** The spell has the alignment of the creature it brings, chosen from these lists. Empty when it can
   *  be any creature (planar ally, gate). Attached from `SPELL_SUMMONS`. */
  summons?: SummonGroup[];
  /** The spell has the alignment its caster gives a weapon (align weapon). */
  alignsWeapon?: true;
  /** The book a spell comes from, when it is not the Core Rulebook. Absent means Core, which is
   *  what the CRB list audit keys off: a splatbook spell that omits this is reported as an id the
   *  audit cannot account for, rather than quietly widening what "complete" means. */
  source?: SpellSource;
  summary: string;
  cast: string;
  comp: string;
  range: string;
  dur: string;
  save: string;
  desc: string;
  /** Present when casting this spell starts a numeric, running effect on the caster. */
  buff?: SpellBuffDef;
  /** Present when the spell's damage (or healing) is a rollable formula. */
  damage?: SpellDamageDef;
  /** Present when casting the spell places a self-directed attacker on the field. */
  attacker?: SpellAttackerDef;
}

export interface SchoolDef {
  id: string;
  name: string;
  desc: string;
}

export interface DomainDef {
  id: string;
  name: string;
  /** Composed from `powers` — "Name (1st): effect · Name (8th): effect". */
  desc: string;
  /** The domain's two granted powers (cleric). */
  powers: { name: string; level: number; desc: string }[];
  /** The nine domain spells, one per spell level: index 0 = the 1st-level spell … index 8 = 9th.
   *  Each is a spell id in the catalogue, or `null` where that domain spell is not yet authored in
   *  the (common-scope) catalogue. A cleric with this domain gets a bonus slot per level that can
   *  only hold the matching domain spell; a `null` level simply offers no bonus slot yet. */
  spells: (string | null)[];
}

/** Warpriest blessing (keyed by the matching domain id): the minor power granted at 1st level and
 *  the major power granted at 10th. Usable a shared 3 + ½ level times/day (the blessing pool).
 *
 *  Each line carries what changes a decision at the table — level scaling, a save, an option that
 *  costs extra blessing uses — and names the action only when it is *not* a standard action, which
 *  is the default for calling any blessing. A blessing that duplicates a spell casts it at the
 *  warpriest level. The line is all the play mat shows, so what it leaves out is lost at the table. */
export interface BlessingDef {
  id: string;
  name: string;
  /** Set when this blessing belongs to a *subdomain* rather than a domain of its own: the id of
   *  the parent domain that grants it. A warpriest whose deity grants the parent may take it. */
  parent?: string;
  minor: string;
  major: string;
}

export interface BloodlineDef {
  id: string;
  name: string;
  desc: string;
  classSkill: string;
}
