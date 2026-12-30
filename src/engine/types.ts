// Core model shared by engine, content, and UI. See docs/DESIGN.md.

import type { HpState } from './vitals';

export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export type Alignment = 'LG' | 'NG' | 'CG' | 'LN' | 'N' | 'CN' | 'LE' | 'NE' | 'CE';
export const ALIGNMENTS: Alignment[] = ['LG', 'NG', 'CG', 'LN', 'N', 'CN', 'LE', 'NE', 'CE'];

/** Typed bonuses. Same-type bonuses take the highest only, except the STACKING types. */
export type BonusType =
  | 'base' | 'racial' | 'enhancement' | 'dodge' | 'trait' | 'morale' | 'competence'
  | 'luck' | 'insight' | 'sacred' | 'deflection' | 'natural-armor' | 'armor' | 'shield'
  | 'size' | 'circumstance' | 'alchemical' | 'resistance' | 'untyped' | 'penalty';

export const STACKING_TYPES: ReadonlySet<BonusType> = new Set([
  'base', 'dodge', 'circumstance', 'untyped', 'penalty',
]);

export interface Effect {
  /** Stat node id, e.g. "ability:str", "skill:perception", "save:will", "ac", "init". */
  target: string;
  type: BonusType;
  value: number;
  /** Source label for breakdowns, e.g. "Keen Senses (Elf)". */
  note: string;
  /** If set, the effect is an annotation ("+2 vs enchantment"), never folded into totals. */
  condition?: string;
}

// ---------- Predicates ----------

export type Predicate =
  | { all: Predicate[] }
  | { any: Predicate[] }
  | { not: Predicate }
  | { ability: Ability; gte: number }
  | { bab: number }
  | { feat: string }
  | { race: string }
  | { classId: string }
  /** Total character level ("Character level 7th" — Leadership). */
  | { level: number }
  /** Levels in one class ("fighter level 4th" — Weapon Specialization). `classId` alone only asks
   *  whether the character has the class at all, which let a 1st-level fighter take an 8th-level feat. */
  | { classLevel: { classId: string; gte: number } }
  | { casterLevel: number }
  | { alignment: Alignment[] }
  | { skillRanks: { skill: string; gte: number } };

// ---------- Character document (persisted; decisions only, no derived values) ----------

export type DecisionValue = unknown;

export interface CharacterDoc {
  schemaVersion: number;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  /** Target character level being built, 1–20. Single-class for now. */
  level: number;
  abilityMethod: 'pb15' | 'pb20' | 'pb25' | 'roll' | 'manual';
  /** slotId -> chosen value. Unknown slots are kept (orphans) until cleared.
   *  Per-level decisions reuse the same maps with level-suffixed keys, e.g. the `feats`
   *  map holds `feat-L3`, the `class-choices` map holds `rogue-talent-L2`. Two per-level
   *  decisions live at the top level: `hp-rolls` (Record<level, hpGained> for levels ≥ 2)
   *  and `ability-increases` (Record<level, Ability> for 4/8/12/16/20). */
  decisions: Record<string, DecisionValue>;
  purchases: Record<string, number>;
  goldSpent: number;
  equipped: { armor: string | null; mainHand: string | null; offHand: string | null };
  /** Mutable in-play state layered over the resolved build (phase 3). Absent for fresh/legacy docs. */
  play?: PlayState;
}

/** The five energy types damage reduction never applies to. */
export type EnergyType = 'acid' | 'cold' | 'electricity' | 'fire' | 'sonic';

/** How incoming damage is described when it is applied. `physical` is weapon and natural-attack
 *  damage — the only kind damage reduction touches. `untyped` covers spells and effects that name
 *  no type, which both DR and energy resistance ignore. */
export type DamageKind = 'physical' | 'untyped' | EnergyType;

export interface DamageReduction {
  amount: number;
  /** What gets through it, as printed after the slash: "—", "adamantine", "magic", "evil". */
  bypass: string;
  /** Where it comes from, e.g. "Barbarian 10" or "Stoneskin". */
  note: string;
}

export interface EnergyResistance {
  type: EnergyType;
  amount: number;
  note: string;
}

/** A depleting pool that absorbs all damage of one energy type until exhausted — protection from
 *  energy. Unlike resistance it is stateful: what it absorbs is subtracted from `remaining`, and
 *  the spell ends when the pool hits zero. `timerId` links it back to the running effect. */
export interface EnergyAbsorption {
  type: EnergyType;
  remaining: number;
  note: string;
  timerId: string;
}

/** What reduces damage on its way in. Kept apart from `stats` because none of it is a bonus to a
 *  roll — it is arithmetic applied to a number the sheet never generates. */
export interface Defenses {
  dr: DamageReduction[];
  resistances: EnergyResistance[];
  /** Absorption pools (protection from energy) that soak a whole energy type until spent. */
  absorb: EnergyAbsorption[];
}

/** A self-directed attacker a spell leaves on the field (spiritual weapon, flaming sphere). Its
 *  numbers are resolved from the caster at cast time and frozen on the timer, so the mat can prompt
 *  a roll each round without re-deriving anything. */
export interface IndependentAttacker {
  /** Iterative attack bonuses, highest first. Absent ⇒ it makes no attack roll and the target
   *  saves instead. */
  attackBonuses?: number[];
  /** Weapon crit string, for the threat range on its attack roll. */
  crit?: string;
  damage: string;
  dmgType: string;
  /** What the target rolls to avoid the damage, when there is no attack roll — carries the DC,
   *  e.g. "Reflex DC 15 negates". */
  save?: string;
}

/** A running duration on a condition or buff, counted in combat rounds (phase 4).
 *  Everything is stored in rounds so the clock has a single unit; the UI converts. */
export interface Timer {
  id: string;
  label: string;
  /** Rounds left. Counts down as the clock advances; at 0 the timer expires. */
  remaining: number;
  /** When set, expiring this timer also clears that condition from `conditions`. */
  conditionId?: string;
  /** The companion this timer runs on (`CompanionBlock.slotId`); absent for the character. A
   *  condition cleared by an expiring timer is cleared on *that* creature — a wolf's Entangled
   *  running out has nothing to do with its druid's. */
  companionSlot?: string;
  /** Numeric effects this running buff applies for as long as it lasts. Resolved from the caster
   *  level at cast time and stored as plain data, so a running spell survives a reload and the
   *  sheet does not have to re-derive it. Expiring the timer removes them. */
  effects?: Effect[];
  /** The spell that started this, when one did — for the caveat shown beside it. */
  spellId?: string;
  /** Damage reduction and energy resistance this buff grants while it runs. Separate from
   *  `effects` because neither is a bonus to a roll — they reduce damage on its way in. */
  dr?: DamageReduction[];
  resistances?: EnergyResistance[];
  /** A self-directed attacker this spell placed on the field, which the mat rolls each round. */
  attacker?: IndependentAttacker;
  /** A protection-from-energy pool this spell placed: absorbs `remaining` more points of `type`
   *  damage before the spell discharges. Depletes as damage is applied. */
  absorb?: { type: EnergyType; remaining: number };
  /** An enhancement bonus lent to one weapon's attack and damage rolls while this runs (scabbard of
   *  vigor). Not in `effects` because it belongs to that weapon alone, and because it competes with
   *  the weapon's own enhancement or masterwork bonus: the higher applies, they never add.
   *  `source` names it in the weapon's breakdown ("Magic Weapon"); the timer's label when absent. */
  weaponEnhancement?: { weaponId: string; bonus: number; source?: string };
  /** One weapon whose threat range is doubled while this runs (keen edge). `source` names it on the
   *  weapon's line. `fixed` marks one a scabbard cast, which is on the blade that was in it. */
  keenWeapon?: { weaponId: string; source: string; fixed?: true };
  /** A daily allowance of rounds this effect spends as it runs (boots of speed): one from the pool
   *  for each round that ends. `spent` is how many it has used since it was switched on. */
  drawsOn?: { poolId: string; spent: number };
}

/** One companion creature's play state: its hit points, and the conditions on it. */
export interface CompanionPlayState extends HpState {
  /** Condition ids active on the creature itself — a wolf can be entangled while its druid is not.
   *  Their numeric effects are folded into the companion's resolved block. */
  conditions?: string[];
  /** The creature's own turn: it acts on its own initiative with its own standard, move and swift
   *  action, so the budget cannot be shared with its master's. Refreshed by the round, like theirs. */
  actionsUsed?: Partial<Record<ActionType, boolean>>;
  /** The initiative count it rolled for this fight, and the d20 behind it. Cleared when a fight
   *  starts or ends, like the character's own. */
  initiative?: number | null;
  initiativeRoll?: number | null;
}

/** Session state that changes during play, kept separate from the build `decisions`. */
export interface PlayState {
  /** Damage taken from maximum HP; current HP = max − hpDamage. */
  hpDamage: number;
  tempHp: number;
  nonlethal: number;
  /** A companion creature's own play state, keyed by its slot id (`CompanionBlock.slotId`). A
   *  companion takes damage of its own, absorbs it with its own temporary hit points, heals on its
   *  own hit dice, and is shaken or entangled on its own — so it needs its own numbers rather than a
   *  share of the master's. Absent for a companion that nothing has happened to yet. */
  companions: Record<string, CompanionPlayState>;
  /** Spell slots expended so far: casting class id → spell level → count. Keyed by class
   *  because a multiclass caster spends each class's slots independently. */
  usedSlots: Record<string, Record<number, number>>;
  /** Active conditions (phase-3 increment 2). */
  conditions: string[];
  /** Resource pool points/uses/rounds expended so far, per pool id. */
  usedPools: Record<string, number>;
  /** Prepared casters: class id → spell level → the spell prepared in each slot (index = slot). */
  prepared?: Record<string, Record<number, string[]>>;
  /** Prepared casters: class id → spell level → which prepared slot indices have been cast. */
  castPrepared?: Record<string, Record<number, number[]>>;
  /** Metamagic applied to a prepared spell: class id → slot level → slot index → metamagic feat
   *  ids. A lower-level spell prepared in a higher slot (metamagic raises its effective level to
   *  fill it) records the feats here. Absent ⇒ no metamagic on that slot. */
  preparedMeta?: Record<string, Record<number, Record<number, string[]>>>;
  /** The one restricted bonus slot a cleric (domain) or specialist wizard (school) gets per level:
   *  class id → spell level → the single spell prepared there. Kept apart from `prepared` because
   *  it obeys a different restriction (a domain spell, or a specialty-school spell). */
  preparedBonus?: Record<string, Record<number, string>>;
  /** Whether that bonus slot has been cast: class id → spell level → cast. Cleared by Rest. */
  castBonus?: Record<string, Record<number, boolean>>;
  /** Current combat round; 0 when not in an encounter (phase 4). */
  round: number;
  /** Initiative rolled for the current encounter, or null outside one. */
  initiative: number | null;
  /** The d20 face that produced `initiative`, so the sheet can show the roll and the modifier
   *  apart. Null outside an encounter, and on a doc saved before this was recorded — a total
   *  restored from such a doc still stands, it just cannot be broken down. */
  initiativeRoll?: number | null;
  /** Running durations on conditions and buffs. */
  timers: Timer[];
  /** Consumables used up in play: item id → quantity consumed (phase 5). */
  consumed: Record<string, number>;
  /** Charges spent from charged items (wands): item id → charges used. */
  usedCharges: Record<string, number>;
  /** Declaring Power Attack: folds its penalty/bonus into every melee attack line. */
  powerAttack: boolean;
  /** Fighting with both weapons this full attack: applies two-weapon penalties to both hands. */
  twoWeapon: boolean;
  /** Also attacking with a manufactured weapon this round: makes every natural attack secondary
   *  (−5 to hit, ½ Str to damage), per the natural-attack rules. Optional — absent means "no". */
  naturalWithWeapon?: boolean;
  /** Actions spent so far this turn; reset at the start of each combat round. An absent key means
   *  that action is still available. Free actions and the 5-foot step are not budgeted — the rules
   *  cap them loosely enough that tracking them would be noise. */
  actionsUsed: Partial<Record<ActionType, boolean>>;
}

/** The three budgeted action types a turn hands out, one of each. */
export type ActionType = 'standard' | 'move' | 'swift';

export const emptyPlayState = (): PlayState => ({
  hpDamage: 0, tempHp: 0, nonlethal: 0, companions: {}, usedSlots: {}, conditions: [], usedPools: {},
  prepared: {}, castPrepared: {}, preparedBonus: {}, castBonus: {}, round: 0, initiative: null, initiativeRoll: null, timers: [],
  consumed: {}, usedCharges: {}, powerAttack: false, twoWeapon: false, actionsUsed: {},
});

/** Play state with defaults filled in — older saved docs predate the phase-4 fields. */
export const normalizePlayState = (p: PlayState | undefined): PlayState => ({ ...emptyPlayState(), ...p });

// ---------- Resolver outputs (the UI's entire diet) ----------

export interface BreakdownLine {
  label: string;
  value: number;
  /** The bonus type this line came from. Carried through so a renderer that has to sort a total
   *  into named columns — the official sheet's AC and save rows — can do it without parsing
   *  labels. Absent only on lines assembled outside `stack()`. */
  type?: BonusType;
}

export interface Stat {
  id: string;
  label: string;
  total: number;
  lines: BreakdownLine[];
  /** Conditional bonuses displayed adjacent to the stat, never in the total. Rendered strings,
   *  kept for the breakdown cards that have always shown them this way. */
  annotations: string[];
  /** The same conditional bonuses, structured — so a roll can offer them as toggles and add the
   *  ones that actually apply. A bonus "+2 against fear" is useless as prose when you are rolling
   *  a save against fear. */
  conditional: ConditionalBonus[];
}

/** A bonus that applies only in a named circumstance. Never in a stat's total; offered at the
 *  point a roll is made, where the player knows whether the circumstance holds. */
export interface ConditionalBonus {
  /** Source label, e.g. "Bless" or "Hardy (Dwarf)". */
  note: string;
  value: number;
  /** The circumstance, e.g. "against fear effects". */
  condition: string;
}

export type Severity = 'error' | 'warning' | 'info';

export interface Issue {
  severity: Severity;
  /** Step id for navigation. */
  step: string;
  /** Slot to highlight, when applicable. */
  slot?: string;
  message: string;
  /** Present on orphaned-decision issues: offering one-click clear in the panel. */
  clearSlot?: string;
}

export interface SlotOption {
  id: string;
  name: string;
  desc?: string;
  tags?: string[];
  legal: boolean;
  whyNot?: string;
  /** Decisions this option would orphan (legal, selectable, warning voice). */
  wouldInvalidate?: { slotLabel: string; decisionName: string }[];
  /** Persistent cautionary marker (e.g. "opposed school — double slot"). */
  caution?: string;
  meta?: Record<string, string | number>;
}

export interface ChoiceSlot {
  id: string;
  step: string;
  label: string;
  count: number;
  multi: boolean;
  selected: string[];
  options: SlotOption[];
  /** Display-only slots render without interaction (e.g. "all cantrips: automatic"). */
  auto?: boolean;
  /** Point-buy slots (eidolon evolutions): the total pool available and the points spent so far.
   *  When present, the UI shows "spent / budget points" and lets selection run up to the budget
   *  rather than a fixed pick count. Each option carries its cost in `meta.cost`. */
  pointBudget?: number;
  pointsSpent?: number;
}

/** One row of the class advancement table: what the character gains at a given level. */
export interface ProgressionRow {
  level: number;
  /** The class taken at this character level, and what class level it represents. */
  className?: string;
  classId?: string;
  classLevel?: number;
  /** Running totals at this character level (summed across classes, not one class's column). */
  bab: number;
  fort: number;
  ref: number;
  will: number;
  /** Class-feature names gained at this level. */
  features: string[];
  /** Feat-slot labels opened at this level (general + class bonus + racial). */
  featSlots: string[];
  /** The chosen ability increase at this level, if any (4/8/12/16/20). */
  abilityIncrease?: Ability;
  /** Hit points gained at this level (max die at 1; roll/average after). */
  hp: number;
}

/** One casting class's own progression. A multiclass caster has one block per casting class —
 *  there is no merged progression, so these are never summed. */
/** A spell a class cannot cast because its alignment is opposed to the caster's or their deity's. */
export interface OpposedSpell {
  /** The descriptor that clashes, for a short tag beside the spell's name. */
  alignment: 'chaotic' | 'evil' | 'good' | 'lawful';
  /** The whole reason: "evil spell, opposed to your alignment (NG)". */
  why: string;
}

/** An alignment whose spells a class cannot cast, and what it is opposed to: "your alignment (NG)". */
export interface OpposedAlignment {
  alignment: OpposedSpell['alignment'];
  to: string;
}

export interface CastingBlock {
  classId: string;
  className: string;
  kind: string;
  ability: Ability;
  /** The spell list this block draws from — the archetype-effective list, so an Unlettered Arcanist
   *  reads 'witch' rather than the arcanist's base 'arcane'. */
  list: string;
  casterLevel: number;
  /** Slots per day, indexed by spell level (index 0 = cantrips). */
  slots?: number[];
  /** Spontaneous casters only: spells known per spell level. */
  known?: number[];
  /** Set only when preparing and casting are counted separately (the arcanist): how many spells
   *  may be prepared per spell level, as opposed to how many castings `slots` allows. */
  preparedPerLevel?: number[];
  /** 10 + this class's casting-ability modifier; the per-spell DC adds the spell's level. */
  dcBase: number;
  /** The spells this class cannot cast because of their alignment, by spell id. Whether or not they
   *  are on its list; absent when there are none. */
  opposedSpells?: Record<string, OpposedSpell>;
  /** The alignments behind `opposedSpells`, for a spell whose alignment is settled when it is
   *  cast, by the creature it summons or the choice it offers: it can be cast, but not as one of these. Absent when there are none. */
  opposedAlignments?: OpposedAlignment[];
  /** Diminished Spellcasting (Kensai etc.): `slots` already reflect the −1/level. Flagged so the
   *  sheet can note it, since the reduced numbers alone don't explain themselves. */
  diminished?: boolean;
  /** Diminished spells known (Crossblooded): `known` already reflect the −1/level (cantrips too).
   *  Flagged so the sheet can note it. */
  diminishedKnown?: boolean;
  /** The one restricted bonus slot per spell level a cleric-with-domains or a specialist wizard
   *  gets (replacing the old +1-to-the-count approximation). Absent for everyone else. */
  bonusSlot?: {
    kind: 'domain' | 'school';
    /** Row label on the play tracker, e.g. "Domain" or "Evocation". */
    label: string;
    /** Domain slot: allowed spell ids at each spell level (index = spell level; index 0 unused).
     *  Only spells that exist in the catalogue are listed, so the picker can always offer them. */
    allowedByLevel?: string[][];
    /** Domain slot: spells it holds only as a spell of one of these alignments, by spell id. */
    onlyAligned?: Record<string, OpposedSpell['alignment'][]>;
    /** School slot: the specialty school name, used to filter the spellbook pool. */
    school?: string;
  };
}

/** A class resource with a per-day/points maximum (rage rounds, ki, channel, grit…). */
export interface ResourcePool {
  id: string;
  name: string;
  max: number;
  unit: 'rounds' | 'uses' | 'points';
}

/** A feat conferred automatically by the class (not a player choice), shown read-only in Feats. */
export interface GrantedFeat {
  level: number;
  featId: string;
  name: string;
  /** Extra qualifier, e.g. "deity's favored weapon" for warpriest Weapon Focus. */
  note?: string;
  /** Feats that take a parameter (Weapon Focus → which weapon) carry the choice here.
   *  `key` is the decision key under `feat-params`; `value` is the chosen option's id. */
  param?: { key: string; label: string; options: { id: string; name: string }[]; value: string | null };
  /** A grant that lets the player pick *which* feat (Power over Undead → Command Undead or Turn
   *  Undead). `value` is the chosen feat id, stored under `feat-params[key]`; until it is set,
   *  `featId` is empty and the grant contributes no feat. */
  choice?: { key: string; options: { id: string; name: string }[]; value: string | null };
}

/** One carried item, with what is left of it after play (phase 5). */
export interface InventoryItem {
  id: string;
  name: string;
  kind: 'weapon' | 'armor' | 'gear';
  /** Quantity bought on the build. */
  purchased: number;
  /** Quantity still on hand (purchased − consumed); never below 0. */
  qty: number;
  weightEach: number;
  /** Weight actually carried right now (qty × weightEach). */
  weight: number;
  consumable: boolean;
  /** Charged items (wands) only. */
  charges?: { max: number; remaining: number };
  /** Where it is worn/wielded, if it is. */
  equipped?: 'armor' | 'shield' | 'main' | 'off';
  /** Named special abilities on this item (display names). */
  properties?: string[];
  note?: string;
}

/** A ready-to-use attack line for a wielded/carried weapon (for the play sheet). */
export interface AttackLine {
  id: string;
  name: string;
  kind: 'melee' | 'ranged';
  /** Where the weapon sits: main hand, off hand, otherwise carried, a natural attack (no hand), or
   *  the character's own unarmed strike. */
  slot: 'main' | 'off' | 'carried' | 'natural' | 'unarmed';
  /** Present on the second line a throwable melee weapon produces (`thrown`), or on the unarmed
   *  strike's flurry line (`flurry`). The modes of one weapon share an `id`, so anything keying
   *  attack lines must include this. */
  mode?: 'thrown' | 'flurry';
  /** Iterative attack bonuses, highest first (e.g. [6, 1] = "+6/+1"). */
  bonuses: number[];
  /** Breakdown of the primary (highest) attack bonus. */
  attackLines: BreakdownLine[];
  /** Full damage string including the ability modifier, e.g. "1d8+4". */
  damage: string;
  /** Numeric contributions to the damage modifier (Str-based). */
  damageLines: BreakdownLine[];
  crit: string;
  dmgType: string;
  range?: number;
  /** "+1" / "mwk" when the weapon is magical or masterwork; empty otherwise. */
  qualityLabel?: string;
  /** Named special abilities on this weapon (display names), e.g. ["Flaming", "Keen"]. */
  properties?: string[];
  /** A running effect's enhancement bonus that is raising these numbers right now, e.g.
   *  "+4 scabbard of vigor". Absent when the weapon's own bonus is as high. */
  lentEnhancement?: string;
  /** The weapon's own enhancement bonus to damage, 0 for an ordinary or masterwork one: what a lent
   *  bonus has to beat. Present only on what counts as a weapon for a spell like magic weapon, so
   *  not on natural attacks, nor on unarmed strikes other than a monk's or brawler's. */
  ownEnhancement?: number;
  /** What keen edge would do for this weapon: double its threat range, or nothing because keen or
   *  Improved Critical already has. Absent when it cannot be cast on it at all, being "only on
   *  piercing or slashing weapons" and never on a natural one. */
  keenEdge?: 'doubles' | 'no gain';
  /** The running effect doubling its threat range right now ("keen edge"). Absent when the weapon's
   *  own range is already doubled. */
  lentKeen?: string;
  /** Rules caveats not folded into the numbers (thrown, two-handed Str, TWF penalties…). */
  notes: string[];
}

/** A worn item's daily power, ready to use from the play mat. */
export type WornActivation = WornWeaponPower | WornSpellPower | WornRecallPower;

interface WornPowerBase {
  /** The key its uses are tracked under in `play.usedPools`, so Rest restores them. One per item
   *  worn, so two scabbards each have their own. */
  poolId: string;
  /** Uses a day, or rounds a day for a power that is switched on and off. */
  perDay: number;
}

/** A bonus lent to a weapon (scabbard of vigor): which weapons it can go on, and what each could be
 *  given. Using it is `activateWornItem` in `worn-items.ts`. */
export interface WornWeaponPower extends WornPowerBase {
  kind: 'weapon';
  /** The melee weapons the character has, in-hand ones first. */
  weapons: {
    id: string;
    name: string;
    /** `gains` is false when the weapon's own enhancement bonus is already as high, so using it
     *  would spend the day's use on nothing. */
    choices: { bonus: number; rounds: number; gains: boolean }[];
  }[];
}

/** A spell the item puts on its wearer (boots of speed, bracers of falcon's aim). Using it is
 *  `startWornSpell` in `worn-items.ts`. */
export interface WornSpellPower extends WornPowerBase {
  kind: 'spell';
  spellId: string;
  spellName: string;
  casterLevel: number;
  action: 'free' | 'standard';
  duration: { unit: 'uses'; rounds: number } | { unit: 'rounds' };
  /** The timer it is running on right now, for a power that can be switched off again. */
  runningId?: string;
  /** For a spell cast on a weapon: the character's weapons the item can hold. `gains` is false when
   *  the spell would do nothing for it. */
  weapons?: { id: string; name: string; gains: boolean }[];
}

/** Prepares a spent spell again (pearl of power). Using it is `recallSpell` in `worn-items.ts`. */
export interface WornRecallPower extends WornPowerBase {
  kind: 'recall';
  /** What it could bring back right now: spells cast today, of a level it still works for. */
  spells: RecallableSpell[];
}

/** One spell that was prepared and cast today, and the slot it was in. */
export interface RecallableSpell {
  id: string;
  name: string;
  /** The level it counts as: that of the slot it needs, so metamagic raises it. */
  level: number;
  classId: string;
  className: string;
  slotLevel: number;
  /** Its place among the prepared slots of that level, or the domain/school bonus slot. */
  slot: number | 'bonus';
}

/** One natural-attack line on a companion, already carrying the size and primary/secondary math. */
export interface CompanionAttackLine {
  /** Printed name including the count, e.g. "bite" or "2 claws". */
  name: string;
  /** Attack bonus for the line (companions get no iteratives — natural attacks never do). */
  bonus: number;
  /** Full damage string including the Strength contribution, e.g. "1d6+3". */
  damage: string;
  /** Riders and caveats: "plus trip", "secondary", "1½× Str (sole attack)". */
  notes: string[];
}

/** A resolved companion creature — an animal companion, an eidolon, or a familiar. Structurally a
 *  miniature `Sheet`: everything the table renders, already computed, with no rules math left for
 *  the UI. Kept as its own type rather than a real `Sheet` because a companion has no equipment,
 *  spells, feats-by-name or skills-by-rank — padding it out to a `Sheet` would be mostly nulls. */
export interface CompanionBlock {
  /** The choice slot this companion came from, so the UI can link back to its picker. */
  slotId: string;
  kind: 'animal' | 'eidolon' | 'familiar';
  /** Card heading from the granting class ("Animal Companion", "Eidolon", "Mount"). */
  label: string;
  /** The creature's name ("Wolf", "Biped", "Raven"). */
  name: string;
  /** Which class grants it, for a multiclass character's card. */
  className: string;
  /** Effective companion level driving the advancement table (the ranger's is his level − 3). */
  level: number;
  hd: number;
  /** Hit-die size the HP average came from (d8 animal, d10 outsider). Absent for familiars,
   *  whose hit points are simply half their master's. */
  hitDie?: number;
  size: string;
  abilities: Record<Ability, number>;
  mods: Record<Ability, number>;
  hp: number;
  ac: number;
  touch: number;
  flatFooted: number;
  naturalArmor: number;
  fort: number;
  ref: number;
  will: number;
  bab: number;
  cmb: number;
  cmd: number;
  speed: Sheet['speed'];
  attacks: CompanionAttackLine[];
  /** Skill ranks the companion has to spend (the table's Skills column). */
  skillRanks: number;
  /** Number of feats the companion has (the table's Feats column). */
  feats: number;
  /** Animal companions only: bonus tricks known. */
  tricks?: number;
  /** Familiars only: the Intelligence the familiar table sets outright. */
  intelligence?: number;
  /** Special abilities gained from the advancement table so far (link, evasion, devotion…). */
  special: string[];
  senses: string[];
  /** Ability-score increases the table has granted but nobody has assigned yet (+1 each). */
  pendingAbilityIncreases: number;
  /** Eidolons only: the evolution point-buy status and the cap on natural attacks. */
  evolutions?: { budget: number; spent: number; maxAttacks: number; attackCount: number; free: string[]; taken: string[] };
  /** True when the character *is* this creature rather than standing beside it (the Synthesist's
   *  fused eidolon): its physical ability scores, natural armour and hit points have already been
   *  folded into the character's own stats, and `hp` here is the character's temporary hit points. */
  fused?: boolean;
  /** Conditions active on the creature, whose numeric effects are already in the numbers above.
   *  Absent when it has none. */
  conditions?: string[];
  /** Initiative modifier. A companion rolls its own initiative and acts on its own count. */
  init: number;
  /** Rules caveats not folded into the numbers. */
  notes: string[];
}

export interface Sheet {
  level: number;
  stats: Record<string, Stat>;
  /** Ordered skill rows for the skills step / sheet. */
  skillIds: string[];
  classSkillIds: string[];
  acpSkillIds: string[];
  /** The ability each skill actually keys off — the catalogue's, unless a trait swapped it
   *  (Bruising Intellect puts Intimidate on Int). Renderers read this, not the catalogue. */
  skillAbility: Record<string, Ability>;
  skillRanksTotal: number;
  skillRanksSpent: number;
  /** The race's alternative favored-class bonus, when the character has taken it at least once.
   *  Surfaced and counted (not folded into a stat); `whole` is the completed benefits (`count`
   *  divided by `fraction`, floored, for +1/N bonuses). */
  favoredClassAlt?: { className: string; desc: string; count: number; fraction?: number; whole: number };
  gold: number;
  /** `heavy` is the maximum load; the three lifting figures are derived from it by the
   *  published multipliers (over head ×1, off the ground ×2, drag or push ×5). */
  load: {
    current: number; light: number; medium: number; heavy: number; label: string;
    liftOverHead: number; liftOffGround: number; dragPush: number;
  };
  /** Effective land speed plus any special movement modes (feet). `reducedFrom` is the
   *  unencumbered land speed when armor/load has slowed it. Display only in phase 1. */
  speed: { base: number; reducedFrom?: number; fly?: number; swim?: number; climb?: number; burrow?: number };
  /** Spell-save-DC bonuses that apply to one school only (Spell Focus). The base DC is the
   *  `spell:dc` stat; these are listed separately because they are conditional on the school. */
  spellFocus: { school: string; bonus: number }[];
  /** One block per casting class — a multiclass caster progresses in each separately. This is
   *  the authoritative list; the fields below describe only the primary casting class. */
  casting: CastingBlock[];
  /** Caster level and spell slots per day (index = spell level), for the primary casting class. */
  casterLevel?: number;
  spellSlots?: number[];
  /** Known-spell counts per spell level for spontaneous casters (index = spell level). */
  spellsKnown?: number[];
  /** Per-level advancement table for the Advancement view and sheet. */
  progression: ProgressionRow[];
  /** Class resource pools with computed maxima (for the play sheet). */
  pools: ResourcePool[];
  /** Per-weapon attack lines for wielded/carried weapons (for the play sheet). */
  attacks: AttackLine[];
  /** Feats granted automatically by the class up to this level (read-only in Feats). */
  grantedFeats: GrantedFeat[];
  /** All active feat ids (selected + granted), so the play sheet can offer feat-gated tools like
   *  metamagic without re-deriving the feat set. */
  feats: string[];
  /** Carried items with play-time quantities/charges; `load` is computed from these. */
  inventory: InventoryItem[];
  /** Which declared combat options this character can actually use, so the UI never has to ask
   *  the rules. Power Attack needs the feat; two-weapon fighting needs a weapon in each hand. */
  combatOptions: { canPowerAttack: boolean; canTwoWeapon: boolean };
  /** Damage reduction and energy resistance in force, from race, class and running buffs. */
  defenses: Defenses;
  /** Worn magic items. `active` false means a full body slot is suppressing it. `activation` is
   *  present on the ones with a power to use at the table. */
  worn: { id: string; name: string; slot: string; cost: number; desc: string; active: boolean; activation?: WornActivation }[];
  /** Special senses (darkvision, low-light, scent…) surfaced on the mat as badges. */
  senses: string[];
  /** Innate spell-like abilities. A per-day `uses` is tracked via `play.usedPools[id]`, so it
   *  clears on Rest like any daily resource; 'at-will' abilities carry no count. */
  spellLikeAbilities: SpellLikeAbility[];
  /** A warpriest's chosen blessings and the one daily pool they draw on. Absent for anyone without
   *  the feature (a Divine Commander trades it away) or who has not picked a blessing yet. */
  blessings?: BlessingsBlock;
  /** Resolved companion creatures (animal companion, eidolon, familiar, mount). Empty for the
   *  character who has none, which is most of them. */
  companions: CompanionBlock[];
  summaryLine: string; // "LN Human Fighter 1"
}

export interface SpellLikeAbility {
  /** Stable id used as the pool key for tracking daily uses (`sla:<trait>:<slug>`). */
  id: string;
  name: string;
  uses: number | 'at-will';
  note?: string;
  /** Where it comes from, for the mat ("Gnome", "Tiefling"). */
  source: string;
  /** Caster level for the SLA — a racial spell-like ability uses the creature's HD (character level). */
  casterLevel: number;
  /** The catalog spell id when the SLA names a spell we have, so the mat can show its details. */
  spellId?: string;
  /** Save DC (10 + spell level + Charisma) when the named spell allows a save; absent for spells that
   *  force no save (daylight, alter self…) or that aren't in the catalog. */
  saveDc?: number;
}

/** Warpriest blessings (Advanced Class Guide) for the play mat. Every call on any blessing, minor or
 *  major, spends one use from a single daily pool, so the mat tracks one pool, not one per power. */
export interface BlessingsBlock {
  /** The `sheet.pools` entry the powers spend from. Its uses live in `play.usedPools[poolId]`, so
   *  Rest restores them like any other daily resource. */
  poolId: string;
  /** 3 + ½ warpriest level, shared by every blessing and both of its powers (13 at 20th). */
  perDay: number;
  /** 10 + ½ warpriest level + Wisdom modifier, for the powers that allow a save. */
  saveDc: number;
  /** The warpriest level the blessings run at. For a multiclass character this is the warpriest
   *  class level, not the character level. */
  classLevel: number;
  /** Major powers open at 10th warpriest level. Below it the mat still shows them, as to come. */
  majorAt: number;
  majorReady: boolean;
  blessings: { id: string; name: string; minor: string; major: string }[];
}

export interface Resolution {
  sheet: Sheet;
  slots: ChoiceSlot[];
  issues: Issue[];
  /** Steps in display order, derived from emitted slots. */
  steps: string[];
}

export const abilityMod = (score: number): number => Math.floor((score - 10) / 2);

/** Ability scores after the unconditional ability-score effects — a Fatigued creature's −2 Strength
 *  and Dexterity, a bear's endurance +4 Constitution. Applied before any modifier is derived, so the
 *  change reaches every number that leans on it.
 *
 *  Floored at 1: "penalties cannot decrease your ability score to less than 1", so an exhausted
 *  Strength-3 familiar is at Strength 1 with a −5 modifier, not at −3 with a −7. */
export function abilitiesWithEffects(
  base: Record<Ability, number>, effects: readonly Effect[],
): Record<Ability, number> {
  const out = { ...base };
  for (const e of effects) {
    if (e.condition || !e.target.startsWith('ability:')) continue;
    const ab = e.target.slice('ability:'.length);
    if (ab in out) out[ab as Ability] += e.value;
  }
  for (const ab of ABILITIES) out[ab] = Math.max(1, out[ab]);
  return out;
}

export const fmtMod = (v: number): string => (v >= 0 ? `+${v}` : `−${Math.abs(v)}`);

/** Land speed under medium/heavy armour or load: a third off, rounded down to a 5-foot step
 *  (30 → 20, 20 → 15). Exported because the Equipment step previews it before anything is
 *  equipped, and a second copy of the formula in the view is a second copy of the rule. */
export const armorSlowedSpeed = (base: number): number => base - Math.floor(base / 3 / 5) * 5;

/** Non-land movement modes, e.g. "fly 60 ft, swim 30 ft" (empty if none). */
export const speedExtra = (s: Sheet['speed']): string => {
  const p: string[] = [];
  if (s.fly) p.push(`fly ${s.fly} ft`);
  if (s.swim) p.push(`swim ${s.swim} ft`);
  if (s.climb) p.push(`climb ${s.climb} ft`);
  if (s.burrow) p.push(`burrow ${s.burrow} ft`);
  return p.join(', ');
};

/** "30 ft", "20 ft (30 base) · swim 30 ft", etc. Includes the pre-reduction base when slowed. */
export const speedLabel = (s: Sheet['speed']): string => {
  const parts = [s.reducedFrom ? `${s.base} ft (${s.reducedFrom} base)` : `${s.base} ft`];
  const extra = speedExtra(s);
  if (extra) parts.push(extra);
  return parts.join(' · ');
};
