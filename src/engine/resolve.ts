import * as C from '../content/index';
import type {
  Ability, Alignment, BonusType, CharacterDoc, ChoiceSlot, CompanionPlayState, Effect, Issue,
  Resolution, Sheet, SlotOption, Stat,
} from './types';
import { armorSlowedSpeed } from './types';
import type { AttackLine, BlessingsBlock, BreakdownLine, CastingBlock, CompanionBlock, ConditionalBonus, DamageReduction, Defenses, EnergyAbsorption, EnergyResistance, GrantedFeat, InventoryItem, PlayState, ProgressionRow, RecallableSpell, ResourcePool, SpellLikeAbility } from './types';
import { resolveCompanion, type CompanionContext } from './companion';
import { ABILITIES, abilityMod, abilitiesWithEffects } from './types';
import { evalPredicate, explainFailure, type PredicateCtx } from './predicates';
import { opposedAlignments, opposedSpell } from './spell-alignment';
import { stack, type Contribution } from './stack';
import {
  armorCheckPenaltyReduction, armorQualityBonus, compositeBowEffect, qualityCost, qualityPrefix,
  qualityProblem, strRating, strRatingCost,
  weaponQualityBonus, type ItemQuality, type PropertyPrice,
} from './items';
import {
  saveBase, fixedHpPerLevel, generalFeatLevels, abilityIncreaseLevels,
  casterLevel, spellSlotsPerDay, spellsKnownPerLevel, startingWealth, sumBab, sumSave, spellsPreparedPerLevel, type SpellTable,
} from './progression';
import { powerAttackAmounts, strengthDamage, weaponDamageForSize, twoWeaponPenalties, offHandAttackBonuses, naturalAttackDamageDie, naturalStrMultiplier, naturalAttackPenalty, naturalPowerAttackScale, type PowerAttackScale, type NaturalAttackContext } from './combat';

/** The AC bonus types that also count towards CMD: "a creature can also add any circumstance,
 *  deflection, dodge, insight, luck, morale, profane, and sacred bonuses to AC to its CMD" (profane
 *  is not a bonus type this model uses). Armour, shield and natural armour do not carry over, and
 *  neither does anything outside the published list. Penalties are handled separately — "any
 *  penalties to a creature's AC also apply to its CMD" — so they are not listed here. */
const CMD_AC_TYPES: ReadonlySet<BonusType> = new Set([
  'circumstance', 'deflection', 'dodge', 'insight', 'luck', 'morale', 'sacred',
]);

/** The bonus types a touch attack ignores: the armour, shield and natural-armour bonuses, plus the
 *  enhancement bonus that improves an armour or shield (the only source of an enhancement bonus to
 *  AC). Everything else — dodge, deflection, size, Dexterity, and every penalty — still counts. */
export const TOUCH_AC_EXCLUDED: ReadonlySet<BonusType> = new Set(['armor', 'shield', 'natural-armor', 'enhancement']);

const POINT_BUY_COST: Record<number, number> = {
  7: -4, 8: -2, 9: -1, 10: 0, 11: 1, 12: 2, 13: 3, 14: 5, 15: 7, 16: 10, 17: 13, 18: 17,
};
const POINT_BUY_TOTAL: Record<string, number> = { pb15: 15, pb20: 20, pb25: 25 };

/** The class's verified slot/known table, if one is encoded. Classes without a `table` (arcanist,
 *  vampire-hunter) show no slot numbers rather than guessed ones. */
function spellTableFor(sc: C.SpellcastingDef): SpellTable | undefined {
  return sc.table;
}

const ORDINALS = ['0th', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];
const ordinal = (n: number): string => ORDINALS[n] ?? `${n}th`;
const spellLevelLabel = (L: number): string => (L === 0 ? 'Cantrips' : `${ordinal(L)}-level spells`);

/** A friendly display name for any content id (for whyNot messages). */
function displayName(id: string): string {
  return (
    C.featById.get(id)?.name ??
    C.raceById.get(id)?.name ??
    C.classById.get(id)?.name ??
    C.skillById.get(id)?.name ??
    id
  );
}

/** A favored-class reward at one level: +1 HP, +1 skill rank, or the race's alternative bonus. */
type FcbChoice = 'hp' | 'skill' | 'alt';

interface Decisions {
  raceId: string | null;
  altTraits: string[];
  heritage: string | null;
  abilityBase: Record<Ability, number>;
  floatingBonus: Ability[]; // human/half-elf/half-orc +2 targets
  alignment: Alignment | null;
  deityId: string | null;
  classId: string | null;
  archetype: string | null; // archetype id for the (primary) class, if any
  /** The class taken at each character level (index 0 = level 1). Entries may be absent, in
   *  which case that level falls back to `classId` — so single-class documents store nothing. */
  classLevels: (string | null)[];
  favoredClass: string | null;
  fcbChoice: FcbChoice | null; // overall default for levels without a per-level pick
  fcbByLevel: Record<number, FcbChoice>;
  classChoices: Record<string, string[]>; // slotSuffix -> selected ids
  feats: Record<string, string | null>; // slotKey -> featId
  featParams: Record<string, string>; // param key -> chosen value (weapon/skill/school, or a feat choice)
  traits: string[];
  drawback: string | null;
  /** traitId -> chosen skill id, for traits that let the player pick a skill (Criminal, Influence). */
  traitParams: Record<string, string>;
  skillRanks: Record<string, number>;
  /** Treasure gained (or lost) after the build, once the character has been played. Held apart
   *  from the wealth-by-level baseline so raising the level still recomputes that baseline. */
  bonusGold: number;
  languages: string[];
  spellPicks: Record<number, string[]>; // spell level -> chosen spell ids
  hpRolls: Record<number, number>; // level -> hp gained (levels >= 2)
  abilityIncreases: Record<number, Ability>; // level (4/8/12/16/20) -> chosen ability
}

function readDecisions(doc: CharacterDoc): Decisions {
  const d = doc.decisions;
  const get = <T,>(k: string, fallback: T): T => (d[k] === undefined ? fallback : (d[k] as T));
  const base = get<Record<Ability, number>>('ability-base', { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 });
  return {
    raceId: get<string | null>('race', null),
    altTraits: get<string[]>('alt-traits', []),
    heritage: get<string | null>('heritage', null),
    abilityBase: base,
    floatingBonus: get<Ability[]>('floating-bonus', []),
    alignment: get<Alignment | null>('alignment', null),
    deityId: get<string | null>('deity', null),
    classId: get<string | null>('class', null),
    archetype: get<string | null>('archetype', null),
    classLevels: get<(string | null)[]>('class-levels', []),
    favoredClass: get<string | null>('favored-class', null),
    fcbChoice: get<FcbChoice | null>('fcb', null),
    fcbByLevel: get<Record<number, FcbChoice>>('fcb-by-level', {}),
    classChoices: get<Record<string, string[]>>('class-choices', {}),
    feats: get<Record<string, string | null>>('feats', {}),
    featParams: get<Record<string, string>>('feat-params', {}),
    traits: get<string[]>('traits', []),
    drawback: get<string | null>('drawback', null),
    traitParams: get<Record<string, string>>('trait-params', {}),
    skillRanks: get<Record<string, number>>('skill-ranks', {}),
    // A hand-typed field, so a stray value must not poison the gold figure downstream.
    bonusGold: (() => { const n = Number(get<number>('bonus-gold', 0)); return Number.isFinite(n) ? n : 0; })(),
    languages: get<string[]>('languages', []),
    // Per spell level. Legacy value was a flat array of 1st-level picks — migrate to { 1: [...] }.
    spellPicks: (() => {
      const raw = d['spell-picks'];
      if (Array.isArray(raw)) return { 1: raw as string[] };
      return (raw as Record<number, string[]>) ?? {};
    })(),
    hpRolls: get<Record<number, number>>('hp-rolls', {}),
    abilityIncreases: get<Record<number, Ability>>('ability-increases', {}),
  };
}

/** Standard traits still active after alternate-trait replacements. */
/** Damage reduction and energy resistance in force, from race, class levels and running buffs.
 *  None of these are stat bonuses — they subtract from damage arriving rather than adding to a
 *  roll — so they are gathered separately from the effect pipeline. */
function gatherDefenses(dec: Decisions, classes: ClassEntry[], play: PlayState | undefined): Defenses {
  const dr: DamageReduction[] = [];
  const resistances: EnergyResistance[] = [];
  const absorb: EnergyAbsorption[] = [];

  const { standard, alternates } = activeRacialTraits(dec);
  for (const t of [...standard, ...alternates]) {
    for (const r of t.energyResistance ?? []) resistances.push({ ...r, note: t.name });
  }

  for (const c of classes) {
    let prog = C.CLASS_PROGRESSION[c.klass.id]?.damageReduction;
    // An archetype on this class may remove (`null`) or override the class DR — the DR is a numeric
    // progression, not a feature, so this is the only way to reflect e.g. Steelblood's Blood Deflection.
    if (c.klass.id === dec.classId && dec.archetype) {
      const arch = C.classById.get(c.klass.id)?.archetypes?.find((a) => a.id === dec.archetype);
      if (arch && 'damageReduction' in arch) prog = arch.damageReduction ?? undefined;
    }
    if (!prog) continue;
    // The amount is how many of the listed levels this class has reached: DR 1 at the first,
    // rising by 1 at each one after.
    const amount = prog.levels.filter((l) => l <= c.levels).length;
    if (amount > 0) dr.push({ amount, bypass: prog.bypass, note: `${c.klass.name} ${c.levels}` });
  }

  for (const t of play?.timers ?? []) {
    for (const d of t.dr ?? []) dr.push(d);
    for (const r of t.resistances ?? []) resistances.push(r);
    // A protection-from-energy pool with charge left; `timerId` links it back for depletion.
    if (t.absorb && t.absorb.remaining > 0) {
      absorb.push({ type: t.absorb.type, remaining: t.absorb.remaining, note: labelBase(t.label), timerId: t.id });
    }
  }
  return { dr, resistances, absorb };
}

/** The spell name from a timer label — "Protection from Energy (Fire, CL 6)" → "Protection from
 *  Energy (Fire)" — for a defenses readout that names the ward without the caster-level noise. */
function labelBase(label: string): string {
  return label.replace(/, CL \d+\)/, ')');
}

/** Special senses and innate spell-like abilities from the character's active racial traits,
 *  collected for the play mat's reminder card. SLA ids are stable so daily uses can be tracked. */
/** Caster level, catalog link, and save DC for a spell-like ability. A racial SLA is cast at the
 *  creature's HD (character level); its save DC, when the named spell allows a save, is 10 + the
 *  spell's level + Charisma (the ability racial SLAs use). Spells not in the catalog get only the
 *  caster level. Apostrophes are stripped so "Bear's Endurance" finds `bears-endurance`. */
function slaExtras(name: string, level: number, chaMod: number): Pick<SpellLikeAbility, 'casterLevel' | 'spellId' | 'saveDc'> {
  const slug = name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const spell = C.spellById.get(slug);
  const out: Pick<SpellLikeAbility, 'casterLevel' | 'spellId' | 'saveDc'> = { casterLevel: Math.max(1, level) };
  if (spell) {
    out.spellId = spell.id;
    if (spell.save && !/^\s*none\b/i.test(spell.save)) out.saveDc = 10 + spell.level + chaMod;
  }
  return out;
}

function gatherInnate(dec: Decisions, level: number, chaMod: number): { senses: string[]; spellLikeAbilities: SpellLikeAbility[] } {
  const { standard, alternates } = activeRacialTraits(dec);
  const source = (dec.raceId ? C.raceById.get(dec.raceId)?.name : '') ?? '';
  const senses: string[] = [];
  const spellLikeAbilities: SpellLikeAbility[] = [];
  for (const t of [...standard, ...alternates]) {
    for (const s of t.senses ?? []) if (!senses.includes(s)) senses.push(s);
    for (const sla of t.spellLikeAbilities ?? []) {
      const slug = sla.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      spellLikeAbilities.push({ id: `sla:${t.id}:${slug}`, name: sla.name, uses: sla.uses, ...(sla.note ? { note: sla.note } : {}), source, ...slaExtras(sla.name, level, chaMod) });
    }
  }
  // A variant heritage's SLA replaces the race's default (whose trait was suppressed above).
  const heritage = chosenHeritage(dec);
  if (heritage) {
    const sla = heritage.spellLikeAbility;
    const slug = sla.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    spellLikeAbilities.push({ id: `sla:heritage:${slug}`, name: sla.name, uses: sla.uses, ...(sla.note ? { note: sla.note } : {}), source, ...slaExtras(sla.name, level, chaMod) });
  }
  return { senses, spellLikeAbilities };
}

/** The warpriest level at which every blessing's major power opens. */
const BLESSING_MAJOR_LEVEL = 10;

/** Warpriest blessings for the play mat. A warpriest calls on his blessings 3 + ½ his warpriest
 *  level times a day "in any combination", so one pool covers every blessing and both of its
 *  powers. The save DC is 10 + ½ warpriest level + Wisdom modifier, and the major power arrives at
 *  10th level. All three count warpriest levels only, so a multiclass character uses that class's
 *  level, not the character's.
 *
 *  Read off the *effective* class's blessing pick: a Divine Commander has none, so a blessing chosen
 *  before taking the archetype grants nothing, and a Forgepriest's single pick caps a stale second
 *  one. A blessing the deity does not grant still shows — the builder warns about it, and taking it
 *  anyway is the player's (and GM's) call. */
function gatherBlessings(classes: ClassEntry[], dec: Decisions, wisMod: number): BlessingsBlock | undefined {
  for (const entry of classes) {
    const choice = (entry.klass.choices ?? []).find((ch) => ch.kind === 'warpriest-blessings');
    if (!choice) continue;
    const blessings = (dec.classChoices[choice.id] ?? [])
      .slice(0, choice.count)
      .map((id) => C.blessingById.get(id))
      .filter((b): b is C.BlessingDef => Boolean(b))
      .map((b) => ({ id: b.id, name: b.name, minor: b.minor, major: b.major }));
    if (!blessings.length) return undefined;
    const half = Math.floor(entry.levels / 2);
    return {
      poolId: 'blessings',
      perDay: 3 + half,
      saveDc: 10 + half + wisMod,
      classLevel: entry.levels,
      majorAt: BLESSING_MAJOR_LEVEL,
      majorReady: entry.levels >= BLESSING_MAJOR_LEVEL,
      blessings,
    };
  }
  return undefined;
}

function activeRacialTraits(dec: Decisions): { standard: C.RacialTraitDef[]; alternates: C.AltTraitDef[] } {
  const race = dec.raceId ? C.raceById.get(dec.raceId) : undefined;
  if (!race) return { standard: [], alternates: [] };
  const chosenAlts = race.altTraits.filter((a) => dec.altTraits.includes(a.id));
  const replaced = new Set<string>(chosenAlts.flatMap((a) => a.replaces));
  // A chosen variant heritage supersedes the race's default Skilled + spell-like-ability traits.
  if (chosenHeritage(dec)) for (const id of race.heritageReplaces ?? []) replaced.add(id);
  const standard = race.traits.filter((t) => !replaced.has(t.id));
  return { standard, alternates: chosenAlts };
}

/** The variant heritage chosen for the current race, if any (aasimar/tiefling). */
function chosenHeritage(dec: Decisions): C.HeritageDef | undefined {
  const race = dec.raceId ? C.raceById.get(dec.raceId) : undefined;
  if (!race || !dec.heritage) return undefined;
  return race.heritages?.find((h) => h.id === dec.heritage);
}

/** How many floating +2 bonuses the race/trait config currently grants (Dual Talent → 2). */
function floatingCap(dec: Decisions): number {
  return dec.altTraits.includes('human-dual-talent') ? 2 : 1;
}

/** The floating ability picks actually applied — capped to the allowed count. Any excess
 *  (e.g. left over after dropping Dual Talent) is suspended, like an orphaned feat, and
 *  surfaced as a validation Issue rather than silently boosting a stat. */
function appliedFloating(dec: Decisions): Ability[] {
  return dec.floatingBonus.slice(-floatingCap(dec));
}

/** Ability scores after race + floating bonus + the +1 level-up increases gained at or below
 *  `uptoLevel` (default: all of them). The level cap lets skill ranks use the Int mod as of
 *  each level, matching how PF1e assigns ranks at level-up. */
function finalAbilities(dec: Decisions, uptoLevel = Infinity): Record<Ability, number> {
  const race = dec.raceId ? C.raceById.get(dec.raceId) : undefined;
  const out = { ...dec.abilityBase };
  const heritage = chosenHeritage(dec);
  if (race) {
    if (heritage) {
      // A variant heritage replaces the race's default ability spread entirely.
      for (const ab of ABILITIES) out[ab] += heritage.abilityMods[ab] ?? 0;
    } else if (race.abilityMods === 'choice') {
      for (const ab of appliedFloating(dec)) out[ab] += 2;
    } else {
      for (const ab of ABILITIES) out[ab] += race.abilityMods[ab] ?? 0;
    }
  }
  for (const [lvl, ab] of Object.entries(dec.abilityIncreases)) {
    if (Number(lvl) <= uptoLevel) out[ab] += 1;
  }
  return out;
}

/** Normalized class features gained at or below `level` (uses per-level `features`, else the
 *  progression). Includes source-dependent
 *  abilities fixed by an earlier choice (sorcerer bloodline, cavalier order). */
/** The class as modified by the character's archetype (if any belongs to this class): features
 *  swapped, weapon/armor proficiency and spellcasting altered. Applied once, at classBreakdown time
 *  and to the primary class, so every downstream consumer sees the effective class. A class with no
 *  matching archetype is returned unchanged (the common case, so no needless object churn). */
function effectiveClass(klass: C.ClassDef, dec: Decisions): C.ClassDef {
  const arch = dec.archetype ? klass.archetypes?.find((a) => a.id === dec.archetype) : undefined;
  if (!arch) return klass;
  const baseFeatures = klass.features ?? [];
  const replaced = new Set(arch.replaces);
  const features = [...baseFeatures.filter((f) => !replaced.has(f.id)), ...arch.grants];
  let proficiencies = klass.proficiencies;
  if (arch.proficiencies) {
    const apply = <T,>(base: readonly T[], mod?: { add?: T[]; remove?: T[] }): T[] => {
      let out = base.filter((x) => !mod?.remove?.includes(x));
      for (const x of mod?.add ?? []) if (!out.includes(x)) out = [...out, x];
      return out;
    };
    proficiencies = {
      weapons: apply(klass.proficiencies.weapons, arch.proficiencies.weapons),
      armor: apply(klass.proficiencies.armor, arch.proficiencies.armor),
    };
  }
  // omit → keep the class's; null → remove casting; a def → replace it.
  let spellcasting = arch.spellcasting === undefined ? klass.spellcasting : (arch.spellcasting ?? undefined);
  // Partial-casting tweaks (Diminished Spellcasting, casting-stat/list change) layer onto whatever
  // casting survives above — a no-op when casting was removed, since there is nothing to modify.
  if (spellcasting && arch.spellcastingMod) {
    const m = arch.spellcastingMod;
    spellcasting = {
      ...spellcasting,
      ...(m.ability ? { ability: m.ability } : {}),
      ...(m.list ? { list: m.list } : {}),
      ...(m.diminished ? { diminished: true } : {}),
      ...(m.diminishedKnown ? { diminishedKnown: true } : {}),
    };
  }
  // Choice slots (subsystem picks + structural picks): drop removed ids, append added ones.
  let choices = klass.choices;
  if (arch.choices) {
    const removed = new Set(arch.choices.remove ?? []);
    choices = [...(klass.choices ?? []).filter((c) => !removed.has(c.id)), ...(arch.choices.add ?? [])];
  }
  // Class-skill list: drop removed skills, append added ones (no duplicates).
  let classSkills = klass.classSkills;
  if (arch.classSkills) {
    const removed = new Set(arch.classSkills.remove ?? []);
    const kept = klass.classSkills.filter((s) => !removed.has(s));
    classSkills = [...kept, ...(arch.classSkills.add ?? []).filter((s) => !kept.includes(s))];
  }
  // Bonus-feat slots: drop removed levels, add new ones. Empty ⇒ no bonus-feat line at all.
  let bonusFeats = klass.bonusFeats;
  if (arch.bonusFeatSlots) {
    const removed = new Set(arch.bonusFeatSlots.remove ?? []);
    const levels = [...new Set([
      ...(klass.bonusFeats?.levels ?? []).filter((l) => !removed.has(l)),
      ...(arch.bonusFeatSlots.add ?? []),
    ])].sort((a, b) => a - b);
    bonusFeats = levels.length ? { ...(klass.bonusFeats ?? {}), levels } : undefined;
  }
  // `alignment: null` lifts the restriction outright, so a plain `??` would wrongly fall back to
  // the class's own — the key's presence is what matters, not its truthiness.
  const alignment = 'alignment' in arch ? (arch.alignment ?? undefined) : klass.alignment;
  const companions = arch.companions ?? klass.companions;
  return { ...klass, features, proficiencies, spellcasting, choices, classSkills, bonusFeats, alignment, companions };
}

function classFeaturesUpTo(klass: C.ClassDef | undefined, level: number, dec?: Decisions): C.LeveledFeatureDef[] {
  if (!klass) return [];
  // `klass` is already the archetype-effective class (see effectiveClass / classBreakdown).
  const src: C.LeveledFeatureDef[] = klass.features ?? [];
  // Source powers belong to the class that chose the source, so a second class in a multiclass
  // must not list them again (or re-apply a level-scaled effect at its own level).
  const extra = dec && klass.id === dec.classId ? sourceFeatures(dec, level) : [];
  return [...src, ...extra].filter((f) => f.level <= level).sort((a, b) => a.level - b.level);
}

/** Per-level abilities fixed by a chosen source (bloodline/order) — injected into the progression.
 *  An archetype may suppress some of these (e.g. the Tattooed Sorcerer drops the 1st/9th bloodline
 *  powers) via `suppressSourcePowers`, matched by the exact source prefix and level. */
function sourceFeatures(dec: Decisions, classLevel: number): C.LeveledFeatureDef[] {
  const arch = dec.archetype && dec.classId
    ? C.classById.get(dec.classId)?.archetypes?.find((a) => a.id === dec.archetype)
    : undefined;
  const out: C.LeveledFeatureDef[] = [];
  // An archetype that removes the *choice* selecting a source (the Spell Sage loses its arcane school)
  // must not keep injecting that source's powers off a stale, now-orphaned decision. Removing and
  // re-adding the same id (Crossblooded's two bloodlines) is a change, not a removal.
  const choiceRemoved = (choiceId: string) =>
    !!arch?.choices?.remove?.includes(choiceId) && !(arch?.choices?.add ?? []).some((c) => c.id === choiceId);
  const add = (map: Record<string, C.SourceFeature[]>, choiceId: string, prefix: string) => {
    if (choiceRemoved(choiceId)) return;
    const sourceId = dec.classChoices[choiceId]?.[0];
    const drop = arch?.suppressSourcePowers?.find((s) => s.prefix === prefix)?.levels;
    // Player-decided suppression: a level is dropped only when its per-level choice took the swap
    // (the Primalist trading a bloodline power for rage powers at that level).
    const condDrop = new Set<number>();
    for (const cs of arch?.conditionalSuppress ?? []) {
      if (cs.prefix !== prefix) continue;
      for (const lvl of cs.levels) {
        const key = lvl === 1 ? cs.choiceId : `${cs.choiceId}-L${lvl}`;
        if ((dec.classChoices[key] ?? []).includes(cs.swapValue)) condDrop.add(lvl);
      }
    }
    const list = sourceId ? map[sourceId] : undefined;
    if (list) for (const p of list) {
      if (drop?.includes(p.level) || condDrop.has(p.level)) continue; // archetype removes this source-granted power
      out.push({
        level: p.level, id: `${prefix}-${sourceId}-${p.level}`, name: p.name, desc: p.desc,
        ...(p.grantsFeat ? { grantsFeat: p.grantsFeat } : {}),
        ...(p.grantsFeatChoice ? { grantsFeatChoice: p.grantsFeatChoice } : {}),
        ...(p.effectsAt ? { effects: p.effectsAt(classLevel) } : {}),
      });
    }
  };
  // Lines the class carries natively…
  for (const line of CLASS_SOURCE_LINES) {
    if (line.classId !== dec.classId) continue;
    const t = SOURCE_TABLES[line.table];
    add(t.map, line.choiceId, t.prefix);
  }
  // …plus any an archetype grants to a class that lacks them (Blood Arcanist, School Savant).
  for (const line of arch?.sourceLines ?? []) {
    const t = SOURCE_TABLES[line.table];
    add(t.map, line.choiceId, t.prefix);
  }
  return out;
}

/** The source-power tables, by the id content refers to them by. `prefix` is the feature-id prefix
 *  that `suppressSourcePowers` matches on. */
const SOURCE_TABLES: Record<C.SourceTableId, { map: Record<string, C.SourceFeature[]>; prefix: string }> = {
  'sorcerer-bloodline-powers': { map: C.SORCERER_BLOODLINE_POWERS, prefix: 'sorc-bl' },
  'sorcerer-bloodline-spells': { map: C.SORCERER_BLOODLINE_SPELLS, prefix: 'sorc-bl-sp' },
  'bloodrager-bloodline-powers': { map: C.BLOODRAGER_BLOODLINE_POWERS, prefix: 'br-bl' },
  'bloodrager-bloodline-spells': { map: C.BLOODRAGER_BLOODLINE_SPELLS, prefix: 'br-bl-sp' },
  'shaman-spirit-abilities': { map: C.SHAMAN_SPIRIT_ABILITIES, prefix: 'shaman-spirit' },
  'oracle-final-revelations': { map: C.ORACLE_FINAL_REVELATIONS, prefix: 'oracle-final' },
  'oracle-curse-abilities': { map: C.ORACLE_CURSE_ABILITIES, prefix: 'oracle-curse' },
  'wizard-school-powers': { map: C.SCHOOL_POWERS, prefix: 'wiz-school' },
  'cavalier-order-abilities': { map: C.CAVALIER_ORDER_ABILITIES, prefix: 'cav-ord' },
  'shifter-aspect-abilities': { map: C.SHIFTER_ASPECT_ABILITIES, prefix: 'shifter-asp' },
  'witch-patron-spells': { map: C.WITCH_PATRON_SPELLS, prefix: 'witch-patron' },
};

/** The feature-id prefixes `ArchetypeDef.suppressSourcePowers` may target. Exported so content tests
 *  can reject a typo, which would otherwise suppress nothing at all and pass silently. */
export const SOURCE_POWER_PREFIXES: readonly string[] =
  Object.values(SOURCE_TABLES).map((t) => t.prefix);

/** Which class natively draws which source line, and off which choice id. */
const CLASS_SOURCE_LINES: { classId: string; choiceId: string; table: C.SourceTableId }[] = [
  { classId: 'sorcerer', choiceId: 'bloodline', table: 'sorcerer-bloodline-powers' },
  { classId: 'sorcerer', choiceId: 'bloodline', table: 'sorcerer-bloodline-spells' },
  { classId: 'bloodrager', choiceId: 'bloodline', table: 'bloodrager-bloodline-powers' },
  { classId: 'bloodrager', choiceId: 'bloodline', table: 'bloodrager-bloodline-spells' },
  { classId: 'shaman', choiceId: 'spirit', table: 'shaman-spirit-abilities' },
  { classId: 'oracle', choiceId: 'mystery', table: 'oracle-final-revelations' },
  { classId: 'oracle', choiceId: 'curse', table: 'oracle-curse-abilities' },
  { classId: 'wizard', choiceId: 'school', table: 'wizard-school-powers' },
  { classId: 'cavalier', choiceId: 'order', table: 'cavalier-order-abilities' },
  { classId: 'shifter', choiceId: 'aspect', table: 'shifter-aspect-abilities' },
  { classId: 'witch', choiceId: 'patron', table: 'witch-patron-spells' },
];

/** True when some class the character actually has levels in offers `choiceId` **natively** (on its
 *  base definition, not via an archetype). Used for perks that belong to the native class rather than
 *  to the source itself — a Blood Arcanist gains bloodline powers but not the bloodline's class skill. */
function nativelyOffersChoice(dec: Decisions, level: number, choiceId: string): boolean {
  return classBreakdown(dec, level).some((c) =>
    (C.classById.get(c.klass.id)?.choices ?? []).some((ch) => ch.id === choiceId));
}

/** Feat ids sitting in a currently-valid slot. Orphaned feats (slot removed by an
 *  upstream choice) are suspended — they persist as decisions + Issues but contribute
 *  nothing to the sheet until the user resolves them. */
function validFeatIds(dec: Decisions, level: number): string[] {
  const race = dec.raceId ? C.raceById.get(dec.raceId) : undefined;
  const keys = new Set(featSlots(dec, race, level).map((s) => s.key));
  const chosen = Object.entries(dec.feats)
    .filter(([k, v]) => v && keys.has(k))
    .map(([, v]) => v as string);
  // Class-granted fixed feats count toward the feat set for prerequisites (e.g. monk's Improved
  // Unarmed Strike enabling Stunning Fist, warpriest's Weapon Focus). An unresolved feat *choice*
  // (Power over Undead before you pick) has an empty featId and contributes nothing yet — so the
  // params must be passed through for the choice to resolve to its chosen feat.
  return [...chosen, ...allGrantedFeats(dec, level, dec.featParams).map((g) => g.featId).filter(Boolean)];
}

/** The prerequisite context AS OF a given character level — abilities, BAB, caster level and the
 *  feat set exactly as they stand at that level. Feat prerequisites are checked against this so a
 *  feat gained at, say, 3rd level must be legal with your level-3 numbers, not your final ones. */
function predCtxAt(dec: Decisions, level: number): PredicateCtx {
  const cls = classBreakdown(dec, level);
  return {
    abilities: finalAbilities(dec, level),
    bab: sumBab(cls.map((c) => ({ bab: c.klass.bab, goodSaves: c.klass.goodSaves, levels: c.levels }))),
    featIds: validFeatIds(dec, level),
    raceId: dec.raceId, classId: dec.classId, alignment: dec.alignment,
    casterLevel: cls.reduce((best, c) => {
      const p = c.klass.spellcasting;
      return p ? Math.max(best, casterLevel(p.progression ?? 'full', c.levels)) : best;
    }, 0),
    skillRanks: dec.skillRanks,
    level,
    classLevels: classLevelsForFeats(cls, qualifyingLevels(cls).filter((q) => !q.weapons)),
  };
}

/** Class levels as feat prerequisites see them at the character's current level: real levels,
 *  plus the class features that count one class's levels as another's in every feat slot. The
 *  weapon-limited ones (kensai, Martial Arts Master) are left out, since they count only for some
 *  feats, as are a class's own bonus slots (warpriest). */
export function featQualifyingClassLevels(doc: CharacterDoc): Record<string, number> {
  const level = Math.max(1, Math.min(20, Math.floor(doc.level) || 1));
  return predCtxAt(readDecisions(doc), level).classLevels;
}

// Multiclass fan-outs: each class contributes at *its own* level, and the results concatenate.
// Single-class characters get exactly the old single-class result.

function allClassFeatures(dec: Decisions, level: number, withDec = true): C.LeveledFeatureDef[] {
  return classBreakdown(dec, level).flatMap((c) => classFeaturesUpTo(c.klass, c.levels, withDec ? dec : undefined));
}

function allGrantedFeats(dec: Decisions, level: number, params: Record<string, string> = {}): GrantedFeat[] {
  return [
    ...classBreakdown(dec, level).flatMap((c) => grantedFeatsFor(c.klass, c.levels, params)),
    ...talentGrantedFeats(dec, level, params),
    ...raceGrantedFeats(dec, params),
    ...sourceGrantedFeats(dec, level, params),
  ];
}

/** Decision key (under `feat-params`) for a source-feature-granted feat's parameter or choice. */
function sourceGrantParamKey(featureId: string): string { return `granted-source:${featureId}`; }

/** Feats handed out by source features — a bloodline/order/mystery/school ability that grants a feat
 *  (the shield order's Stem the Tide → Stand Still) or a choice of feats (the necromancy school's
 *  Power over Undead → Command Undead or Turn Undead). These ride the class-feature list, so they are
 *  already gated to the levels the character has reached. Prerequisites are bypassed, as bonus feats. */
function sourceGrantedFeats(dec: Decisions, level: number, params: Record<string, string> = {}): GrantedFeat[] {
  const out: GrantedFeat[] = [];
  for (const f of allClassFeatures(dec, level)) {
    const key = sourceGrantParamKey(f.id);
    if (f.grantsFeatChoice?.length) {
      const chosen = f.grantsFeatChoice.includes(params[key]) ? params[key] : null;
      out.push({
        level: f.level, featId: chosen ?? '', name: f.name, note: 'bonus feat',
        choice: { key, value: chosen, options: f.grantsFeatChoice.map((id) => ({ id, name: C.featById.get(id)?.name ?? id })) },
      });
    } else if (f.grantsFeat) {
      const def = C.featById.get(f.grantsFeat);
      out.push({
        level: f.level, featId: f.grantsFeat, name: def?.name ?? f.grantsFeat, note: `from ${f.name}`,
        ...(def?.param ? { param: { key, label: def.param.label, options: def.param.options, value: normalizeParam(f.grantsFeat, params[key]) } } : {}),
      });
    }
  }
  return out;
}

/** The skill the player picked for a choose-a-skill trait, or null when unpicked or not one of the
 *  trait's options (a stale value from a catalogue change must not grant a class skill). */
function traitParamSkill(t: C.TraitDef, dec: Decisions): string | null {
  if (!t.param) return null;
  const raw = dec.traitParams[t.id];
  return raw && t.param.options.some((o) => o.id === raw) ? raw : null;
}

/** Decision key (under `feat-params`) for a race-trait-granted feat's parameter. */
function raceGrantParamKey(traitId: string): string { return `granted-race:${traitId}`; }

/** Feats a racial trait hands out (half-elf Adaptability → Skill Focus, half-orc Shaman's Apprentice
 *  → Endurance, elf Fleet-Footed → Run). Racial traits are gained at 1st level. */
function raceGrantedFeats(dec: Decisions, params: Record<string, string> = {}): GrantedFeat[] {
  const { standard, alternates } = activeRacialTraits(dec);
  const out: GrantedFeat[] = [];
  for (const t of [...standard, ...alternates]) {
    if (!t.grantsFeat) continue;
    const def = C.featById.get(t.grantsFeat);
    const key = raceGrantParamKey(t.id);
    out.push({
      level: 1, featId: t.grantsFeat, name: def?.name ?? t.grantsFeat, note: `from ${t.name}`,
      ...(def?.param ? { param: { key, label: def.param.label, options: def.param.options, value: normalizeParam(t.grantsFeat, params[key]) } } : {}),
    });
  }
  return out;
}

/** Every subsystem pick (talent, rage power, hex…) the character has actually reached, with the slot
 *  it came from and the level it was gained. A `-L<n>` suffix on the slot key carries that level, so
 *  picks stored for levels above the current target stay suspended rather than counting; bare keys
 *  are level-1. */
function activeClassChoices(dec: Decisions, level: number): { slot: string; level: number; id: string }[] {
  const levelOf = (key: string): number => { const m = key.match(/-L(\d+)$/); return m ? Number(m[1]) : 1; };
  const out: { slot: string; level: number; id: string }[] = [];
  for (const [slot, ids] of Object.entries(dec.classChoices)) {
    const l = levelOf(slot);
    if (l > level) continue;
    for (const id of ids) out.push({ slot, level: l, id });
  }
  return out;
}

function activeClassChoiceIds(dec: Decisions, level: number): Set<string> {
  return new Set(activeClassChoices(dec, level).map((c) => c.id));
}

/** Rogue/slayer talents that hand out a feat. Combat Trick opens a combat feat slot; the "Feat"
 *  advanced talent opens an any-feat slot; Weapon Training grants a specific parameterised feat
 *  (Weapon Focus). Keyed by talent id, so any class whose talent list offers these ids gets them. */
const TALENT_FEAT_GRANTS: Record<string, { label: string; combatSlot?: true; anySlot?: true; feat?: string }> = {
  'combat-trick': { label: 'Combat Trick', combatSlot: true },
  'advanced-feat': { label: 'Advanced talent', anySlot: true },
  'weapon-training-talent': { label: 'Weapon Training', feat: 'weapon-focus' },
};

/** Decision key (under `feat-params`) for a talent-granted feat's parameter. */
function talentParamKey(slot: string): string { return `talent-granted:${slot}`; }

/** Feats granted by Weapon Training-style talents — a fixed feat (Weapon Focus) with a player-chosen
 *  parameter, shown read-only in the Feats step exactly like a class-granted feat. */
function talentGrantedFeats(dec: Decisions, level: number, params: Record<string, string> = {}): GrantedFeat[] {
  const out: GrantedFeat[] = [];
  for (const { slot, level: l, id } of activeClassChoices(dec, level)) {
    const grant = TALENT_FEAT_GRANTS[id];
    if (!grant?.feat) continue;
    const def = C.featById.get(grant.feat);
    const key = talentParamKey(slot);
    out.push({
      level: l, featId: grant.feat, name: def?.name ?? grant.feat, note: `from ${grant.label}`,
      ...(def?.param ? { param: { key, label: def.param.label, options: def.param.options, value: normalizeParam(grant.feat, params[key]) } } : {}),
    });
  }
  return out;
}

/** Fixed feats a class confers automatically up through `level`, resolved to display names.
 *  Feats that take a parameter (warpriest's Weapon Focus) carry their option list and current
 *  pick so the Feats step can offer a selector. */
function grantedFeatsFor(klass: C.ClassDef | undefined, level: number, params: Record<string, string> = {}): GrantedFeat[] {
  if (!klass?.grantedFeats) return [];
  return klass.grantedFeats
    .filter((g) => g.level <= level)
    .map((g) => {
      const def = C.featById.get(g.feat);
      const key = grantedParamKey(g.feat, g.level);
      return {
        level: g.level, featId: g.feat, name: def?.name ?? g.feat, note: g.note,
        ...(def?.param ? { param: { key, label: def.param.label, options: def.param.options, value: normalizeParam(g.feat, params[key]) } } : {}),
      };
    });
}

/** Decision key (under `feat-params`) for a class-granted feat's parameter. */
export function grantedParamKey(featId: string, level: number): string {
  return `granted:${featId}:${level}`;
}

function collectEffects(dec: Decisions, doc: CharacterDoc, level: number): Effect[] {
  const effects: Effect[] = [];
  const { standard, alternates } = activeRacialTraits(dec);
  for (const t of [...standard, ...alternates]) if (t.effects) effects.push(...t.effects);
  // A variant heritage's skill bonuses replace the default Skilled trait (suppressed above).
  const heritage = chosenHeritage(dec);
  if (heritage?.effects) effects.push(...heritage.effects);

  // A swim or climb speed grants a +8 racial bonus on that skill (universal rule) — computed here so
  // every race with the movement mode gets it, rather than each trait having to remember to author it.
  const race = dec.raceId ? C.raceById.get(dec.raceId) : undefined;
  if (race?.speeds?.swim) effects.push({ target: 'skill:swim', type: 'racial', value: 8, note: 'Swim speed' });
  if (race?.speeds?.climb) effects.push({ target: 'skill:climb', type: 'racial', value: 8, note: 'Climb speed' });

  // Class features gained so far (e.g. druid Nature Sense's +2 to Nature/Survival), including the
  // source powers a chosen school/bloodline/order injects (Forewarned's initiative bonus).
  for (const feat of allClassFeatures(dec, level)) if (feat.effects) effects.push(...feat.effects);

  // Feats (orphaned feats suspended — see validFeatIds)
  const featSet = new Set(validFeatIds(dec, level));
  for (const fid of featSet) {
    const f = C.featById.get(fid);
    if (!f?.effects) continue;
    // Toughness scales: +3 HP, plus 1 per Hit Die beyond 3rd (i.e. max(3, character level)).
    if (fid === 'toughness') { effects.push({ target: 'hp:max', type: 'untyped', value: Math.max(3, level), note: 'Toughness' }); continue; }
    effects.push(...f.effects);
  }
  // Parameterised feats whose bonus lands on a specific stat (Skill Focus → that skill).
  effects.push(...paramFeatEffects(doc, dec, level));

  // Worn magic items — only those the body slots can actually support.
  for (const { item, active } of wornItemsWithStatus(doc)) if (active) effects.push(...item.effects);

  // Traits + drawback
  for (const tid of [...dec.traits, dec.drawback].filter(Boolean) as string[]) {
    const t = C.traitById.get(tid);
    if (t?.effects) effects.push(...t.effects);
    // A pick-a-skill trait's bonus lands on whichever skill the player chose.
    const picked = t ? traitParamSkill(t, dec) : null;
    if (t && picked && t.param?.bonus) effects.push({ target: `skill:${picked}`, type: 'trait', value: t.param.bonus, note: t.name });
  }
  // Equipped armor / shield. An item's **enhancement bonus is folded into that item's own AC
  // line** rather than pushed as a separate 'enhancement' contribution, because the enhancement
  // improves *that* bonus: "an enhancement bonus to armor stacks with the armor's armor bonus",
  // and a shield's enhancement does the same for the shield bonus. They are bonuses to two
  // different things, so both apply — but as two 'enhancement'-typed contributions they were
  // highest-wins *against each other*, and a +1 shield worn with +1 armour added nothing at all.
  // That is the same shadowing the Shield Focus note below describes. Folding also keeps mage
  // armor and bracers of armor correctly non-stacking with worn armour, both being 'armor'-typed.
  const quality = itemQuality(doc);
  const armorSlot = doc.equipped.armor;
  const shieldSlot = doc.equipped.offHand;
  const armor = armorSlot ? C.armorById.get(armorSlot) : null;
  const shield = shieldSlot ? C.armorById.get(shieldSlot) : null;
  /** "+2 Chain shirt (armor)" — the enhancement is in the number, so it is named in the label too.
   *  Masterwork is deliberately not shown: it changes the check penalty, never the AC. */
  const acItemNote = (slot: string, item: C.ArmorDef, kind: 'armor' | 'shield'): string => {
    const enh = armorQualityBonus(quality[slot]);
    return `${enh > 0 ? `+${enh} ` : ''}${item.name} (${kind})`;
  };
  if (armorSlot && armor)
    effects.push({ target: 'ac', type: 'armor', value: armor.acBonus + armorQualityBonus(quality[armorSlot]),
      note: acItemNote(armorSlot, armor, 'armor') });
  if (shieldSlot && shield && shield.slot === 'shield') {
    // Shield Focus increases the AC bonus granted by the shield rather than adding a separate
    // shield bonus — so it is folded into this effect's value (a separate 'shield'-type bonus would
    // be shadowed by the shield's own, both being highest-wins). Greater Shield Focus adds one more.
    const shieldFocus = (featSet.has('shield-focus') ? 1 : 0) + (featSet.has('greater-shield-focus') ? 1 : 0);
    effects.push({ target: 'ac', type: 'shield',
      value: shield.acBonus + shieldFocus + armorQualityBonus(quality[shieldSlot]),
      note: `${acItemNote(shieldSlot, shield, 'shield')}${shieldFocus ? ` +${shieldFocus} Shield Focus` : ''}` });
  }
  // Armour abilities with an unconditional effect (slick, shadow) fold into the stat graph;
  // conditional ones (fortification, SR…) are surfaced on the item, never totalled.
  for (const slot of [armorSlot, shieldSlot]) {
    if (!slot) continue;
    for (const pid of quality[slot]?.properties ?? []) {
      const p = C.armorPropertyById.get(pid);
      if (p?.effects) effects.push(...p.effects);
    }
  }
  // Active conditions (play state).
  for (const cid of doc.play?.conditions ?? []) {
    const c = C.conditionById.get(cid);
    if (c) effects.push(...c.effects);
  }
  // Running buffs — a cast spell is a timer carrying its resolved effects, so it flows through the
  // same typed-stacking pipeline as everything else and stops applying the moment the timer expires.
  // One spell running twice (boots of speed and an ally's haste) counts once, the stronger casting of
  // each bonus. Typed bonuses would settle that by themselves, but haste's +1 to attack has no type
  // and its AC bonus is dodge, and both of those stack: "Multiple haste effects don't stack."
  const fromSpells = new Map<string, Effect>();
  for (const t of doc.play?.timers ?? []) {
    for (const e of t.effects ?? []) {
      if (!t.spellId) { effects.push(e); continue; }
      const key = [t.spellId, e.target, e.type, e.condition ?? ''].join('|');
      const other = fromSpells.get(key);
      if (!other || Math.abs(e.value) > Math.abs(other.value)) fromSpells.set(key, e);
    }
  }
  effects.push(...fromSpells.values());
  return effects;
}

/** Total armor check penalty from equipped armor + shield. */
/** Worn magic items (cloak of resistance, stat belts…), in the order the user added them.
 *  Like item quality these are declarative: cost is derived, so removing one refunds it. */
function wornItems(doc: CharacterDoc): C.WondrousItemDef[] {
  const ids = (doc.decisions['worn-items'] as string[]) ?? [];
  return ids.map((id) => C.wondrousItemById.get(id)).filter(Boolean) as C.WondrousItemDef[];
}

/** Worn items tagged with whether they actually function: a slot only supports so many (rings two,
 *  the rest one). Extras beyond the capacity are kept but contribute nothing, and raise an Issue.
 *  Tagged per position rather than per id, so two identical rings are handled correctly. */
function wornItemsWithStatus(doc: CharacterDoc): { item: C.WondrousItemDef; active: boolean }[] {
  const used = new Map<string, number>();
  return wornItems(doc).map((item) => {
    const n = used.get(item.slot) ?? 0;
    const active = n < C.SLOT_CAPACITY[item.slot];
    if (active) used.set(item.slot, n + 1);
    return { item, active };
  });
}

/** Where a pearl of power that recalls two spells notes a level it has already recalled today, among
 *  the other daily uses so that Rest clears it: its two spells have to be of different levels. */
export const recalledLevelKey = (poolId: string, level: number | ''): string => `${poolId}:level-${level}`;

/** The spells prepared and cast today, one entry for each that differs, for a pearl of power to bring
 *  back. A spell "counts as the level of the spell slot necessary to cast it", so an empowered 1st-
 *  level spell needs a 3rd-level pearl. Left out are the arcanist, whose preparation is not used up by
 *  casting, and alchemists and investigators, whose extracts are not spells. */
function spentSpells(play: PlayState | undefined, casting: CastingBlock[]): RecallableSpell[] {
  const out: RecallableSpell[] = [];
  const seen = new Set<string>();
  for (const { classId, className, kind, list, preparedPerLevel, slots = [], bonusSlot } of casting) {
    if (kind === 'spontaneous' || preparedPerLevel || list === 'alchemist') continue;
    const add = (slotLevel: number, slot: number | 'bonus', spellId: string | undefined, meta: string[]) => {
      const spell = spellId ? C.spellById.get(spellId) : undefined;
      if (!spell) return;
      const level = slot === 'bonus' ? slotLevel
        : Math.min(slotLevel, C.effectiveSpellLevel(C.spellLevelOn(spell, list), meta, slotLevel));
      const name = [...meta.map((m) => C.metamagicById.get(m)?.name).filter(Boolean), spell.name].join(' ');
      const key = [classId, slotLevel, slot === 'bonus', name].join('|');
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ id: `${classId}:${slotLevel}:${slot}`, name, level, classId, className, slotLevel, slot });
    };
    for (let l = 1; l < slots.length; l++) {
      for (const i of [...(play?.castPrepared?.[classId]?.[l] ?? [])].sort((a, b) => a - b)) {
        if (i < slots[l]) add(l, i, play?.prepared?.[classId]?.[l]?.[i], play?.preparedMeta?.[classId]?.[l]?.[i] ?? []);
      }
      if (bonusSlot && play?.castBonus?.[classId]?.[l]) add(l, 'bonus', play?.preparedBonus?.[classId]?.[l], []);
    }
  }
  return out;
}

/** The worn items as the sheet shows them. An item with a daily power also carries what the play mat
 *  needs to use it. A scabbard's weapons are the ones with a melee line, since it holds a weapon you
 *  draw to fight with, not a bow. Which of those it really fits (a quarterstaff?) is the table's
 *  call. */
function wornBlock(doc: CharacterDoc, weaponLines: AttackLine[], casting: CastingBlock[]): Sheet['worn'] {
  const spent = spentSpells(doc.play, casting);
  const named = (a: AttackLine) => `${a.qualityLabel ? `${a.qualityLabel} ` : ''}${a.name}`;
  const copies = new Map<string, number>();
  return wornItemsWithStatus(doc).map(({ item, active }) => {
    const base = { id: item.id, name: item.name, slot: item.slot, cost: item.cost, desc: item.desc, active };
    const power = item.activation;
    if (!power || !active) return base;
    // Counted per copy of the same item, so adding or removing a cloak never moves a spent use.
    const copy = copies.get(item.id) ?? 0;
    copies.set(item.id, copy + 1);
    const poolId = `worn:${item.id}:${copy}`;
    if (power.kind === 'spell') {
      const { holds, ...rest } = power;
      const runningId = doc.play?.timers?.find((t) => t.drawsOn?.poolId === poolId)?.id;
      return { ...base, activation: {
        ...rest, poolId, spellName: C.spellById.get(power.spellId)?.name ?? power.spellId, ...(runningId ? { runningId } : {}),
        ...(holds ? {
          weapons: weaponLines.filter((a) => a.keenEdge && !a.mode && holds.includes(a.id)).map((a) => ({
            id: a.id, name: named(a), gains: a.keenEdge === 'doubles',
          })),
        } : {}),
      } };
    }
    if (power.kind === 'recall') {
      const usedPools = doc.play?.usedPools ?? {};
      return { ...base, activation: {
        kind: 'recall', poolId, perDay: power.perDay,
        spells: spent.filter((s) => power.levels.includes(s.level) && !usedPools[recalledLevelKey(poolId, s.level)]),
      } };
    }
    const weapons = weaponLines
      .filter((a) => a.kind === 'melee' && !a.mode && a.slot !== 'unarmed')
      .map((a) => ({
        id: a.id,
        name: named(a),
        choices: power.weaponEnhancement.map((c) => ({ ...c, gains: c.bonus > (a.ownEnhancement ?? 0) })),
      }));
    return { ...base, activation: { kind: 'weapon', poolId, perDay: power.perDay, weapons } };
  });
}

/** Item quality (masterwork / magic enhancement / named properties) per owned item id. */
function itemQuality(doc: CharacterDoc): Record<string, ItemQuality> {
  return (doc.decisions['item-quality'] as Record<string, ItemQuality>) ?? {};
}

/** Pricing for a named property, looked up across both catalogues (ids are distinct). Weapon
 *  abilities are all bonus-equivalent; some armour ones are a flat surcharge instead. */
export function propertyPrice(id: string): PropertyPrice {
  const w = C.weaponPropertyById.get(id);
  if (w) return { equivalent: w.equivalent, flat: 0 };
  const a = C.armorPropertyById.get(id);
  if (a) return { equivalent: a.equivalent ?? 0, flat: a.flatCost ?? 0 };
  return { equivalent: 0, flat: 0 };
}

/** Table: Encumbrance Effects — what a medium or heavy load does to a character beyond slowing
 *  them. A load caps Dexterity to AC and carries a check penalty exactly as armour does. Armour and
 *  load never stack: "if your character is wearing armor, use the worse figure (from armor or from
 *  load) for each category. Do not stack the penalties." Carrying more than a heavy load is off the
 *  table, so it is treated as heavy rather than as nothing. */
const LOAD_LIMITS: Record<string, { maxDex: number; acp: number }> = {
  Medium: { maxDex: 3, acp: -3 },
  Heavy: { maxDex: 1, acp: -6 },
  Overloaded: { maxDex: 1, acp: -6 },
};

function armorCheckPenalty(doc: CharacterDoc, loadLabel: string): { total: number; sources: string[] } {
  let total = 0;
  const sources: string[] = [];
  const quality = itemQuality(doc);
  for (const slot of [doc.equipped.armor, doc.equipped.offHand]) {
    const a = slot ? C.armorById.get(slot) : null;
    if (!a || a.acp >= 0) continue;
    // Masterwork (and therefore all magic) armour reduces the penalty by 1, never past zero.
    const reduced = Math.min(0, a.acp + armorCheckPenaltyReduction(quality[slot!]));
    if (reduced < 0) { total += reduced; sources.push(a.name); }
  }
  // The load's own check penalty replaces the armour's when it is the worse of the two; it never
  // adds to it. (Armour and shield penalties do add — they are both "from armor".)
  const fromLoad = LOAD_LIMITS[loadLabel]?.acp ?? 0;
  if (fromLoad < total) return { total: fromLoad, sources: [`${loadLabel.toLowerCase()} load`] };
  return { total, sources };
}

/** The cap on Dexterity to AC: the lower of the armour's maximum and the load's, or null when
 *  neither caps it. */
function maxDexBonus(doc: CharacterDoc, loadLabel: string): number | null {
  const a = doc.equipped.armor ? C.armorById.get(doc.equipped.armor) : null;
  const fromArmor = a && a.maxDex !== null ? a.maxDex : null;
  const fromLoad = LOAD_LIMITS[loadLabel]?.maxDex ?? null;
  if (fromArmor === null) return fromLoad;
  if (fromLoad === null) return fromArmor;
  return Math.min(fromArmor, fromLoad);
}

// ---------- Multiclass: which class was taken at each character level ----------

/** One class the character has levels in. `levels` is that class's own level, which is what
 *  class features, bonus feats and caster level key off — never the character level. */
export interface ClassEntry {
  klass: C.ClassDef;
  levels: number;
  /** Character level at which this class was first taken, for stable ordering. */
  firstAt: number;
}

/** The class id taken at each character level, 1..level. Unset entries fall back to the primary
 *  class, so a single-class document stores nothing and gaining a level needs no write. */
function classIdAtLevels(dec: Decisions, level: number): (string | null)[] {
  return Array.from({ length: level }, (_, i) => dec.classLevels[i] ?? dec.classId);
}

/** The character's classes with their own level counts, ordered by when each was first taken. */
function classBreakdown(dec: Decisions, level: number): ClassEntry[] {
  const out = new Map<string, ClassEntry>();
  classIdAtLevels(dec, level).forEach((id, i) => {
    if (!id) return;
    const existing = out.get(id);
    if (existing) { existing.levels += 1; return; }
    const klass = C.classById.get(id);
    if (klass) out.set(id, { klass: effectiveClass(klass, dec), levels: 1, firstAt: i + 1 });
  });
  return [...out.values()].sort((a, b) => a.firstAt - b.firstAt);
}

/** How many levels of `classId` the character has by character level `atLevel` — the class level
 *  used for that class's features. */
function classLevelAt(dec: Decisions, classId: string, atLevel: number): number {
  return classIdAtLevels(dec, atLevel).filter((id) => id === classId).length;
}

function makeStat(id: string, label: string, contribs: Contribution[], conditional: ConditionalBonus[] = []): Stat {
  const { total, lines } = stack(contribs);
  // One place renders a conditional bonus, so the breakdown card and the roll toggles cannot drift.
  const annotations = conditional.map((c) => `${c.note}: ${fmtSigned(c.value)} ${c.condition}`);
  return { id, label, total, lines, annotations, conditional };
}

/** Class resource pools (rage rounds, ki, channel, grit…) with computed maxima. Verified formulas;
 *  classes with murky/varied pools (oracle, sorcerer, witch, druid wild shape) are omitted for now. */
/** The class feature each resource pool comes from. A pool is keyed by class, but an archetype can
 *  take the feature away — a Martial Artist monk has no ki — so any pool named here is emitted only
 *  while the *effective* class still grants its feature. Pools with no entry are unconditional. */
const POOL_FEATURE: Record<string, string> = {
  ki: 'monk-ki-pool',
  rage: 'barb-rage',
  'wild-shape': 'druid-wild-shape',
  performance: 'bard-performance',
  channel: 'cleric-channel',
};

/** Pools an archetype *grants* to a class that has none. Keyed by the granted feature's id, so the
 *  archetype content declares the feature and the pool follows it — the mirror of POOL_FEATURE,
 *  which takes a pool away when its feature goes. */
const GRANTED_POOLS: { featureId: string; make: (level: number, mods: Record<Ability, number>) => ResourcePool }[] = [
  {
    // The Exploiter Wizard uses its wizard level as its arcanist level, so this is the arcanist's
    // own reservoir formula unchanged.
    featureId: 'ew-arcane-reservoir',
    make: (level) => ({ id: 'reservoir', name: 'Arcane reservoir', max: 3 + Math.floor(level / 2), unit: 'points' }),
  },
  {
    // The Daring Champion cavalier gains the swashbuckler's panache, on the swashbuckler's formula.
    featureId: 'dc-panache-deeds',
    make: (_level, mods) => ({ id: 'panache', name: 'Panache', max: Math.max(1, mods.cha), unit: 'points' }),
  },
];

function classPools(klass: C.ClassDef | undefined, level: number, mods: Record<Ability, number>): ResourcePool[] {
  if (!klass) return [];
  const out: ResourcePool[] = [];
  // `klass` is already the archetype-effective class (classBreakdown applies it), so a feature the
  // archetype replaced is simply absent here.
  const featureIds = new Set((klass.features ?? []).map((f) => f.id));
  const add = (id: string, name: string, max: number, unit: ResourcePool['unit']) => {
    const needs = POOL_FEATURE[id];
    if (needs && !featureIds.has(needs)) return;
    if (max > 0) out.push({ id, name, max, unit });
  };
  const half = Math.floor(level / 2);
  const per3 = 1 + Math.floor((level - 1) / 3); // 1/day, +1 at 4/7/10/13/16/19
  switch (klass.id) {
    case 'barbarian': add('rage', 'Rage', 4 + mods.con + 2 * (level - 1), 'rounds'); break;
    case 'bloodrager': add('bloodrage', 'Bloodrage', 4 + mods.con + 2 * (level - 1), 'rounds'); break;
    case 'monk':
      if (level >= 4) add('ki', 'Ki pool', half + mods.wis, 'points');
      add('stunning-fist', 'Stunning Fist', level, 'uses');
      break;
    case 'cleric': add('channel', 'Channel energy', 3 + mods.cha, 'uses'); break;
    case 'warpriest': add('fervor', 'Fervor', half + mods.wis, 'uses'); break;
    case 'paladin':
      if (level >= 2) add('lay-on-hands', 'Lay on hands', half + mods.cha, 'uses');
      add('smite-evil', 'Smite evil', per3, 'uses');
      break;
    case 'druid': if (level >= 4 && level < 20) add('wild-shape', 'Wild shape', Math.floor((level - 4) / 2) + 1, 'uses'); break;
    case 'bard': add('performance', 'Bardic performance', 4 + mods.cha + 2 * (level - 1), 'rounds'); break;
    case 'skald': add('raging-song', 'Raging song', 4 + mods.cha + 2 * (level - 1), 'rounds'); break;
    case 'gunslinger': add('grit', 'Grit', Math.max(1, mods.wis), 'points'); break;
    case 'swashbuckler': add('panache', 'Panache', Math.max(1, mods.cha), 'points'); break;
    case 'magus': add('arcane-pool', 'Arcane pool', Math.max(1, half + mods.int), 'points'); break;
    case 'arcanist': add('reservoir', 'Arcane reservoir', 3 + half, 'points'); break;
    case 'alchemist': add('bombs', 'Bombs', level + mods.int, 'uses'); break;
    case 'investigator': add('inspiration', 'Inspiration', Math.max(1, half + mods.int), 'points'); break;
    case 'inquisitor': add('judgment', 'Judgment', per3, 'uses'); break;
    case 'cavalier': add('challenge', 'Challenge', per3, 'uses'); break;
  }
  for (const g of GRANTED_POOLS) {
    if (!featureIds.has(g.featureId)) continue;
    const pool = g.make(level, mods);
    if (pool.max > 0 && !out.some((p) => p.id === pool.id)) out.push(pool);
  }
  return out;
}

export function resolve(doc: CharacterDoc): Resolution {
  const dec = readDecisions(doc);
  const level = Math.max(1, Math.min(20, Math.floor(doc.level) || 1));
  const race = dec.raceId ? C.raceById.get(dec.raceId) : undefined;
  const baseKlass = dec.classId ? C.classById.get(dec.classId) : undefined;
  const klass = baseKlass ? effectiveClass(baseKlass, dec) : undefined;
  // Every class the character has levels in. For a single-class character this is just [klass],
  // so all the summing below collapses to the old single-class arithmetic.
  const classes = classBreakdown(dec, level);
  const isMulticlass = classes.length > 1;
  /** The class taken at each character level (index 0 = level 1). */
  const levelClasses = classIdAtLevels(dec, level).map((id) => (id ? C.classById.get(id) : undefined));
  const classAt = (l: number) => levelClasses[l - 1];
  // Ability increases above the current target level are suspended, not applied.
  const abilities = finalAbilities(dec, level);
  // The Synthesist wears his eidolon: he uses its physical ability scores and keeps his own mental
  // ones. This lands before the modifiers are derived so the swap reaches every stat downstream.
  const fused = fusedCompanion(dec, level);
  if (fused) for (const ab of ['str', 'dex', 'con'] as Ability[]) abilities[ab] = fused.abilities[ab];
  const { standard, alternates } = activeRacialTraits(dec);
  const effects = collectEffects(dec, doc, level);
  // The fused eidolon's natural armour is the synthesist's; it stacks with nothing else natural,
  // which the usual same-type rule already handles.
  if (fused && fused.naturalArmor > 0)
    effects.push({ target: 'ac', type: 'natural-armor', value: fused.naturalArmor, note: `Fused eidolon (${fused.name})` });
  // Apply unconditional ability-score effects (conditions like Fatigued, and future items) to the
  // ability scores before deriving modifiers, so the penalty flows to everything. The helper is
  // shared with the companion pipeline, and carries the "no penalty takes a score below 1" floor.
  const withEffects = abilitiesWithEffects(abilities, effects);
  for (const ab of ABILITIES) abilities[ab] = withEffects[ab];
  const mods: Record<Ability, number> = Object.fromEntries(
    ABILITIES.map((a) => [a, abilityMod(abilities[a])]),
  ) as Record<Ability, number>;
  const size = race?.size ?? 'medium';
  const sizeAcAtk = size === 'small' ? 1 : 0;

  // Effects grouped by target for stat assembly.
  const byTarget = new Map<string, Effect[]>();
  for (const e of effects) {
    const arr = byTarget.get(e.target) ?? [];
    arr.push(e);
    byTarget.set(e.target, arr);
  }
  const conds = (target: string): ConditionalBonus[] =>
    (byTarget.get(target) ?? []).filter((e) => e.condition)
      .map((e) => ({ note: e.note.replace(/\s*\(.*\)$/, ''), value: e.value, condition: e.condition! }));
  const unconds = (target: string): Contribution[] =>
    (byTarget.get(target) ?? []).filter((e) => !e.condition).map((e) => ({ type: e.type, value: e.value, note: e.note }));

  const saveInput = classes.map((c) => ({ bab: c.klass.bab, goodSaves: c.klass.goodSaves, levels: c.levels }));
  const bab = sumBab(saveInput);
  // Parameterised feats (Weapon/Skill/Spell Focus, Exotic Weapon Proficiency), resolved once.
  const featParams = activeFeatParams(doc, dec, level);
  // What the character may wield and wear without penalty. Hoisted here because the armour side
  // feeds the two attack stats below, and every weapon attack line is built from those.
  const prof = proficiencyCtx(dec, classes, featParams);
  const armorAtkPenalties = armorAttackPenalties(doc, prof);
  // For prerequisites ("caster level 5th"), a multiclass caster is judged on their best class.
  const clvl = classes.reduce((best, c) => {
    const p = c.klass.spellcasting;
    return p ? Math.max(best, casterLevel(p.progression ?? 'full', c.levels)) : best;
  }, 0);
  const featIds = validFeatIds(dec, level);
  const predCtx: PredicateCtx = {
    abilities, bab, featIds,
    raceId: dec.raceId, classId: dec.classId, alignment: dec.alignment,
    casterLevel: clvl, skillRanks: dec.skillRanks,
    level, classLevels: classLevelsForFeats(classes, qualifyingLevels(classes).filter((q) => !q.weapons)),
  };

  // ---- Stats ----
  const stats: Record<string, Stat> = {};

  for (const ab of ABILITIES) {
    const incCount = Object.entries(dec.abilityIncreases)
      .filter(([l, a]) => a === ab && Number(l) <= level).length;
    const heritage = chosenHeritage(dec);
    // A fused physical score is the eidolon's outright — the summoner's own base, racial bonus and
    // level-up increases are all set aside, so the breakdown shows the one line that is true.
    if (fused && (ab === 'str' || ab === 'dex' || ab === 'con')) {
      stats[`ability:${ab}`] = makeStat(`ability:${ab}`, ab.toUpperCase(), [
        { type: 'base', value: fused.abilities[ab], note: `Fused eidolon (${fused.name})` },
        ...unconds(`ability:${ab}`),
      ]);
      continue;
    }
    stats[`ability:${ab}`] = makeStat(`ability:${ab}`, ab.toUpperCase(), [
      { type: 'base', value: dec.abilityBase[ab], note: 'Base' },
      ...(heritage && heritage.abilityMods[ab]
        ? [{ type: 'racial' as const, value: heritage.abilityMods[ab]!, note: `${heritage.name} heritage` }]
        : []),
      ...(!heritage && race && race.abilityMods !== 'choice' && race.abilityMods[ab]
        ? [{ type: 'racial' as const, value: race.abilityMods[ab]!, note: `${race.name} racial` }]
        : []),
      ...(!heritage && race && race.abilityMods === 'choice' && appliedFloating(dec).includes(ab)
        ? [{ type: 'racial' as const, value: 2, note: `${race.name} +2` }]
        : []),
      ...(incCount > 0
        ? [{ type: 'base' as const, value: incCount, note: `Level-up increase${incCount > 1 ? `s ×${incCount}` : ''}` }]
        : []),
      ...unconds(`ability:${ab}`),
    ]);
  }

  // HP: level 1 = max hit die; each later level adds its rolled/average HP. Con mod applies to
  // every level (a level-up Con increase raises the modifier retroactively, per RAW, because we
  // use the final Con mod × total levels). FCB(hp) adds 1 per level when chosen. Plus Toughness.
  // Favored-class bonus, chosen per level (falling back to the overall default). Count how many
  // levels put the +1 into HP vs skill ranks.
  // The bonus is earned only on levels taken in the favored class, so a fighter/wizard with
  // fighter favored gets nothing for the wizard level.
  const fcbAt = (l: number): FcbChoice | null => dec.fcbByLevel[l] ?? dec.fcbChoice;
  // The race's alternative favored-class bonus for the favored class, if it has one.
  const fcbAltDef = dec.favoredClass && race?.favoredClassBonuses?.[dec.favoredClass];
  let fcbHpCount = 0;
  let fcbSkillCount = 0;
  let fcbAltCount = 0;
  for (let l = 1; l <= level; l++) {
    if (!dec.favoredClass || classAt(l)?.id !== dec.favoredClass) continue;
    const c = fcbAt(l);
    if (c === 'hp') fcbHpCount++;
    else if (c === 'skill') fcbSkillCount++;
    else if (c === 'alt' && fcbAltDef) fcbAltCount++;
  }
  // The alternative is surfaced and counted, not folded into a stat: many are fractional accumulators
  // or content bonuses. `whole` is how many complete benefits the picks add up to.
  const favoredClassAlt = fcbAltDef && fcbAltCount > 0
    ? {
        className: (dec.favoredClass ? C.classById.get(dec.favoredClass)?.name : '') ?? '',
        desc: fcbAltDef.desc,
        count: fcbAltCount,
        ...(fcbAltDef.fraction ? { fraction: fcbAltDef.fraction } : {}),
        whole: fcbAltDef.fraction ? Math.floor(fcbAltCount / fcbAltDef.fraction) : fcbAltCount,
      }
    : undefined;
  const hpContribs: Contribution[] = [];
  const firstClass = classAt(1);
  if (firstClass) {
    // Each level rolls the hit die of the class taken *at that level*, so a fighter who dips
    // wizard gains d6 for the wizard level, not d10.
    // 1st level takes the maximum die by default; a table that rolls for 1st can override it.
    const firstLevelHp = dec.hpRolls[1] ?? firstClass.hitDie;
    hpContribs.push({
      type: 'base', value: firstLevelHp,
      note: firstLevelHp === firstClass.hitDie ? `Max hit die (${firstClass.name})` : `1st level (rolled ${firstLevelHp})`,
    });
    let laterLevelsHp = 0;
    for (let l = 2; l <= level; l++) {
      const kl = classAt(l);
      laterLevelsHp += dec.hpRolls[l] ?? (kl ? fixedHpPerLevel(kl.hitDie) : 0);
    }
    if (laterLevelsHp) hpContribs.push({ type: 'base', value: laterLevelsHp, note: `Levels 2–${level}` });
  }
  const hpLevels = klass ? level : 1;
  hpContribs.push({ type: 'base', value: mods.con * hpLevels, note: hpLevels > 1 ? `Con modifier × ${hpLevels}` : 'Con modifier' });
  // "A character always gains at least 1 hit point per level", whatever their Constitution. A d6
  // class with a −4 Constitution modifier gains 1 a level, not 0 — reachable with rolled or manually
  // entered scores, which go down to 3. The floor is its own line rather than folded into the die
  // total, so the breakdown still reads as hit die + Constitution for everyone it does not bite.
  if (firstClass) {
    let floored = 0;
    let raw = 0;
    for (let l = 1; l <= level; l++) {
      const kl = classAt(l);
      if (!kl) continue;
      const die = dec.hpRolls[l] ?? (l === 1 ? kl.hitDie : fixedHpPerLevel(kl.hitDie));
      raw += die + mods.con;
      floored += Math.max(1, die + mods.con);
    }
    const lift = floored - raw;
    if (lift > 0) hpContribs.push({ type: 'base', value: lift, note: 'Minimum 1 hp per level' });
  }
  if (fcbHpCount) hpContribs.push({ type: 'base', value: fcbHpCount, note: `Favored class bonus${fcbHpCount > 1 ? ` × ${fcbHpCount}` : ''}` });
  hpContribs.push(...unconds('hp:max'));
  stats['hp:max'] = makeStat('hp:max', 'Hit Points', hpContribs);

  // ---- Inventory & encumbrance ----
  // Load comes from what is still carried, so consuming items in play lightens the character. It is
  // resolved here, before AC and the skills, because a medium or heavy load caps Dexterity to AC and
  // carries a check penalty just as armour does.
  const carry = carryingCapacity(abilities.str, size);
  const inventory = buildInventory(doc);
  const load = Math.round(inventory.reduce((n, it) => n + it.weight, 0) * 100) / 100;
  const loadLabel = load <= carry.light ? 'Light' : load <= carry.medium ? 'Medium' : load <= carry.heavy ? 'Heavy' : 'Overloaded';

  // AC. Some play-sheet conditions (flat-footed, blinded, stunned, paralyzed…) make you lose your
  // Dexterity bonus to AC — you keep a Dex penalty but not a positive bonus.
  const loseDexToAc = (doc.play?.conditions ?? []).some((cid) => C.conditionById.get(cid)?.loseDexToAc);
  const dexToAc = (() => {
    const cap = maxDexBonus(doc, loadLabel);
    const capped = cap === null ? mods.dex : Math.min(mods.dex, cap);
    return loseDexToAc ? Math.min(0, capped) : capped;
  })();
  const capSource = LOAD_LIMITS[loadLabel] && maxDexBonus(doc, loadLabel) === LOAD_LIMITS[loadLabel].maxDex ? 'load' : 'armor';
  const dexNote = loseDexToAc && mods.dex > 0 ? 'Dex modifier (lost)' : 'Dex modifier' + (dexToAc !== mods.dex ? ` (capped by ${capSource})` : '');
  const acContribs: Contribution[] = [
    { type: 'base', value: 10, note: 'Base' },
    ...unconds('ac'),
    { type: 'base', value: dexToAc, note: dexNote },
    { type: 'size', value: sizeAcAtk, note: 'Size' },
  ];
  stats['ac'] = makeStat('ac', 'Armor Class', acContribs, conds('ac'));
  // Touch AC drops the armour, shield and natural-armour bonuses — and nothing else. Every other
  // kind of bonus *and every penalty* still applies, so this excludes those three types rather than
  // listing the ones that survive: a whitelist silently dropped condition penalties (a blinded
  // character's −2) and would drop any bonus type added later. An armour or shield enhancement is
  // part of the armour bonus it improves, which is why 'enhancement' is excluded too — nothing else
  // grants an enhancement bonus to AC.
  stats['ac:touch'] = makeStat('ac:touch', 'Touch AC', [
    { type: 'base', value: 10, note: 'Base' },
    { type: 'base', value: dexToAc, note: dexNote },
    { type: 'size', value: sizeAcAtk, note: 'Size' },
    ...unconds('ac').filter((c) => !TOUCH_AC_EXCLUDED.has(c.type)),
  ]);
  // Flat-footed AC loses the Dexterity *bonus* and any dodge bonus. A Dexterity penalty is not a
  // bonus and is still paid — dropping the modifier outright made a clumsy character's flat-footed
  // AC one point better than their real AC, which no condition can do.
  stats['ac:ff'] = makeStat('ac:ff', 'Flat-footed AC', [
    { type: 'base', value: 10, note: 'Base' },
    ...(dexToAc < 0 ? [{ type: 'base' as const, value: dexToAc, note: 'Dex modifier' }] : []),
    ...unconds('ac').filter((c) => c.type !== 'dodge'),
    { type: 'size', value: sizeAcAtk, note: 'Size' },
  ]);

  // Saves
  const saveAbility: Record<'fort' | 'ref' | 'will', Ability> = { fort: 'con', ref: 'dex', will: 'wis' };
  for (const sv of ['fort', 'ref', 'will'] as const) {
    // Each class contributes its own track and they add — a multiclass character re-pays the +2
    // that a good save grants at 1st level, so the breakdown lists one line per class.
    const saveLines: Contribution[] = classes.map((c) => {
      const g = c.klass.goodSaves.includes(sv);
      return {
        type: 'base' as const,
        value: saveBase(g, c.levels),
        note: `${c.klass.name}${isMulticlass ? ` ${c.levels}` : ''} base (${g ? 'good' : 'poor'})`,
      };
    });
    const contribs: Contribution[] = [
      ...(saveLines.length ? saveLines : [{ type: 'base' as const, value: 0, note: 'Class base' }]),
      { type: 'base', value: mods[saveAbility[sv]], note: `${saveAbility[sv].toUpperCase()} modifier` },
      ...unconds(`save:${sv}`),
      ...unconds('save:all'),
    ];
    const annotations = [...conds(`save:${sv}`), ...conds('save:all')];
    stats[`save:${sv}`] = makeStat(`save:${sv}`, sv === 'fort' ? 'Fortitude' : sv === 'ref' ? 'Reflex' : 'Will', contribs, annotations);
  }

  // BAB, initiative, CMB, CMD
  stats['bab'] = makeStat('bab', 'Base Attack Bonus', [{ type: 'base', value: bab, note: `${klass?.name ?? 'Class'} level ${level}` }]);
  stats['init'] = makeStat('init', 'Initiative', [
    { type: 'base', value: mods.dex, note: 'Dex modifier' },
    ...unconds('init'),
  ], conds('init'));
  const cmbSize = size === 'small' ? -1 : 0;
  stats['cmb'] = makeStat('cmb', 'CMB', [
    { type: 'base', value: bab, note: 'BAB' },
    { type: 'base', value: mods.str, note: 'Str modifier' },
    { type: 'size', value: cmbSize, note: 'Size' },
    ...unconds('cmb'),
  ]);
  const cmdDex = loseDexToAc ? Math.min(0, mods.dex) : mods.dex;
  stats['cmd'] = makeStat('cmd', 'CMD', [
    { type: 'base', value: 10, note: 'Base' },
    { type: 'base', value: bab, note: 'BAB' },
    { type: 'base', value: mods.str, note: 'Str modifier' },
    { type: 'base', value: cmdDex, note: loseDexToAc && mods.dex > 0 ? 'Dex modifier (lost)' : 'Dex modifier' },
    { type: 'size', value: cmbSize, note: 'Size' },
    // The listed AC bonuses carry over to CMD, and every AC penalty does. A ring of protection and
    // the Dodge feat defend against a trip attempt; being blinded makes one easier.
    ...unconds('ac').filter((c) => CMD_AC_TYPES.has(c.type) || c.type === 'penalty'),
    ...unconds('cmd'),
  ], conds('cmd'));

  // Melee / ranged attack
  // The armour penalties ride both generic lines, which is what carries them into every weapon and
  // natural-attack line: those are all built from these stats' totals and breakdown lines.
  stats['attack:melee'] = makeStat('attack:melee', 'Melee attack', [
    { type: 'base', value: bab, note: 'BAB' },
    { type: 'base', value: mods.str, note: 'Str modifier' },
    { type: 'size', value: sizeAcAtk, note: 'Size' },
    ...armorAtkPenalties,
    ...unconds('attack:melee'),
  ], conds('attack:melee'));
  stats['attack:ranged'] = makeStat('attack:ranged', 'Ranged attack', [
    { type: 'base', value: bab, note: 'BAB' },
    { type: 'base', value: mods.dex, note: 'Dex modifier' },
    { type: 'size', value: sizeAcAtk, note: 'Size' },
    ...armorAtkPenalties,
    ...unconds('attack:ranged'),
  ], conds('attack:ranged'));
  // Bonuses and penalties to *weapon damage* — Divine Favor's luck bonus, Sickened's −2. These
  // ride every attack line's damage rather than a single printed number, because damage is
  // per-weapon; the stat exists so they stack by type like everything else.
  stats['damage:weapon'] = makeStat('damage:weapon', 'Weapon damage', [
    ...unconds('damage:weapon'),
  ], conds('damage:weapon'));

  // ---- Skills ----
  const acp = armorCheckPenalty(doc, loadLabel);
  // Class skills are the union across every class the character has levels in.
  const classSkillSet = new Set<string>(classes.flatMap((c) => c.klass.classSkills));
  // "Creatures with a fly speed treat the Fly skill as a class skill" — a property of having wings,
  // not of the class, so no class list carries it.
  if (race?.speeds?.fly) classSkillSet.add('fly');
  // Bloodline / trait class-skill grants. The bloodline's class skill belongs to the *native*
  // bloodline classes (sorcerer, bloodrager) — an archetype that merely borrows the bloodline's
  // powers does not confer it (RAW: the Blood Arcanist gains no class skill from its bloodline).
  if (nativelyOffersChoice(dec, level, 'bloodline')) {
    for (const bl of dec.classChoices['bloodline'] ?? []) {
      const b = C.bloodlineById.get(bl);
      if (b) classSkillSet.add(b.classSkill);
    }
  }
  // "X is always a class skill for you" — fixed on the trait, or the skill the player picked for it.
  for (const tid of dec.traits) {
    const t = C.traitById.get(tid);
    if (!t) continue;
    for (const sk of t.classSkills ?? []) classSkillSet.add(sk);
    const picked = traitParamSkill(t, dec);
    if (picked && t.param?.classSkill) classSkillSet.add(picked);
  }
  const racialSkillPerLevel = standard.reduce((n, t) => n + (t.skillRanksPerLevel ?? 0), 0);
  // Skill-rank budget summed over levels 1..N, using the Int modifier as of each level (an
  // Int increase at level 4 raises ranks from level 4 onward), + the favored-class skill bonuses.
  // Each level grants the ranks of the class taken at *that* level, so a 2-rank fighter level and
  // a 6-rank rogue level are budgeted separately rather than averaged.
  const skillRanksTotal = (() => {
    let total = 0;
    for (let l = 1; l <= level; l++) {
      const kl = classAt(l);
      if (!kl) continue;
      const intAtL = abilityMod(finalAbilities(dec, l).int);
      // The "at least 1 rank per level" floor applies to the class-plus-Intelligence figure; a
      // racial extra rank (human's Skilled) is an *additional* rank on top of whatever that comes
      // to, so it is added after the floor. Inside it, a low-Intelligence human lost their racial
      // rank to the minimum they would have had anyway.
      total += Math.max(1, kl.skillRanks + intAtL) + racialSkillPerLevel;
    }
    return total + fcbSkillCount;
  })();
  const skillIds = C.SKILLS.map((s) => s.id);
  const classSkillIds: string[] = [];
  const acpSkillIds: string[] = [];
  // Trait ability swaps (Bruising Intellect: Intimidate on Int). Keyed by skill; a fixed list on
  // the trait, or the skill the player picked for it.
  const swaps = new Map<string, { ability: Ability; trait: string; caveat?: string }>();
  for (const tid of dec.traits) {
    const t = C.traitById.get(tid);
    if (!t?.abilitySwap) continue;
    const targets = t.abilitySwap.skills ?? [traitParamSkill(t, dec)].filter(Boolean) as string[];
    for (const sk of targets) swaps.set(sk, { ability: t.abilitySwap.ability, trait: t.name, caveat: t.abilitySwap.caveat });
  }
  const skillAbility: Record<string, Ability> = {};
  for (const sk of C.SKILLS) {
    const ranks = dec.skillRanks[sk.id] ?? 0;
    const isClass = classSkillSet.has(sk.id);
    if (isClass) classSkillIds.push(sk.id);
    if (sk.acp) acpSkillIds.push(sk.id);
    // A swap is a "may", so it only applies when the other modifier is better. The line keeps the
    // `XXX modifier` shape the official sheet sorts on; the trait is named in an annotation.
    const swap = swaps.get(sk.id);
    const swapped = !!swap && mods[swap.ability] > mods[sk.ability];
    const ability: Ability = swapped ? swap!.ability : sk.ability;
    skillAbility[sk.id] = ability;
    const contribs: Contribution[] = [
      { type: 'base', value: ranks, note: `${ranks} rank${ranks === 1 ? '' : 's'}` },
      { type: 'base', value: mods[ability], note: `${ability.toUpperCase()} modifier` },
    ];
    if (isClass && ranks > 0) contribs.push({ type: 'base', value: 3, note: 'Class skill' });
    if (sk.acp && acp.total < 0) contribs.push({ type: 'penalty', value: acp.total, note: `Armor check penalty (${acp.sources.join(', ')})` });
    if (sk.id === 'stealth' && size === 'small') contribs.push({ type: 'size', value: 4, note: 'Size (Small)' });
    // Fly is the other size-modified skill (Small +2, per the skill's own Modifiers table). Stealth
    // had its size line and Fly did not, which is the sort of gap one-of-a-pair invites.
    if (sk.id === 'fly' && size === 'small') contribs.push({ type: 'size', value: 2, note: 'Size (Small)' });
    // Intimidating Prowess adds the Strength modifier to Intimidate on top of Charisma — an ability
    // *modifier* the flat-bonus effect model can't express, so it is gated here where mods are known.
    if (sk.id === 'intimidate' && featIds.includes('intimidating-prowess') && mods.str !== 0)
      contribs.push({ type: 'untyped', value: mods.str, note: 'Intimidating Prowess (Str)' });
    // `skill:all` is the across-the-board bonus (Prayer), mirroring how `save:all` already works.
    contribs.push(...unconds(`skill:${sk.id}`), ...unconds('skill:all'));
    stats[`skill:${sk.id}`] = makeStat(`skill:${sk.id}`, sk.name, contribs, [...conds(`skill:${sk.id}`), ...conds('skill:all')]);
    if (swap) {
      const up = (a: Ability) => a.toUpperCase();
      const own = `${up(sk.ability)} ${fmtSigned(mods[sk.ability])}`;
      const theirs = `${up(swap.ability)} ${fmtSigned(mods[swap.ability])}`;
      const tail = swap.caveat ? `; ${swap.caveat}` : '';
      stats[`skill:${sk.id}`].annotations.push(swapped
        ? `${swap.trait}: ${theirs} in place of ${own}${tail}`
        : `${swap.trait}: ${theirs} does not beat ${own}, not applied`);
    }
  }
  const skillRanksSpent = Object.values(dec.skillRanks).reduce((a, b) => a + b, 0);

  // Land speed reduction from medium/heavy armor or a medium/heavy load (PF1e), unless the race
  // is exempt (Slow and Steady). Reduction = round-down-to-5(base / 3); e.g. 30→20, 20→15.
  const armorForSpeed = doc.equipped.armor ? C.armorById.get(doc.equipped.armor) : null;
  const encumberingArmor = armorForSpeed?.category === 'medium' || armorForSpeed?.category === 'heavy';
  const encumberingLoad = loadLabel === 'Medium' || loadLabel === 'Heavy' || loadLabel === 'Overloaded';
  const baseSpeed = race?.speed ?? 30;
  const speedReduced = !race?.speedNeverReduced && (encumberingArmor || encumberingLoad);
  const reducedSpeed = speedReduced ? armorSlowedSpeed(baseSpeed) : baseSpeed;
  // Speed-boosting items (boots of striding and springing) add on top, after any armor/load
  // reduction — the reduction is computed from base land speed, not from the boosted figure.
  const speedBonus = stack(unconds('speed')).total;
  // Fleet: +5 ft per instance while in light or no armour and no more than a light load — a
  // condition the flat-bonus effect model can't express, so it is gated here where armour and
  // load are known. The feat may be taken more than once, so it counts instances.
  const armorLightOrNone = !armorForSpeed || armorForSpeed.category === 'light';
  const fleetCount = featParams.filter((f) => f.featId === 'fleet').length;
  const fleetBonus = armorLightOrNone && !encumberingLoad ? 5 * fleetCount : 0;
  const effectiveSpeed = reducedSpeed + speedBonus + fleetBonus;
  // A monk's or brawler's flurry, for the unarmed strike and monk weapon lines. A monk loses his in
  // armor, with a shield, or under a medium or heavy load, which is known only from here on.
  const flurry = classFlurry(classes, bab, monkFlurryBar(doc, encumberingLoad));
  // Medium/heavy armour or load slows every movement mode, not just the land speed, by the same
  // one-third step (fly 60 → 40, swim 30 → 20). Display only, like the land figure.
  const reduceMode = (v: number) => (speedReduced ? armorSlowedSpeed(v) : v);
  const otherSpeeds: Record<string, number> = race?.speeds
    ? Object.fromEntries(Object.entries(race.speeds).map(([k, v]) => [k, reduceMode(v)]))
    : {};

  // ---- Gold ----
  // A character built above 1st level uses Character Wealth by Level, not the class's 1st-level
  // starting roll. Trait gold (Rich Parents) only ever replaces the 1st-level figure.
  let startGold = klass?.startingGold ?? 0;
  for (const tid of dec.traits) {
    const t = C.traitById.get(tid);
    if (t?.bonusGold) startGold = t.bonusGold;
  }
  startGold = klass ? startingWealth(level, startGold) : startGold;
  // Treasure from play sits outside the by-level baseline: it survives a level change, and a
  // negative figure covers gold spent or lost away from the shop.
  startGold += dec.bonusGold;
  // Masterwork/magic upgrades are a declarative property of an owned item rather than a purchase
  // transaction, so their cost is derived here — toggling an enhancement off refunds it.
  const qualitySpend = Object.entries(itemQuality(doc)).reduce((sum, [id, q]) => {
    const kind = C.weaponById.has(id) ? 'weapon' : C.armorById.has(id) ? 'armor' : null;
    if (!kind || !(doc.purchases[id] ?? 0)) return sum;
    // A composite bow's Strength rating is priced per point of rating by the bow, not by the
    // enhancement curve, so it is charged alongside rather than through qualityCost.
    return sum + qualityCost(kind, q, propertyPrice)
      + strRatingCost(q, C.weaponById.get(id)?.composite?.costPerPoint);
  }, 0);
  // Worn items are charged whether or not a slot conflict suppresses them — you still bought them.
  const wornSpend = wornItems(doc).reduce((sum, item) => sum + item.cost, 0);
  // `?? 0` guards imported documents that omit goldSpent — without it the whole gold figure
  // silently becomes NaN rather than merely being wrong.
  const gold = Math.round((startGold - (doc.goldSpent ?? 0) - qualitySpend - wornSpend) * 100) / 100;

  // ---- Caster level + spell slots, per casting class ----
  // A wizard 5 / cleric 2 casts as *both* a 5th-level wizard and a 2nd-level cleric; there is no
  // single merged progression, so each casting class gets its own block.
  const casting: CastingBlock[] = classes.flatMap((c) => {
    const csc = c.klass.spellcasting;
    if (!csc) return [];
    const table = spellTableFor(csc);
    const slots = spellSlotsPerDay(table, c.levels, mods[csc.ability], csc.diminished);
    // Domain (cleric) and specialist-school (non-universalist wizard) grant one bonus slot per spell
    // level, restricted to a domain spell / a specialty-school spell. Modelled as its own slot
    // (rather than the old +1 to the count), so the restriction can actually be enforced.
    // Gate on the *effective* class still offering the pick: an archetype that drops the arcane school
    // outright (Spell Sage) must not hand out a specialist bonus slot off a stale school decision.
    // Archetypes that merely narrow the pick (one domain instead of two) keep the id, so keep the slot.
    const offers = (choiceId: string) => (c.klass.choices ?? []).some((ch) => ch.id === choiceId);
    const hasDomains = c.klass.id === 'cleric' && offers('domains') && (dec.classChoices['domains']?.length ?? 0) > 0;
    // Not gated on the wizard specifically: the School Savant arcanist takes an arcane school via its
    // archetype and gets the same one-restricted-spell-per-level slot.
    const isSpecialist = offers('school') && (dec.classChoices['school']?.length ?? 0) > 0 && !(dec.classChoices['school'] ?? []).includes('universalist');
    let bonusSlot: CastingBlock['bonusSlot'];
    if (hasDomains) {
      const doms = (dec.classChoices['domains'] ?? []).map((id) => C.domainById.get(id)).filter(Boolean) as C.DomainDef[];
      // allowedByLevel[L] = the union of the chosen domains' spells at spell level L (skipping the
      // levels whose domain spell isn't in the catalogue yet).
      const allowedByLevel: string[][] = [];
      for (let L = 1; L <= 9; L++) {
        allowedByLevel[L] = [...new Set(doms.map((d) => d.spells[L - 1]).filter((x): x is string => !!x))];
      }
      const aligned = doms.map((d) => C.ALIGNMENT_DOMAINS[d.id]).filter(Boolean);
      bonusSlot = {
        kind: 'domain', label: 'Domain', allowedByLevel,
        ...(aligned.length ? { onlyAligned: { 'align-weapon': aligned, 'summon-monster-ix': aligned } } : {}),
      };
    } else if (isSpecialist) {
      const schoolName = C.schoolById.get((dec.classChoices['school'] ?? [])[0])?.name ?? 'School';
      bonusSlot = { kind: 'school', label: schoolName, school: schoolName };
    }
    const deity = C.deityById.get(dec.deityId ?? '');
    const barred = opposedAlignments(c.klass, dec.alignment, deity);
    const opposedSpells: NonNullable<CastingBlock['opposedSpells']> = {};
    for (const s of C.SPELLS) {
      const clash = opposedSpell(s, c.klass, dec.alignment, deity);
      if (clash) opposedSpells[s.id] = clash;
    }
    return [{
      classId: c.klass.id,
      className: c.klass.name,
      kind: csc.kind,
      ability: csc.ability,
      list: csc.list,
      casterLevel: casterLevel(csc.progression ?? 'full', c.levels),
      slots,
      known: csc.kind === 'spontaneous' ? spellsKnownPerLevel(table, c.levels, csc.diminishedKnown) : undefined,
      // Only the arcanist prepares a different number of spells than it can cast.
      ...(spellsPreparedPerLevel(table, c.levels).length
        ? { preparedPerLevel: spellsPreparedPerLevel(table, c.levels) }
        : {}),
      // Each class's DC uses its own casting ability.
      dcBase: 10 + mods[csc.ability],
      ...(Object.keys(opposedSpells).length ? { opposedSpells } : {}),
      ...(barred.length ? { opposedAlignments: barred } : {}),
      ...(bonusSlot ? { bonusSlot } : {}),
      ...(csc.diminished ? { diminished: true } : {}),
      ...(csc.diminishedKnown ? { diminishedKnown: true } : {}),
    }];
  });
  // The primary casting class, kept for the single-caster views that show one number.
  const sc = klass?.spellcasting;
  const primaryCasting = casting.find((b) => b.classId === klass?.id) ?? casting[0];
  const spellSlots = primaryCasting?.slots;
  const spellsKnown = primaryCasting?.known;

  // ---- Per-level advancement table ----
  const featSlotKeys = featSlots(dec, race, level);
  // BAB and saves are the *running totals* at each character level, so a multiclass table reads
  // as the character's actual numbers rather than one class's column.
  const progression: ProgressionRow[] = [];
  if (classes.length) {
    for (let l = 1; l <= level; l++) {
      const kl = classAt(l);
      const soFar = classBreakdown(dec, l).map((c) => ({ bab: c.klass.bab, goodSaves: c.klass.goodSaves, levels: c.levels }));
      const clsLevel = kl ? classLevelAt(dec, kl.id, l) : 0;
      progression.push({
        level: l,
        ...(kl ? { className: kl.name, classId: kl.id, classLevel: clsLevel } : {}),
        bab: sumBab(soFar),
        fort: sumSave('fort', soFar),
        ref: sumSave('ref', soFar),
        will: sumSave('will', soFar),
        // Features gained at this character level are the ones this class grants at its own level
        // (through the archetype, if any belongs to that class).
        features: kl ? classFeaturesUpTo(effectiveClass(kl, dec), clsLevel, dec).filter((f) => f.level === clsLevel).map((f) => f.name) : [],
        featSlots: featSlotKeys.filter((fs) => fs.charLevel === l).map((fs) => fs.label),
        abilityIncrease: dec.abilityIncreases[l],
        hp: l === 1
          ? (dec.hpRolls[1] ?? kl?.hitDie ?? 0)
          : (dec.hpRolls[l] ?? (kl ? fixedHpPerLevel(kl.hitDie) : 0)),
      });
    }
  }

  // Highest spell level with at least one slot per day (0 if not a caster).
  const maxSpellLevel = spellSlots ? spellSlots.reduce((m: number, n: number, i: number) => (n > 0 ? i : m), 0) : 0;

  // ---- Spell save DC ----
  // The per-spell DC is this + the spell's level; Spell Focus adds on top for its school only, so
  // those stay alongside the stat rather than folded into a single number.
  const spellFocus = spellFocusBonuses(doc, dec, level);
  if (sc) {
    stats['spell:dc'] = makeStat('spell:dc', 'Spell save DC (+ spell level)', [
      { type: 'base', value: 10, note: 'Base' },
      { type: 'base', value: mods[sc.ability], note: `${sc.ability.toUpperCase()} modifier` },
      ...unconds('spell:dc'),
    ], spellFocus.map((f) => ({ note: 'Spell Focus', value: f.bonus, condition: `vs ${f.school} spells` })));
  }

  // ---- Slots + issues ----
  const { slots, issues } = buildSlotsAndIssues(doc, dec, {
    race, klass, abilities, mods, predCtx, skillRanksTotal, skillRanksSpent,
    standard, alternates, gold, load, carry, activeAcp: acp.total, level,
    spellSlots, spellsKnown, maxSpellLevel,
  });

  const steps = deriveSteps(klass, spellsKnown);

  const summaryLine = [
    dec.alignment ?? '',
    race?.name ?? '',
    // "Fighter 5 / Wizard 1" for a multiclass character, in the order the classes were taken.
    classes.map((c) => `${c.klass.name} ${c.levels}`).join(' / '),
  ].filter(Boolean).join(' ');

  // Weapon Finesse can arrive three ways: the feat, a rogue's Finesse Rogue talent (standard finesse),
  // or a swashbuckler's Swashbuckler Finesse class feature (light + one-handed piercing).
  const finesseGrant: FinesseGrant = {
    standard: featIds.includes('weapon-finesse') || activeClassChoiceIds(dec, level).has('finesse-rogue'),
    swashbuckler: allClassFeatures(dec, level, false).some((f) => f.id === 'swb-finesse'),
  };

  const blessings = gatherBlessings(classes, dec, mods.wis);

  const weaponLines = weaponAttacks(doc, stats, bab, mods.str, mods.dex, size, finesseGrant, weaponFeatBonuses(featParams), itemQuality(doc), new Set(featIds), prof,
    unarmedStrike(classes, new Set(featIds), featParams, size, flurry), flurry.flurry);

  const sheet: Sheet = {
    level,
    stats, skillIds, classSkillIds, acpSkillIds, skillAbility,
    skillRanksTotal, skillRanksSpent,
    ...(favoredClassAlt ? { favoredClassAlt } : {}),
    gold,
    // The three lifting figures come straight off the maximum load by the published
    // multipliers, so the printed sheet never has to multiply anything itself.
    load: {
      current: load, light: carry.light, medium: carry.medium, heavy: carry.heavy, label: loadLabel,
      liftOverHead: carry.heavy, liftOffGround: carry.heavy * 2, dragPush: carry.heavy * 5,
    },
    speed: { base: effectiveSpeed, ...(speedReduced ? { reducedFrom: baseSpeed + speedBonus } : {}), ...otherSpeeds },
    spellFocus,
    casting,
    ...(primaryCasting && primaryCasting.casterLevel > 0
      ? { casterLevel: primaryCasting.casterLevel, spellSlots }
      : {}),
    ...(spellsKnown && spellsKnown.length ? { spellsKnown } : {}),
    progression,
    // The blessing pool rides with the class pools, so Rest restores it and the playstyle brief
    // counts it; the play mat draws it beside the powers that spend it.
    pools: [
      ...classes.flatMap((c) => classPools(c.klass, c.levels, mods)),
      ...(blessings ? [{ id: blessings.poolId, name: 'Blessings', max: blessings.perDay, unit: 'uses' as const }] : []),
    ],
    attacks: [
      ...weaponLines,
      ...naturalAttacks(dec, stats, bab, mods.str, new Set(featIds), doc.play),
    ],
    combatOptions: {
      canPowerAttack: featIds.includes('power-attack'),
      canTwoWeapon: Boolean(doc.equipped.mainHand && doc.equipped.offHand),
    },
    defenses: gatherDefenses(dec, classes, doc.play),
    grantedFeats: allGrantedFeats(dec, level, (doc.decisions['feat-params'] as Record<string, string>) ?? {}),
    feats: featIds,
    inventory,
    worn: wornBlock(doc, weaponLines, casting),
    ...gatherInnate(dec, level, mods.cha),
    ...(blessings ? { blessings } : {}),
    // A familiar reads most of its block off its master, so this has to come after the character's
    // own hit points, base attack and base saves are settled.
    companions: resolveCompanions(dec, level, {
      masterHp: stats['hp:max']?.total ?? 0,
      masterLevel: level,
      masterBab: bab,
      masterSaves: {
        fort: sumSave('fort', saveInput), ref: sumSave('ref', saveInput), will: sumSave('will', saveInput),
      },
    }, doc.play?.companions ?? {}),
    summaryLine,
  };
  return { sheet, slots, issues, steps };
}

function fmtSigned(v: number): string { return v >= 0 ? `+${v}` : `−${Math.abs(v)}`; }

/** Every feat the character actually has (chosen in a live slot, or class-granted), paired with its
 *  chosen parameter. Values are catalogue ids; a legacy display name is tolerated and mapped back. */
function activeFeatParams(doc: CharacterDoc, dec: Decisions, level: number): { featId: string; param: string | null }[] {
  const params = (doc.decisions['feat-params'] as Record<string, string>) ?? {};
  const race = dec.raceId ? C.raceById.get(dec.raceId) : undefined;
  const slotKeys = new Set(featSlots(dec, race, level).map((s) => s.key));
  const out: { featId: string; param: string | null }[] = [];
  for (const [key, fid] of Object.entries(dec.feats)) {
    if (!fid || !slotKeys.has(key)) continue;
    out.push({ featId: fid, param: normalizeParam(fid, params[key]) });
  }
  // Granted feats come from every class, each at its own class level.
  for (const c of classBreakdown(dec, level)) {
    for (const g of c.klass.grantedFeats ?? []) {
      if (g.level > c.levels) continue;
      out.push({ featId: g.feat, param: normalizeParam(g.feat, params[grantedParamKey(g.feat, g.level)]) });
    }
  }
  // Talent-granted feats (Weapon Training → Weapon Focus) carry their weapon choice the same way.
  for (const g of talentGrantedFeats(dec, level))
    out.push({ featId: g.featId, param: g.param ? normalizeParam(g.featId, params[g.param.key]) : null });
  // Race-trait-granted feats (half-elf Adaptability → Skill Focus) carry their parameter too.
  for (const g of raceGrantedFeats(dec))
    out.push({ featId: g.featId, param: g.param ? normalizeParam(g.featId, params[g.param.key]) : null });
  // Source-feature grants (single or a resolved choice) contribute their feat and any parameter.
  for (const g of sourceGrantedFeats(dec, level, params))
    if (g.featId) out.push({ featId: g.featId, param: g.param ? normalizeParam(g.featId, params[g.param.key]) : null });
  return out;
}

/** Params are stored as catalogue ids. Docs saved before that change hold the display name, so fall
 *  back to a name lookup rather than silently dropping the user's pick. */
function normalizeParam(featId: string, raw: string | undefined): string | null {
  if (!raw) return null;
  const opts = C.featById.get(featId)?.param?.options;
  if (!opts) return raw;
  if (opts.some((o) => o.id === raw)) return raw;
  return opts.find((o) => o.name === raw)?.id ?? raw;
}

/** Effects from parameterised feats that land on a named stat. Weapon feats are handled separately
 *  (they apply per attack line, not to a stat); this covers the skill-targeted ones. */
function paramFeatEffects(doc: CharacterDoc, dec: Decisions, level: number): Effect[] {
  const out: Effect[] = [];
  for (const { featId, param } of activeFeatParams(doc, dec, level)) {
    if (!param) continue;
    if (featId === 'skill-focus') {
      // +3, rising to +6 once you have 10 ranks in that skill.
      const value = (dec.skillRanks[param] ?? 0) >= 10 ? 6 : 3;
      out.push({ target: `skill:${param}`, type: 'untyped', value, note: 'Skill Focus' });
    }
  }
  return out;
}

/** Spell-save-DC bonuses per school, from Spell Focus and Greater Spell Focus. */
function spellFocusBonuses(doc: CharacterDoc, dec: Decisions, level: number): { school: string; bonus: number }[] {
  const map = new Map<string, number>();
  for (const { featId, param } of activeFeatParams(doc, dec, level)) {
    if (!param) continue;
    if (featId === 'spell-focus' || featId === 'greater-spell-focus') {
      map.set(param, (map.get(param) ?? 0) + 1);
    }
  }
  return [...map.entries()]
    .map(([school, bonus]) => ({ school: C.schoolById.get(school)?.name ?? school, bonus }))
    .sort((a, b) => a.school.localeCompare(b.school));
}

/** Per-weapon attack/damage bonuses from weapon-parameterised feats. Keyed by weapon id. */
interface WeaponFeatBonus { attack: number; damage: number; attackLines: BreakdownLine[]; damageLines: BreakdownLine[]; doublesThreat: boolean }

const WEAPON_FEAT_BONUSES: Record<string, { attack?: number; damage?: number }> = {
  'weapon-focus': { attack: 1 },
  'greater-weapon-focus': { attack: 1 },
  'weapon-specialization': { damage: 2 },
  'greater-weapon-specialization': { damage: 2 },
};

function weaponFeatBonuses(entries: { featId: string; param: string | null }[]): Map<string, WeaponFeatBonus> {
  const map = new Map<string, WeaponFeatBonus>();
  for (const { featId, param } of entries) {
    if (!param) continue;
    const spec = WEAPON_FEAT_BONUSES[featId];
    // Improved Critical widens the chosen weapon's threat range rather than adding a flat bonus,
    // so it rides the same per-weapon map as the Weapon Focus line without an attack/damage value.
    const isImprovedCrit = featId === 'improved-critical';
    if (!spec && !isImprovedCrit) continue;
    const name = C.featById.get(featId)?.name ?? featId;
    const cur = map.get(param) ?? { attack: 0, damage: 0, attackLines: [], damageLines: [], doublesThreat: false };
    if (spec?.attack) { cur.attack += spec.attack; cur.attackLines.push({ label: name, value: spec.attack }); }
    if (spec?.damage) { cur.damage += spec.damage; cur.damageLines.push({ label: name, value: spec.damage }); }
    if (isImprovedCrit) cur.doublesThreat = true;
    map.set(param, cur);
  }
  return map;
}

/** Everything the character is carrying, with play-time quantities and charges applied.
 *  Consumed items drop out of the load, so spending torches or drinking potions lightens you. */
function buildInventory(doc: CharacterDoc): InventoryItem[] {
  const consumed = doc.play?.consumed ?? {};
  const usedCharges = doc.play?.usedCharges ?? {};
  const quality = itemQuality(doc);
  const { armor, mainHand, offHand } = doc.equipped;
  const out: InventoryItem[] = [];
  for (const [id, purchased] of Object.entries(doc.purchases)) {
    if (purchased <= 0) continue;
    const w = C.weaponById.get(id);
    const a = C.armorById.get(id);
    const g = C.gearById.get(id);
    const base = w ?? a ?? g;
    if (!base) continue;
    const kind: InventoryItem['kind'] = w ? 'weapon' : a ? 'armor' : 'gear';
    const isConsumable = !!g?.consumable;
    const qty = Math.max(0, purchased - (isConsumable ? consumed[id] ?? 0 : 0));
    const equipped: InventoryItem['equipped'] | undefined =
      id === armor ? (a?.slot === 'shield' ? 'shield' : 'armor') : id === mainHand ? 'main' : id === offHand ? 'off' : undefined;
    const maxCharges = g?.charges;
    // Masterwork / magic gear reads as "+1 Longsword" in the carried list.
    const qName = `${qualityPrefix(quality[id])}${base.name}`;
    const propNames = C.itemPropertyNames(quality[id]?.properties);
    out.push({
      id, name: qName, kind, purchased, qty,
      weightEach: base.weight,
      weight: Math.round(base.weight * qty * 100) / 100,
      consumable: isConsumable,
      ...(maxCharges ? { charges: { max: maxCharges, remaining: Math.max(0, maxCharges - (usedCharges[id] ?? 0)) } } : {}),
      ...(equipped ? { equipped } : {}),
      ...(propNames.length ? { properties: propNames } : {}),
      ...(g?.note ? { note: g.note } : {}),
    });
  }
  // Worn/wielded first, then consumables, then the rest — the order you scan at the table.
  const rank = (it: InventoryItem) => (it.equipped ? 0 : it.charges ? 1 : it.consumable ? 2 : 3);
  return out.sort((x, y) => rank(x) - rank(y) || x.name.localeCompare(y.name));
}

/** Double a weapon's threat range for keen: "×2" → "19–20/×2", "19–20/×2" → "17–20/×2". A weapon with
 *  a multiplier for each head ("×3/×4") keeps both.
 *  The multiplier is untouched — keen widens the range, it never raises the multiplier. */
export function doubleThreatRange(crit: string): string {
  const m = crit.match(/^(?:(\d+)\s*[–-]\s*20\s*\/\s*)?(×\d+(?:\/×\d+)?)$/);
  if (!m) return crit;
  const low = m[1] ? Number(m[1]) : 20;
  const widened = 20 - (20 - low + 1) * 2 + 1; // 20 → 19–20; 19 → 17–20; 18 → 15–20
  return `${widened}–20/${m[2]}`;
}

/** Iterative attack bonuses from a primary bonus and BAB: +6 → [6,1], +11 → [11,6,1], etc. */
export function iterativeBonuses(primary: number, bab: number): number[] {
  const count = Math.max(1, Math.min(4, Math.floor((bab + 4) / 5)));
  return Array.from({ length: count }, (_, i) => primary - 5 * i);
}

/** A flurry's attack bonuses: the BAB iteratives, with the first `extra` of them doubled — one extra
 *  attack as Two-Weapon Fighting, two as Improved, three as Greater. Monk 8 at +6: [6, 6, 1, 1]. */
export function flurryBonuses(primary: number, bab: number, extra: number): number[] {
  return iterativeBonuses(primary, bab).flatMap((b, i) => (i < extra ? [b, b] : [b]));
}

/** Ready-to-use attack lines for the character's wielded/carried weapons: the iterative sequence,
 *  Strength-scaled damage, the weapon's own dice/crit, and any weapon-parameterised feat bonuses
 *  (Weapon Focus & co.) that name this specific weapon. Magic enhancement is still not modelled. */
/** Penalty on attack rolls for using a weapon you are not proficient with. */
export const NON_PROFICIENT_PENALTY = -4;

/** A thrown weapon reaches five range increments; a projectile weapon reaches ten. */
export const THROWN_MAX_INCREMENTS = 5;

/** What the character may wield without penalty. Assembled once per resolve, because it draws on
 *  class proficiency lists, racial Weapon Familiarity, and Exotic Weapon Proficiency picks. */
interface ProficiencyCtx {
  /** Weapon groups the classes grant outright ('simple', 'martial'). */
  groups: Set<string>;
  /** Specific weapon ids granted by a class list, a racial trait, or a feat. */
  weapons: Set<string>;
  /** Exotic weapons a racial familiarity reclassifies as martial. */
  asMartial: Set<string>;
  /** Armour categories a class list or an Armor/Shield Proficiency feat grants. Matched against an
   *  `ArmorDef.category`, which is the same vocabulary. */
  armor: Set<C.ArmorCategory>;
}

/** The proficiency feats, each granting exactly one armour category. No cascade is needed: Armor
 *  Proficiency (Heavy) requires (Medium) requires (Light), and Tower Shield Proficiency requires
 *  Shield Proficiency, so the prerequisite chain already puts the lighter categories in the set. */
const ARMOR_PROFICIENCY_FEATS: Record<string, C.ArmorCategory> = {
  'armor-proficiency-light': 'light',
  'armor-proficiency-medium': 'medium',
  'armor-proficiency-heavy': 'heavy',
  'shield-proficiency': 'shield',
  'tower-shield-proficiency': 'tower-shield',
};

function proficiencyCtx(dec: Decisions, classes: ClassEntry[], featParams: { featId: string; param: string | null }[]): ProficiencyCtx {
  const groups = new Set<string>();
  const weapons = new Set<string>();
  const asMartial = new Set<string>();
  const armor = new Set<C.ArmorCategory>();
  for (const c of classes) {
    for (const entry of c.klass.proficiencies.weapons) {
      // The lists mix group names with specific weapon ids.
      if (entry === 'simple' || entry === 'martial' || entry === C.FIREARM_GROUP_ID) groups.add(entry);
      else weapons.add(entry);
    }
    // A multiclass character keeps every proficiency either class grants, so these union.
    for (const cat of c.klass.proficiencies.armor) armor.add(cat);
  }
  const { standard, alternates } = activeRacialTraits(dec);
  for (const t of [...standard, ...alternates]) {
    for (const id of t.weaponFamiliarity?.proficient ?? []) weapons.add(id);
    for (const id of t.weaponFamiliarity?.martial ?? []) asMartial.add(id);
  }
  for (const f of featParams) {
    const armorCat = ARMOR_PROFICIENCY_FEATS[f.featId];
    if (armorCat) { armor.add(armorCat); continue; }
    // Simple Weapon Proficiency grants the whole simple group; the others name one weapon.
    if (f.featId === 'simple-weapon-proficiency') { groups.add('simple'); continue; }
    if (f.featId === 'martial-weapon-proficiency' && f.param) { weapons.add(f.param); continue; }
    // Exotic Weapon Proficiency names one weapon, except for firearms — that pick grants the group.
    if (f.featId !== 'exotic-weapon-proficiency' || !f.param) continue;
    if (f.param === C.FIREARM_GROUP_ID) groups.add(C.FIREARM_GROUP_ID);
    else weapons.add(f.param);
  }
  return { groups, weapons, asMartial, armor };
}

/** "When employing a tower shield in combat, you take a −2 penalty on attack rolls because of the
 *  shield's encumbrance." Its own rule, not a proficiency one — it applies to a fighter too. */
export const TOWER_SHIELD_ATTACK_PENALTY = -2;

/** Penalties on every attack roll that come from what the character is wearing.
 *
 *  The proficiency rule: "A character who is wearing armor with which he is not proficient applies
 *  its armor check penalty to attack rolls." Body armour and shield are judged separately, and both
 *  apply — a wizard in full plate holding a heavy steel shield takes each. Three details matter:
 *  the penalty is the armour's *own* check penalty after any masterwork/magic reduction, not the
 *  worse-of figure the skills use; a *load's* check penalty is not armour and never reaches an
 *  attack roll; and a zero-penalty suit (padded, leather) costs a non-proficient wearer nothing
 *  here, which is correct — it still costs them the arcane spell failure they always had.
 *
 *  Separately, a tower shield penalises its wielder whether or not they are proficient. */
function armorAttackPenalties(doc: CharacterDoc, prof: ProficiencyCtx): Contribution[] {
  const out: Contribution[] = [];
  const quality = itemQuality(doc);
  // The same two slots the armour check penalty reads: a shield lives in the off hand.
  for (const slot of [doc.equipped.armor, doc.equipped.offHand]) {
    const a = slot ? C.armorById.get(slot) : null;
    if (!a) continue;
    if (a.category === 'tower-shield')
      out.push({ type: 'penalty', value: TOWER_SHIELD_ATTACK_PENALTY, note: `${a.name} (encumbrance)` });
    if (prof.armor.has(a.category)) continue;
    const acp = Math.min(0, a.acp + armorCheckPenaltyReduction(quality[slot!]));
    if (acp < 0) out.push({ type: 'penalty', value: acp, note: `Not proficient with ${a.name}` });
  }
  return out;
}

/** What a firearm does that no other weapon does. None of this is a bonus — it changes which AC
 *  you roll against, how far you can shoot, and what happens on a natural 1 — so it stays notes
 *  on the attack line rather than being folded into a total the engine cannot know is right. */
function firearmNotes(w: C.WeaponDef, proficient: boolean): string[] {
  const f = w.firearm;
  if (!f) return [];
  const notes: string[] = [];
  const maxIncrements = f.era === 'early' ? 5 : 10;
  const touchIncrements = f.era === 'early' ? 1 : 5;
  if (w.range) {
    const touch = w.range * touchIncrements;
    notes.push(`${f.era === 'early' ? 'Early' : 'Advanced'} firearm: resolves against touch AC within ${touch} ft`
      + `${touchIncrements > 1 ? ` (${touchIncrements} range increments)` : ''}, then normally at −2 per further increment.`
      + ` Maximum range ${w.range * maxIncrements} ft.`);
    notes.push('Touch-AC shots are not touch attacks for feats such as Deadly Aim.');
  }
  notes.push(`Misfire ${f.misfire}: the shot misses and the firearm gains the broken condition`
    + ` (−2 attack, half damage, misfire value +4)${f.burst ? `; a misfire while broken makes it explode in a ${f.burst} ft burst` : ''}.`);
  const reload = f.era === 'advanced'
    ? 'a move action to reload to full capacity'
    : `${f.grip === 'one' ? 'a standard action' : 'a full-round action'} to reload each barrel`;
  notes.push(`Capacity ${f.capacity}; ${reload}. Loading provokes, and needs a free hand.`);
  if (f.grip === 'two') notes.push('Two-handed firearm: −4 on the attack roll if fired one-handed.');
  if (f.scatter) {
    notes.push(f.scatter.cone
      ? `Scatter: instead of a bullet, fire pellets in a ${f.scatter.cone} ft cone — a separate attack roll at −2 against each creature, with no precision damage.`
      : 'Scatter: instead of a bullet, fire pellets in a cone — a separate attack roll at −2 against each creature, with no precision damage.');
  }
  if (!proficient) notes.push('Not proficient: shots you load also take +4 to the misfire value.');
  return notes;
}

function isProficientWith(w: C.WeaponDef, p: ProficiencyCtx): boolean {
  if (p.weapons.has(w.id)) return true;
  // Racial familiarity reclassifies an exotic weapon as martial — which only helps if the
  // character's class actually grants martial proficiency.
  const group = p.asMartial.has(w.id) ? 'martial' : w.group;
  return p.groups.has(group);
}

/** How a character came by Weapon Finesse. Standard finesse (the feat, or a rogue's Finesse Rogue
 *  talent) covers light weapons plus the rapier, whip, and spiked chain the feat names. Swashbuckler
 *  Finesse instead covers light weapons and every one-handed piercing weapon. A character with both
 *  is finessable with the union of the two. */
interface FinesseGrant { standard: boolean; swashbuckler: boolean; }
const FINESSABLE_NON_LIGHT = new Set(['rapier', 'whip', 'spiked-chain']);
function isFinessable(w: C.WeaponDef, grant: FinesseGrant): boolean {
  if (w.hands === 'light') return grant.standard || grant.swashbuckler;
  if (grant.standard && FINESSABLE_NON_LIGHT.has(w.id)) return true;
  if (grant.swashbuckler && w.hands === 'one' && w.dmgType.includes('P')) return true;
  return false;
}

/** Unarmed strike damage for a monk or brawler, by class level band (1–3, 4–7, 8–11, 12–15, 16–19,
 *  20). The two classes print the same table. */
const CLASS_UNARMED_DAMAGE: Record<'small' | 'medium', string[]> = {
  medium: ['1d6', '1d8', '1d10', '2d6', '2d8', '2d10'],
  small: ['1d4', '1d6', '1d8', '1d10', '2d6', '2d8'],
};
const CLASS_UNARMED_FEATURES = new Set(['monk-unarmed', 'brawl-unarmed']);

/** The character's unarmed strike, as the stand-in weapon its attack line is built from, plus what
 *  the line needs to say about it. */
interface UnarmedStrike {
  weapon: C.WeaponDef;
  /** The die already sized for the character (the class tables print Small values of their own). */
  die: string;
  /** A monk's or brawler's unarmed strike "is treated as both a manufactured weapon and a natural
   *  weapon" for spells that improve either; anyone else's is a natural weapon only. */
  countsAsWeapon: boolean;
  notes: string[];
}

/** A monk's flurry of blows or a brawler's flurry, made with unarmed strikes and monk weapons. */
interface Flurry {
  name: string;
  /** The BAB the flurry's iteratives come from. A monk's monk levels count in full for it. */
  bab: number;
  /** Extra attacks at the top of the sequence: 1, then 2 at 8th, then 3 at 15th. */
  extra: number;
  notes: string[];
}

/** Why a monk can't flurry right now — armour, a shield, or a medium or heavy load — or null. */
function monkFlurryBar(doc: CharacterDoc, encumberingLoad: boolean): string | null {
  if (doc.equipped.armor && C.armorById.get(doc.equipped.armor)) return 'wearing armor';
  const off = doc.equipped.offHand ? C.armorById.get(doc.equipped.offHand) : undefined;
  if (off && (off.category === 'shield' || off.category === 'tower-shield')) return 'using a shield';
  if (encumberingLoad) return 'carrying a medium or heavy load';
  return null;
}

/** The flurry that gives the most attacks (then the higher bonus), between a monk's and a
 *  brawler's, for a character with either. `note` says why a monk has none right now. */
function classFlurry(classes: ClassEntry[], bab: number, monkBar: string | null): { flurry?: Flurry; note?: string } {
  const extraAt = (level: number) => (level >= 15 ? 3 : level >= 8 ? 2 : 1);
  const options: Flurry[] = [];
  let note: string | undefined;
  for (const c of classes) {
    const feats = classFeaturesUpTo(c.klass, c.levels);
    if (feats.some((f) => f.id === 'monk-flurry')) {
      if (monkBar) { note = `No flurry of blows while ${monkBar}.`; continue; }
      // "The monk's base attack bonus from his monk class levels is equal to his monk level";
      // other classes' BAB adds on as usual.
      const others = classes.filter((o) => o !== c)
        .map((o) => ({ bab: o.klass.bab, goodSaves: o.klass.goodSaves, levels: o.levels }));
      const fb = sumBab(others) + c.levels;
      const extra = extraAt(c.levels);
      options.push({
        name: 'Flurry of blows', bab: fb, extra,
        notes: [
          `Flurry of blows (full attack): monk level counts as BAB${fb > bab ? ` (+${fb})` : ''}, ${extra === 1 ? 'one extra attack' : `${extra} extra attacks`}, and −2 on every attack.`,
          'Full Str to damage on every hit. Lost in armor, with a shield, or under a medium or heavy load.',
        ],
      });
    }
    if (feats.some((f) => f.id === 'brawl-flurry')) {
      const extra = extraAt(c.levels);
      const as = extra === 3 ? 'Greater Two-Weapon Fighting' : extra === 2 ? 'Improved Two-Weapon Fighting' : 'Two-Weapon Fighting';
      options.push({
        name: "Brawler's flurry", bab, extra,
        notes: [
          `Brawler's flurry (full attack): as ${as} with unarmed strikes and monk weapons, −2 on every attack.`,
          'Full Str to damage on every hit.',
        ],
      });
    }
  }
  const count = (f: Flurry) => flurryBonuses(0, f.bab, f.extra).length;
  const best = options.sort((a, b) => count(b) - count(a) || b.bab - a.bab)[0];
  return { flurry: best, note: best ? undefined : note };
}

/** An unarmed strike line, when one is worth showing: the character has a class unarmed strike
 *  (monk, brawler), Improved Unarmed Strike, or a weapon feat that names unarmed strike. Everyone can
 *  punch, but a wizard's sheet gains nothing from a 1d3 nonlethal line. */
function unarmedStrike(classes: ClassEntry[], featIds: Set<string>, featParams: { featId: string; param: string | null }[], size: 'small' | 'medium', flurry: { note?: string }): UnarmedStrike | null {
  // A monk/brawler multiclass uses the higher class level: whether the two add up for unarmed
  // damage is not settled by the rules.
  let best: { level: number; name: string } | null = null;
  for (const c of classes) {
    const feats = classFeaturesUpTo(c.klass, c.levels);
    if (!feats.some((f) => CLASS_UNARMED_FEATURES.has(f.id))) continue;
    if (!best || c.levels > best.level)
      best = { level: c.levels, name: c.klass.name };
  }
  const iusFeat = featIds.has('improved-unarmed-strike');
  const named = featParams.some((f) => f.param === C.UNARMED_STRIKE_ID);
  if (!best && !iusFeat && !named) return null;
  const weapon: C.WeaponDef = {
    id: C.UNARMED_STRIKE_ID, name: 'Unarmed strike', cost: 0, weight: 0,
    dmg: '1d3', crit: '×2', dmgType: 'B', group: 'simple', hands: 'light',
  };
  const notes: string[] = [];
  let die = weaponDamageForSize('1d3', size);
  if (best) {
    const band = best.level >= 20 ? 5 : best.level >= 16 ? 4 : best.level >= 12 ? 3 : best.level >= 8 ? 2 : best.level >= 4 ? 1 : 0;
    die = CLASS_UNARMED_DAMAGE[size][band];
    notes.push(`${best.name} unarmed strike: ${die} at ${best.name.toLowerCase()} level ${best.level}, adding full Str to damage with any strike.`);
  }
  if (best || iusFeat) {
    notes.push('Lethal damage, and you are always considered armed: no attack of opportunity for striking unarmed.');
  } else {
    notes.push('Without Improved Unarmed Strike: nonlethal damage (−4 to hit to deal lethal), and striking provokes an attack of opportunity.');
  }
  if (flurry.note) notes.push(flurry.note);
  return { weapon, die, countsAsWeapon: Boolean(best), notes };
}

function weaponAttacks(doc: CharacterDoc, stats: Record<string, Stat>, bab: number, strMod: number, dexMod: number, size: 'small' | 'medium', finesse: FinesseGrant, featBonuses: Map<string, WeaponFeatBonus>, quality: Record<string, ItemQuality>, featIds: Set<string>, prof: ProficiencyCtx, unarmed: UnarmedStrike | null = null, flurry?: Flurry): AttackLine[] {
  const melee = stats['attack:melee'];
  const ranged = stats['attack:ranged'];
  if (!melee || !ranged) return [];
  const seen = new Set<string>();
  const lines: AttackLine[] = [];
  // Declared combat options. Power Attack needs the feat; two-weapon penalties apply to anyone
  // wielding two weapons, with the feat only reducing them.
  const usingPowerAttack = (doc.play?.powerAttack ?? false) && featIds.has('power-attack');
  const offHandWeapon = doc.equipped.offHand ? C.weaponById.get(doc.equipped.offHand) : null;
  // Gated on actually holding two weapons: the flag can outlive the off-hand weapon (unequip it
  // while the toggle is on) and a stale flag must not penalise a single-weapon attack.
  const usingTwoWeapon = (doc.play?.twoWeapon ?? false) && Boolean(doc.equipped.mainHand && offHandWeapon);
  const twp = twoWeaponPenalties(featIds.has('two-weapon-fighting'), offHandWeapon?.hands === 'light');
  // A melee weapon with a range increment can be thrown, which is a different attack entirely:
  // it rolls off Dex rather than Str and never gets the two-handed damage multiplier. Rather than
  // annotate the melee line with rules the reader has to apply themselves, throwing gets its own
  // line — same weapon, same enhancement and feats, different numbers.
  // A flurry is made with unarmed strikes and monk weapons, never with a thrown melee weapon.
  const flurries = (w: C.WeaponDef, thrown: boolean): boolean =>
    Boolean(flurry) && !thrown && (w.id === C.UNARMED_STRIKE_ID || Boolean(w.monk));
  // `asFlurry` builds the weapon's flurry line instead: the flurry's BAB and extra attacks, −2 on
  // every attack, full Str to every hit whichever hand or hands hold it, and no two-weapon penalty,
  // since a flurry is its own full attack rather than two-weapon fighting.
  const push = (w: C.WeaponDef, slot: AttackLine['slot'], thrown: boolean, own?: UnarmedStrike, asFlurry?: Flurry): void => {
    const kind: 'melee' | 'ranged' = thrown || w.hands === 'ranged' ? 'ranged' : 'melee';
    const base = kind === 'ranged' ? ranged : melee;
    // Weapon-parameterised feats (Weapon Focus & co.) apply only to the weapon they name.
    const fb = featBonuses.get(w.id);
    // Masterwork / magic enhancement on this specific weapon.
    const q = quality[w.id];
    const qb = weaponQualityBonus(q);
    // An enhancement bonus a running effect has lent this weapon (magic weapon, scabbard of vigor). It is the same
    // bonus type as the weapon's own enhancement and as masterwork, so the higher applies, judged
    // for attack and damage apart: on a masterwork sword a +1 improves only the damage.
    const lent = (doc.play?.timers ?? [])
      .flatMap((t) => (t.weaponEnhancement?.weaponId === w.id ? [{ label: t.weaponEnhancement.source ?? t.label, bonus: t.weaponEnhancement.bonus }] : []))
      .reduce<{ label: string; bonus: number } | null>((best, l) => (!best || l.bonus > best.bonus ? l : best), null);
    const lentAttack = lent && lent.bonus > qb.attack ? lent : null;
    const lentDamage = lent && lent.bonus > qb.damage ? lent : null;
    const enhAttack = lentAttack?.bonus ?? qb.attack;
    const enhDamage = lentDamage?.bonus ?? qb.damage;
    const qualityLines: BreakdownLine[] = lentAttack ? [{ label: `${lentAttack.label} (enhancement)`, value: enhAttack }]
      : qb.attack ? [{ label: qb.label === 'mwk' ? 'Masterwork' : `Enhancement ${qb.label}`, value: qb.attack }] : [];
    const props = (q?.properties ?? []).map((id) => C.weaponPropertyById.get(id)).filter(Boolean) as C.WeaponPropertyDef[];
    // A composite bow's Strength rating both caps its damage bonus and penalises a wielder too weak
    // to draw it, so it is resolved once here and feeds both the attack and the damage lines.
    const rating = strRating(q, Boolean(w.composite));
    const bow = w.composite ? compositeBowEffect(strMod, rating) : null;
    // Power Attack is melee-only and scales with how the weapon is held; two-weapon penalties hit
    // both hands, so a carried (unwielded) weapon takes neither.
    const paScale: PowerAttackScale = asFlurry ? 'normal' : slot === 'off' ? 'half' : w.hands === 'two' ? 'oneAndHalf' : 'normal';
    const pa = usingPowerAttack && kind === 'melee' ? powerAttackAmounts(bab, paScale) : null;
    const twfPenalty = asFlurry ? 0 : usingTwoWeapon && slot === 'main' ? twp.primary : usingTwoWeapon && slot === 'off' ? twp.off : 0;
    const flurryBabLift = asFlurry ? asFlurry.bab - bab : 0;
    // Everyone is proficient with their own unarmed strike.
    const proficient = own ? true : isProficientWith(w, prof);
    // Weapon Finesse swaps Dexterity in for Strength on the attack roll (not damage) with a finessable
    // weapon. It is the wielder's option, so it is applied only when Dex is the better modifier — never
    // a penalty. Thrown lines already roll off Dex.
    const finesseAdj = kind === 'melee' && !thrown && isFinessable(w, finesse) && dexMod > strMod
      ? dexMod - strMod : 0;
    const optionLines: BreakdownLine[] = [
      ...(proficient ? [] : [{ label: 'Not proficient', value: NON_PROFICIENT_PENALTY }]),
      ...(finesseAdj ? [{ label: 'Weapon Finesse (Dex for Str)', value: finesseAdj }] : []),
      ...(pa ? [{ label: 'Power Attack', value: pa.penalty }] : []),
      ...(twfPenalty ? [{ label: slot === 'off' ? 'Two-weapon (off hand)' : 'Two-weapon (primary)', value: twfPenalty }] : []),
      ...(bow?.attack ? [{ label: `Bow rated +${rating}, above your Str`, value: bow.attack }] : []),
      ...(flurryBabLift ? [{ label: 'Monk level as BAB', value: flurryBabLift }] : []),
      ...(asFlurry ? [{ label: asFlurry.name, value: -2 }] : []),
    ];
    const attackTotal = base.total + (fb?.attack ?? 0) + enhAttack + finesseAdj + (pa?.penalty ?? 0) + twfPenalty
      + (proficient ? 0 : NON_PROFICIENT_PENALTY) + (bow?.attack ?? 0) + (asFlurry ? flurryBabLift - 2 : 0);
    // The off hand gets one attack (plus Improved/Greater), not the BAB iteratives.
    const bonuses = asFlurry ? flurryBonuses(attackTotal, asFlurry.bab, asFlurry.extra)
      : usingTwoWeapon && slot === 'off'
      ? offHandAttackBonuses(attackTotal, featIds.has('improved-two-weapon-fighting'), featIds.has('greater-two-weapon-fighting'))
      : iterativeBonuses(attackTotal, bab);
    // Speed grants one extra attack at full BAB on a full attack.
    if (props.some((p) => p.extraAttack)) bonuses.splice(1, 0, attackTotal);
    // Strength contribution, scaled by how the weapon is held; feat damage adds on top.
    let strDamage = 0;
    const notes: string[] = [...(asFlurry?.notes ?? []), ...(own?.notes ?? [])];
    if (!asFlurry && flurry && flurries(w, thrown)) notes.push(`${flurry.name} with it is listed on its own line.`);
    if (thrown || w.thrown) {
      // A thrown weapon adds Strength to damage, but never the 1½× two-handed multiplier: that
      // rule is about a weapon "you are wielding two-handed", and a thrown one has left your hands.
      // This covers both a melee weapon's thrown line and a thrown-only weapon (javelin, dart…).
      // A flurry adds full Str whichever hand throws, so a shuriken flurry is never halved.
      strDamage = slot === 'off' && !asFlurry ? strengthDamage(strMod, 'half') : strMod;
      notes.push('Thrown: rolls off Dex, adds Str to damage (no 1½× — the weapon has left your hands).');
      if (w.range) notes.push(`Maximum range ${w.range * THROWN_MAX_INCREMENTS} ft (${THROWN_MAX_INCREMENTS} range increments), at −2 per increment past the first.`);
    } else if (kind === 'ranged') {
      if (w.strToDamage) {
        // The sling and halfling sling staff are the projectile weapons that add full Strength.
        strDamage = strMod;
        notes.push(`${w.name}: Str applies to damage — slings are the exception among projectile weapons.`);
      } else if (bow) {
        strDamage = bow.damage;
        notes.push(`Composite bow rated +${rating}: it adds Str to damage up to +${rating}`
          + `${strMod > rating ? ` — your Str bonus of +${strMod} is capped here` : ''}.`);
        if (bow.attack) notes.push(`Your Str bonus is below the bow's +${rating} rating: −2 on attack rolls. A bow rated to your own Strength removes this.`);
        if (strMod < 0) notes.push('A Strength penalty applies to a composite bow\'s damage in full, whatever the rating.');
      } else {
        notes.push('Ranged: no Str to damage (composite bows, slings and thrown weapons excepted).');
      }
    } else if (asFlurry) {
      strDamage = strMod;
    } else if (slot === 'off') {
      strDamage = strengthDamage(strMod, 'half');
      notes.push(usingTwoWeapon
        ? 'Off-hand: ½× Str to damage; two-weapon penalties are folded in below.'
        : 'Off-hand: ½× Str to damage. Switch on two-weapon fighting to apply its penalties.');
    } else if (w.hands === 'two') {
      strDamage = strengthDamage(strMod, 'oneAndHalf');
      notes.push('Two-handed: 1½× Str to damage.');
    } else {
      strDamage = strMod;
    }
    // Buffs and penalties that hit weapon damage generally (Divine Favor, Sickened) ride here.
    const dmgStat = stats['damage:weapon'];
    const dmgMod = strDamage + (fb?.damage ?? 0) + enhDamage + (pa?.damage ?? 0) + (dmgStat?.total ?? 0);
    if (!proficient) {
      notes.push(w.group === 'exotic'
        ? `Not proficient: −4 to attack. ${w.name} is exotic — Exotic Weapon Proficiency removes the penalty.`
        : w.group === 'firearms'
          ? 'Not proficient: −4 to attack. Exotic Weapon Proficiency (firearms) covers every firearm at once.'
          : `Not proficient: −4 to attack. Your class does not grant ${w.group} weapons.`);
    }
    if (lent) {
      notes.push(`${lent.label}: +${lent.bonus} enhancement bonus on attack and damage while it runs.`
        + `${qb.label ? ` It does not stack with this weapon’s own ${qb.label === 'mwk' ? 'masterwork bonus' : qb.label}; the higher applies.` : ''}`);
    }
    if (fb?.doublesThreat) notes.push('Improved Critical: this weapon’s threat range is doubled (does not stack with keen).');
    if (w.note) notes.push(w.note);
    notes.push(...firearmNotes(w, proficient));
    if (kind === 'melee' && w.range) notes.push(`Can be thrown (${w.range} ft) — its thrown attack is listed separately.`);
    // Unconditional property damage rides on the damage string; conditional ones become notes.
    const extraDice = props.map((p) => p.damageDice).filter(Boolean) as string[];
    // Weapons are sized to their wielder, so a Small character's weapon rolls the Small damage die.
    const weaponDie = own ? own.die : weaponDamageForSize(w.dmg, size);
    const baseDamage = dmgMod !== 0 ? `${weaponDie}${fmtSigned(dmgMod)}` : weaponDie;
    const damage = extraDice.length ? `${baseDamage} + ${extraDice.join(' + ')}` : baseDamage;
    // Keen and Improved Critical both double the threat range, and never together — applying
    // doubleThreatRange once when either is present is exactly the "does not stack" rule.
    // Keen edge running on it is a third way to the same doubling.
    const ownKeen = Boolean(fb?.doublesThreat) || props.some((p) => p.doublesThreat);
    const lentKeen = (doc.play?.timers ?? []).find((t) => t.keenWeapon?.weaponId === w.id)?.keenWeapon?.source;
    const crit = ownKeen || lentKeen ? doubleThreatRange(w.crit) : w.crit;
    if (lentKeen) {
      notes.push(ownKeen ? `${lentKeen}: no effect, since this weapon’s threat range is already doubled and that does not stack.`
        : `${lentKeen}: threat range doubled while it runs — ${crit} rather than ${w.crit}.`);
    }
    // Every ability on the weapon says its piece here. The three that change the numbers used to
    // pass silently — the extra dice landed in the damage string, keen widened the crit and speed
    // inserted a repeated attack bonus, with nothing on the line admitting why — so each one now
    // names itself against the figure it moved.
    for (const p of props) {
      if (p.damageDice) notes.push(`${p.name}: +${p.damageDice} on every hit, already counted in the damage above.`);
      if (p.doublesThreat) notes.push(`${p.name}: threat range doubled — ${crit} rather than ${w.crit}.`);
      if (p.extraAttack) notes.push(`${p.name}: the repeated ${fmtSigned(attackTotal)} above is its extra attack, which you get only on a full attack.`);
      if (p.condition || !(p.damageDice || p.extraAttack || p.doublesThreat)) notes.push(`${p.name}: ${p.desc}`);
      if (p.restriction) notes.push(`${p.name} applies to ${p.restriction}.`);
    }
    // A Strength penalty is never scaled, so the ½×/1½× note only shows when a bonus is being scaled.
    const scaleNote = strMod > 0 && !asFlurry && slot === 'off' ? ' (½×)'
      : strMod > 0 && !asFlurry && !thrown && w.hands === 'two' ? ' (1½×)'
      : bow && strMod > rating ? ` (capped at the bow's +${rating})` : '';
    // Most projectile weapons add no Strength at all, so the row is omitted rather than shown as +0 —
    // but thrown weapons, slings and composite bows do, and for them it has to be visible.
    const showStrDamage = kind !== 'ranged' || strDamage !== 0;
    const damageLines: BreakdownLine[] = [
      ...(showStrDamage ? [{ label: `Str modifier${scaleNote}`, value: strDamage }] : []),
      ...(fb?.damageLines ?? []),
      ...(lentDamage ? [{ label: `${lentDamage.label} (enhancement)`, value: enhDamage }]
        : qb.damage ? [{ label: `Enhancement ${qb.label}`, value: qb.damage }] : []),
      ...(pa ? [{ label: `Power Attack${paScale === 'oneAndHalf' ? ' (1½×)' : paScale === 'half' ? ' (½×)' : ''}`, value: pa.damage }] : []),
      ...(dmgStat?.lines ?? []),
    ];
    const attackLines = [...base.lines, ...(fb?.attackLines ?? []), ...qualityLines, ...optionLines];
    const line: AttackLine = {
      id: w.id, name: asFlurry ? `${w.name} (${asFlurry.name.toLowerCase()})` : thrown ? `${w.name} (thrown)` : w.name,
      kind, slot, bonuses,
      ...(thrown ? { mode: 'thrown' as const } : asFlurry ? { mode: 'flurry' as const } : {}),
      attackLines,
      damage, damageLines,
      crit,
      dmgType: w.dmgType, range: w.range,
      ...(qb.label ? { qualityLabel: qb.label } : {}),
      ...(props.length ? { properties: props.map((p) => p.name) } : {}),
      ...(own && !own.countsAsWeapon ? {} : { ownEnhancement: qb.damage }),
      ...(lentAttack || lentDamage ? { lentEnhancement: `+${lent!.bonus} ${lent!.label.toLowerCase()}` } : {}),
      ...(/[PS]/.test(w.dmgType) && (!own || own.countsAsWeapon) ? { keenEdge: ownKeen ? 'no gain' as const : 'doubles' as const } : {}),
      ...(lentKeen && !ownKeen ? { lentKeen: lentKeen.toLowerCase() } : {}),
      notes,
    };
    lines.push(line);
  };
  const add = (id: string | null, slot: AttackLine['slot']): void => {
    if (!id || seen.has(id)) return;
    const w = C.weaponById.get(id);
    if (!w) return;
    seen.add(id);
    push(w, slot, false);
    if (flurry && flurries(w, false)) push(w, slot, false, undefined, flurry);
    // Melee weapons that carry a range increment (dagger, spear, trident…) get a thrown line too.
    // Weapons that are already ranged do not — a javelin is thrown in its only mode.
    if (w.hands !== 'ranged' && w.range) push(w, slot, true);
  };
  add(doc.equipped.mainHand, 'main');
  add(doc.equipped.offHand, 'off');
  for (const pid of Object.keys(doc.purchases)) add(pid, 'carried');
  if (unarmed) {
    push(unarmed.weapon, 'unarmed', false, unarmed);
    if (flurry) push(unarmed.weapon, 'unarmed', false, unarmed, flurry);
  }
  return lines;
}

/** Attack lines for a character's racial natural attacks (lizardfolk claws, tengu bite). Each is a
 *  single melee attack at the full melee bonus (no BAB iteratives). Two claws share one line — you
 *  roll it twice. Primary/secondary status, the 1½× sole-attack multiplier, the −5 secondary penalty,
 *  and the "also using a weapon" downgrade are computed here; Power Attack folds in like it does for
 *  a wielded weapon. */
function naturalAttacks(dec: Decisions, stats: Record<string, Stat>, bab: number, strMod: number, featIds: Set<string>, play: PlayState | undefined): AttackLine[] {
  const melee = stats['attack:melee'];
  if (!melee) return [];
  const race = dec.raceId ? C.raceById.get(dec.raceId) : undefined;
  if (!race) return [];
  const { standard, alternates } = activeRacialTraits(dec);
  const defs = [...standard, ...alternates].flatMap((t) => t.naturalAttacks ?? []);
  if (defs.length === 0) return [];
  const totalAttacks = defs.reduce((n, d) => n + d.count, 0);
  const withWeapon = play?.naturalWithWeapon ?? false;
  const hasMultiattack = featIds.has('multiattack');
  const usingPowerAttack = (play?.powerAttack ?? false) && featIds.has('power-attack');
  const dmgStat = stats['damage:weapon'];
  const lines: AttackLine[] = [];
  for (const d of defs) {
    const ctx: NaturalAttackContext = { primary: d.primary, sole: totalAttacks === 1, withWeapon, hasMultiattack };
    const die = naturalAttackDamageDie(d.damage, race.size);
    const strMult = naturalStrMultiplier(ctx);
    const strDamage = strengthDamage(strMod, strMult === 1.5 ? 'oneAndHalf' : strMult === 0.5 ? 'half' : 'normal');
    const penalty = naturalAttackPenalty(ctx);
    const pa = usingPowerAttack ? powerAttackAmounts(bab, naturalPowerAttackScale(ctx)) : null;
    const attackTotal = melee.total + penalty + (pa?.penalty ?? 0);
    const dmgMod = strDamage + (pa?.damage ?? 0) + (dmgStat?.total ?? 0);
    const secondary = withWeapon || !d.primary;
    const multNote = strMod <= 0 ? '' : strMult === 1.5 ? ' (1½×)' : strMult === 0.5 ? ' (½×)' : '';
    const paScaleNote = pa ? (naturalPowerAttackScale(ctx) === 'oneAndHalf' ? ' (1½×)' : naturalPowerAttackScale(ctx) === 'half' ? ' (½×)' : '') : '';
    const notes: string[] = [];
    notes.push(secondary
      ? `Secondary natural attack: −${hasMultiattack ? 2 : 5} to hit and ½× Str to damage.${withWeapon ? ' (You are also attacking with a manufactured weapon this round.)' : ''}`
      : ctx.sole
        ? 'Primary natural attack — your only one, so it adds 1½× Str to damage.'
        : 'Primary natural attack: full attack bonus and full Str to damage.');
    if (!withWeapon && d.primary) notes.push('If you also attack with a manufactured weapon this round, every natural attack becomes secondary (−5 to hit, ½× Str). Toggle it above.');
    if (hasMultiattack && secondary) notes.push('Multiattack: the secondary penalty is −2 rather than −5.');
    if (d.note) notes.push(d.note);
    const damage = dmgMod !== 0 ? `${die}${fmtSigned(dmgMod)}` : die;
    lines.push({
      id: `natural-${d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name: d.count > 1 ? `${d.name} (×${d.count})` : d.name,
      kind: 'melee', slot: 'natural', bonuses: [attackTotal],
      attackLines: [
        ...melee.lines,
        ...(penalty ? [{ label: withWeapon ? 'Secondary (with weapon)' : 'Secondary natural attack', value: penalty }] : []),
        ...(pa ? [{ label: 'Power Attack', value: pa.penalty }] : []),
      ],
      damage,
      damageLines: [
        { label: `Str modifier${multNote}`, value: strDamage },
        ...(pa ? [{ label: `Power Attack${paScaleNote}`, value: pa.damage }] : []),
        ...(dmgStat?.lines ?? []),
      ],
      crit: '×2', dmgType: d.dmgType,
      notes,
    });
  }
  return lines;
}

/** Heavy load (the maximum load) for a Medium biped, from Table: Carrying Capacity.
 *  Up to 10 it is ten pounds per point. From 11 the table runs in a cycle of ten that repeats
 *  multiplied by four — which is exactly the published "Tremendous Strength" rule: find the score
 *  between 20 and 29 with the same ones digit and multiply that row by 4 for every 10 points above
 *  it. Writing it as the cycle rather than as a literal table is what makes Strength 30+ work; the
 *  table used to stop at 25, and every score above that silently got the Strength-25 figure. */
const HEAVY_LOAD_CYCLE = [115, 130, 150, 175, 200, 230, 260, 300, 350, 400]; // Strength 11–20

export function heavyLoadFor(str: number): number {
  const s = Math.max(1, Math.floor(str));
  if (s <= 10) return s * 10;
  const tens = Math.floor((s - 11) / 10);
  return HEAVY_LOAD_CYCLE[(s - 11) % 10] * 4 ** tens;
}

function carryingCapacity(str: number, size: 'small' | 'medium'): { light: number; medium: number; heavy: number } {
  // Light and medium are a third and two thirds of the maximum, rounded down — which reproduces
  // every row of the published table exactly.
  const heavy = heavyLoadFor(str);
  const caps = { light: Math.floor(heavy / 3), medium: Math.floor((heavy * 2) / 3), heavy };
  // A Small biped carries ¾ of a Medium creature's amounts, applied per column and rounded down.
  if (size === 'small')
    return { light: Math.floor((caps.light * 3) / 4), medium: Math.floor((caps.medium * 3) / 4), heavy: Math.floor((caps.heavy * 3) / 4) };
  return caps;
}

function deriveSteps(klass?: C.ClassDef, spellsKnown?: number[]): string[] {
  // Class → Race → Basics: pick the class and race first so that by the time you reach
  // Basics the ability rows already show racial modifiers and the alignment grid already
  // knows any class constraint. The engine is order-independent (resolve() is a pure function
  // of decisions), so this array only sets the tab order and the issue-panel grouping.
  const steps = ['class', 'race', 'basics', 'advancement', 'skills', 'feats'];
  // Only classes that make a spell selection get a Spells step. Prepared-list casters (cleric,
  // druid, warpriest, alchemist) prepare from their whole list daily — nothing to choose here —
  // so they never get one.
  //
  // A spontaneous caster gets the step once it actually knows a spell. This used to test
  // `progression !== 'four'`, reasoning that the four-level casters gain nothing at 1st level —
  // true, but the builder is used at every level, and that test denied the bloodrager and vampire
  // hunter their spells-known picker *forever*. Reading the known table instead gives them no step
  // through 3rd and the right one from 4th.
  const sc = klass?.spellcasting;
  const knowsASpell = (spellsKnown ?? []).some((n) => n > 0);
  if (sc && (sc.kind === 'prepared-book' || (sc.kind === 'spontaneous' && knowsASpell))) steps.push('spells');
  steps.push('equipment', 'review');
  return steps;
}

interface SlotCtx {
  race?: C.RaceDef;
  klass?: C.ClassDef;
  abilities: Record<Ability, number>;
  mods: Record<Ability, number>;
  predCtx: PredicateCtx;
  skillRanksTotal: number;
  skillRanksSpent: number;
  standard: C.RacialTraitDef[];
  alternates: C.AltTraitDef[];
  gold: number;
  load: number;
  carry: { light: number; medium: number; heavy: number };
  activeAcp: number;
  level: number;
  spellSlots?: number[];
  spellsKnown?: number[];
  maxSpellLevel: number;
}

function buildSlotsAndIssues(
  doc: CharacterDoc, dec: Decisions, ctx: SlotCtx,
): { slots: ChoiceSlot[]; issues: Issue[] } {
  const slots: ChoiceSlot[] = [];
  const issues: Issue[] = [];
  const { race, klass, predCtx } = ctx;

  // ---------- BASICS ----------
  const method = doc.abilityMethod;
  if (method in POINT_BUY_TOTAL) {
    const spent = ABILITIES.reduce((a, ab) => a + (POINT_BUY_COST[dec.abilityBase[ab]] ?? 0), 0);
    const left = POINT_BUY_TOTAL[method] - spent;
    if (left > 0) issues.push({ severity: 'warning', step: 'basics', slot: 'ability-base', message: `${left} point-buy point${left === 1 ? '' : 's'} unspent` });
    if (left < 0) issues.push({ severity: 'error', step: 'basics', slot: 'ability-base', message: `Over budget by ${-left} point-buy point${left === -1 ? '' : 's'}` });
  }

  // Alignment / deity / class triangle
  if (dec.alignment && klass?.alignment && !klass.alignment.includes(dec.alignment)) {
    issues.push({
      severity: 'error', step: 'basics', slot: 'alignment',
      message: `Alignment ${dec.alignment} conflicts with ${klass.name} (requires ${klass.alignment.join(' / ')})`,
    });
  }
  // A race-locked archetype (the elf-only Spellbinder). Like every other conflict this is an Issue,
  // not a lock — the archetype still applies, and either the race or the archetype can change.
  if (dec.archetype && dec.raceId && klass) {
    const arch = klass.archetypes?.find((a) => a.id === dec.archetype);
    if (arch?.races && !arch.races.includes(dec.raceId)) {
      const allowed = arch.races.map((r) => C.raceById.get(r)?.name ?? r).join(' / ');
      issues.push({
        severity: 'error', step: 'class', slot: 'archetype',
        message: `${arch.name} is ${allowed} only — your race is ${C.raceById.get(dec.raceId)?.name ?? dec.raceId}`,
      });
    }
  }
  if (dec.deityId && dec.alignment) {
    const deity = C.deityById.get(dec.deityId);
    if (deity && deity.id !== 'none' && !withinOneStep(dec.alignment, deity.alignment)) {
      issues.push({
        severity: 'warning', step: 'basics', slot: 'deity',
        message: `${deity.name} (${deity.alignment}) is more than one step from your alignment ${dec.alignment}`,
      });
    }
  }

  // ---------- RACE: alternate traits ----------
  if (race) {
    const chosenAlts = new Set(dec.altTraits);
    const replacedByChosen = new Map<string, string>(); // standardTraitId -> altName
    for (const a of race.altTraits) if (chosenAlts.has(a.id)) for (const r of a.replaces) replacedByChosen.set(r, a.name);

    const altOptions: SlotOption[] = race.altTraits.map((a) => {
      const selected = chosenAlts.has(a.id);
      // Hard-illegal: another *chosen* alt already replaces one of this alt's targets.
      const clash = a.replaces.find((r) => replacedByChosen.has(r) && replacedByChosen.get(r) !== a.name);
      const legal = selected || !clash;
      // would-invalidate: replacing a standard trait that a granted feat-slot decision depends on.
      const wouldInvalidate = altWouldInvalidate(a, dec);
      return {
        id: a.id, name: a.name, desc: a.desc, legal,
        whyNot: !legal ? `Replaces ${displayName(clash!)}, already replaced by ${replacedByChosen.get(clash!)}` : undefined,
        wouldInvalidate: wouldInvalidate.length ? wouldInvalidate : undefined,
        meta: { replaces: a.replaces.map(displayName).join(', ') },
      };
    });
    slots.push({ id: 'alt-traits', step: 'race', label: 'Alternate racial traits', count: race.altTraits.length, multi: true, selected: [...chosenAlts], options: altOptions });

    // Variant heritage (aasimar/tiefling): a single-choice that swaps the ability spread, SLA and skills.
    if (race.heritages && race.heritages.length) {
      const fmtMods = (m: C.HeritageDef['abilityMods']) =>
        Object.entries(m).map(([ab, v]) => `${v >= 0 ? '+' : '−'}${Math.abs(v)} ${ab.toUpperCase()}`).join(', ');
      slots.push({
        id: 'heritage', step: 'race', label: `${race.name} heritage`, count: 1, multi: false,
        selected: dec.heritage ? [dec.heritage] : [],
        options: race.heritages.map((h) => ({
          id: h.id, name: h.name, desc: h.desc, legal: true,
          meta: { abilities: fmtMods(h.abilityMods), 'spell-like': h.spellLikeAbility.name },
        })),
      });
    }

    // Floating ability bonus slot
    if (race.abilityMods === 'choice') {
      slots.push({
        id: 'floating-bonus', step: 'basics', label: `${race.name}: +2 to ${dualTalent(dec) ? 'two abilities' : 'one ability'}`,
        count: dualTalent(dec) ? 2 : 1, multi: dualTalent(dec),
        selected: dec.floatingBonus, options: ABILITIES.map((ab) => ({ id: ab, name: ab.toUpperCase(), legal: true })),
      });
      if (dec.floatingBonus.length < (dualTalent(dec) ? 2 : 1))
        issues.push({ severity: 'info', step: 'basics', slot: 'floating-bonus', message: `Choose ${race.name}'s +2 ability bonus` });
    }
  } else {
    issues.push({ severity: 'info', step: 'race', slot: 'race', message: 'Choose a race' });
  }

  // ---------- CLASS choices ----------
  if (!klass) {
    issues.push({ severity: 'info', step: 'class', slot: 'class', message: 'Choose a class' });
  } else {
    // Every class the character has levels in offers its own picks, each gated on that class's
    // level rather than the character level — a rogue 2 / fighter 3 gets the level-2 rogue talent.
    for (const entry of classBreakdown(dec, ctx.level))
    for (const ch of entry.klass.choices ?? []) {
      // Universalist wizard → no opposition slot.
      if (ch.kind === 'wizard-opposition' && (dec.classChoices['school'] ?? []).includes('universalist')) continue;
      // A branch slot: the druid's companion only exists if Nature Bond took that branch. An unmet
      // requirement emits nothing and raises no issue — there is no unfilled choice to nag about.
      if (ch.requires && !choiceHasValue(dec, ch.requires.choiceId, ch.requires.value)) continue;
      const options = classChoiceOptions(ch, dec, entry.levels);
      // A choice may recur across levels (e.g. a talent at 2, 4, 6…). Level-1 grants keep the
      // bare key; later grants are suffixed `<id>-L<level>`.
      for (const gLvl of (ch.levels ?? [1])) {
        if (gLvl > entry.levels) continue;
        // Per-level branch gate: the Primalist's rage-power picks only appear at the levels where
        // the primal choice took rage powers. Unmet ⇒ no slot, no nag (like `requires`).
        if (ch.requiresPerLevel) {
          const key = gLvl === 1 ? ch.requiresPerLevel.choiceId : `${ch.requiresPerLevel.choiceId}-L${gLvl}`;
          if (!(dec.classChoices[key] ?? []).includes(ch.requiresPerLevel.value)) continue;
        }
        const slotId = gLvl === 1 ? ch.id : `${ch.id}-L${gLvl}`;
        const selected = dec.classChoices[slotId] ?? [];
        const label = gLvl === 1 ? ch.label : `${ch.label} (level ${gLvl})`;
        // Eidolon evolutions are a point-buy: the limit is the evolution pool, not a pick count.
        if (ch.kind === 'eidolon-evolutions') {
          const budget = evolutionPool(entry.levels);
          const costOf = (id: string) => C.EIDOLON_EVOLUTIONS.find((e) => e.id === id)?.cost ?? 0;
          const spent = selected.reduce((a, id) => a + costOf(id), 0);
          slots.push({ id: slotId, step: 'class', label, count: options.length, multi: true, selected, options, pointBudget: budget, pointsSpent: spent });
          if (spent < budget)
            issues.push({ severity: 'info', step: 'class', slot: slotId, message: `${budget - spent} evolution point${budget - spent === 1 ? '' : 's'} unspent` });
          if (spent > budget)
            issues.push({ severity: 'warning', step: 'class', slot: slotId, message: `Eidolon over its evolution pool by ${spent - budget} point${spent - budget === 1 ? '' : 's'}` });
          const illegal = [...new Set(selected.filter((id) => options.find((o) => o.id === id) && !options.find((o) => o.id === id)!.legal))];
          if (illegal.length)
            issues.push({ severity: 'warning', step: 'class', slot: slotId, message: `Not yet available: ${illegal.map((id) => C.EIDOLON_EVOLUTIONS.find((e) => e.id === id)?.name ?? id).join(', ')}` });
          continue;
        }
        slots.push({ id: slotId, step: 'class', label, count: ch.count, multi: ch.count > 1, selected, options });
        if (selected.length < ch.count)
          issues.push({ severity: 'info', step: 'class', slot: slotId, message: `Choose ${label.toLowerCase()} (${selected.length}/${ch.count})` });
      }
    }
    // Favored class + per-level favored-class bonus
    if (!dec.favoredClass) {
      issues.push({ severity: 'info', step: 'class', slot: 'favored-class', message: 'Pick your favored class' });
    } else if (dec.favoredClass === dec.classId) {
      let unset = 0;
      for (let l = 1; l <= ctx.level; l++) if (!(dec.fcbByLevel[l] ?? dec.fcbChoice)) unset++;
      if (unset > 0)
        issues.push({
          severity: 'info', step: 'advancement', slot: 'fcb',
          message: unset >= ctx.level ? 'Choose your favored class bonus (+1 HP or +1 skill rank per level)' : `${unset} level${unset === 1 ? '' : 's'} have no favored class bonus chosen`,
        });
    }
  }

  // ---------- SKILLS ----------
  const ranksLeft = ctx.skillRanksTotal - ctx.skillRanksSpent;
  if (klass) {
    if (ranksLeft > 0) issues.push({ severity: 'warning', step: 'skills', slot: 'skill-ranks', message: `${ranksLeft} skill rank${ranksLeft === 1 ? '' : 's'} unspent` });
    if (ranksLeft < 0) issues.push({ severity: 'error', step: 'skills', slot: 'skill-ranks', message: `${-ranksLeft} skill rank${ranksLeft === -1 ? '' : 's'} over budget` });
    for (const [sid, r] of Object.entries(dec.skillRanks)) {
      if (r > ctx.level) issues.push({ severity: 'error', step: 'skills', slot: `skill:${sid}`, message: `${displayName(sid)}: ${r} ranks exceed the max of ${ctx.level} (character level)` });
    }
  }

  // ---------- FEATS ----------
  // Prerequisites are judged at the character level a feat is GAINED, not the final level — the
  // feat in your 3rd-level slot must meet its prereqs with your level-3 BAB / abilities / feat set.
  // Contexts and the derived option lists are memoised per level (slots cluster on a few levels).
  const featSlotKeys = featSlots(dec, race, ctx.level);
  const ctxCache = new Map<number, PredicateCtx>([[ctx.level, predCtx]]);
  const ctxAtLevel = (L: number): PredicateCtx => {
    const key = Math.min(L, ctx.level);
    let c = ctxCache.get(key);
    if (!c) { c = predCtxAt(dec, key); ctxCache.set(key, c); }
    return c;
  };
  // Weapon-limited substitutions (the kensai's Fighter Training, Martial Arts Master) count only for
  // feats applied to certain weapons, so they stay out of the base context. They are worked out
  // per level, and added back only for a feat whose weapon they cover.
  const limitedCache = new Map<number, { classes: ClassEntry[]; limited: QualifyingLevels[]; open: QualifyingLevels[] }>();
  const limitedAt = (L: number) => {
    const key = Math.min(L, ctx.level);
    let c = limitedCache.get(key);
    if (!c) {
      const classes = classBreakdown(dec, key);
      const all = qualifyingLevels(classes);
      c = { classes, limited: all.filter((q) => q.weapons), open: all.filter((q) => !q.weapons) };
      limitedCache.set(key, c);
    }
    return c;
  };
  // A slot that substitutes class levels is judged against its own variant of that level's context.
  // `include` picks the weapon-limited substitutions that count as well.
  const ctxForSlot = (L: number, sub?: FeatSlotKey['levelsCountAs'], include?: (q: QualifyingLevels) => boolean): PredicateCtx => {
    let pc = ctxAtLevel(L);
    if (include) {
      const { classes, limited, open } = limitedAt(L);
      const extra = limited.filter(include);
      if (extra.length) pc = { ...pc, classLevels: classLevelsForFeats(classes, [...open, ...extra]) };
    }
    return sub ? withLevelsCountingAs(pc, sub) : pc;
  };
  const anyWeapon = () => true;
  const covers = (weapon: string) => (q: QualifyingLevels) => weaponCovered(q, weapon, dec);
  /** "Fighter Training, which counts only for feats applied to your chosen weapon (Longsword)". */
  const limitedText = (L: number): string => limitedAt(L).limited
    .map((q) => `${q.featureName}, which counts only for feats applied to ${coveredWeaponsText(q, dec)}`)
    .filter((t, i, all) => all.indexOf(t) === i).join('; and ');
  const optsCache = new Map<string, SlotOption[]>();
  const optionsAtLevel = (L: number, sub?: FeatSlotKey['levelsCountAs']): SlotOption[] => {
    const lvl = Math.min(L, ctx.level);
    const key = sub ? `${lvl}:${sub.from}>${sub.as}` : `${lvl}`;
    let o = optsCache.get(key);
    if (!o) {
      const pc = ctxForSlot(lvl, sub);
      // With weapon-limited substitutions in play, a feat they open is offered with a caution, and
      // one still closed explains itself against the best levels any weapon could reach.
      const wide = limitedAt(lvl).limited.length ? ctxForSlot(lvl, sub, anyWeapon) : pc;
      o = C.FEATS.map((f) => {
        const legalBase = !f.prerequisites || evalPredicate(f.prerequisites, pc);
        const legal = legalBase || evalPredicate(f.prerequisites!, wide);
        return {
          id: f.id, name: f.name, desc: f.benefit, tags: f.types, legal,
          whyNot: !legal && f.prerequisites ? explainFailure(f.prerequisites, wide, displayName) ?? undefined : undefined,
          ...(legal && !legalBase ? { caution: `Qualifies only through ${limitedText(lvl)}` } : {}),
          meta: { req: f.reqText },
        };
      });
      optsCache.set(key, o);
    }
    return o;
  };
  const slotByKey = new Map(featSlotKeys.map((fs) => [fs.key, fs]));
  for (const fs of featSlotKeys) {
    const opts = optionsAtLevel(fs.charLevel, fs.levelsCountAs);
    slots.push({
      id: fs.key, step: 'feats', label: fs.label, count: 1, multi: false,
      selected: dec.feats[fs.key] ? [dec.feats[fs.key]!] : [],
      options: fs.combatOnly ? opts.filter((o) => C.featById.get(o.id)?.types.includes('combat')) : opts,
    });
    if (!dec.feats[fs.key]) issues.push({ severity: 'info', step: 'feats', slot: fs.key, message: `${fs.label}: empty` });
  }
  // Broken prereqs on already-selected feats — checked at the feat's own level (upstream edit).
  for (const [key, fid] of Object.entries(dec.feats)) {
    if (!fid) continue;
    // Feats keyed for a level above the target are suspended (see the advancement notice),
    // not orphaned — don't raise prerequisite/orphan errors for them.
    const keyLvl = key.match(/-L(\d+)$/);
    if (keyLvl && Number(keyLvl[1]) > ctx.level) continue;
    const f = C.featById.get(fid);
    const slot = slotByKey.get(key);
    const L = slot?.charLevel ?? ctx.level;
    const pc = ctxForSlot(L, slot?.levelsCountAs);
    if (f?.prerequisites && !evalPredicate(f.prerequisites, pc)) {
      const prereq = f.prerequisites;
      const wide = limitedAt(L).limited.length ? ctxForSlot(L, slot?.levelsCountAs, anyWeapon) : pc;
      if (!evalPredicate(prereq, wide)) {
        issues.push({ severity: 'error', step: 'feats', slot: key, clearSlot: `feats.${key}`, message: `${f.name}: ${explainFailure(prereq, wide, displayName)}` });
      } else if (f.param?.label === 'Weapon') {
        // The feat names its weapon, so the limit can be checked outright.
        const weapon = normalizeParam(fid, dec.featParams[key]);
        if (!weapon) {
          issues.push({ severity: 'warning', step: 'feats', slot: key, message: `${f.name}: qualifies only through ${limitedText(L)} — pick one of those` });
        } else {
          const withWeapon = ctxForSlot(L, slot?.levelsCountAs, covers(weapon));
          if (!evalPredicate(prereq, withWeapon))
            issues.push({ severity: 'error', step: 'feats', slot: key, clearSlot: `feats.${key}`, message: `${f.name} (${weaponLabel(weapon)}): ${explainFailure(prereq, withWeapon, displayName)}. It qualifies only through ${limitedText(L)}` });
        }
      } else {
        // A feat that names no weapon (Disruptive, Penetrating Strike) can't be checked against the
        // limit, so it is allowed and flagged rather than silently passed or wrongly refused.
        issues.push({ severity: 'warning', step: 'feats', slot: key, message: `${f.name}: qualifies only through ${limitedText(L)}. This feat names no weapon, so check with your GM that it applies` });
      }
    }
    // Orphaned: feat sits in a slot that no longer exists (e.g. Focused Study removed human feat slot).
    if (!featSlotKeys.some((fs) => fs.key === key)) {
      issues.push({ severity: 'error', step: 'feats', slot: key, clearSlot: `feats.${key}`, message: `Decision orphaned: "${f?.name ?? fid}" — its slot was removed by an earlier choice` });
    }
  }

  // ---------- ADVANCEMENT (per-level picks) ----------
  if (klass) {
    for (const l of abilityIncreaseLevels(ctx.level)) {
      if (!dec.abilityIncreases[l])
        issues.push({ severity: 'info', step: 'advancement', slot: `ability-increase-L${l}`, message: `Choose your level-${l} ability score increase` });
    }
    const suspended = countSuspendedAboveLevel(dec, ctx.level);
    if (suspended > 0)
      issues.push({ severity: 'info', step: 'advancement', slot: 'level', message: `${suspended} decision${suspended === 1 ? '' : 's'} for levels above ${ctx.level} are suspended — they return if you level back up` });
  }

  // ---------- TRAITS ----------
  const traitDefs = dec.traits.map((t) => C.traitById.get(t)).filter(Boolean) as C.TraitDef[];
  const cats = traitDefs.map((t) => t.category);
  const dupCat = cats.find((c, i) => cats.indexOf(c) !== i);
  if (dupCat) issues.push({ severity: 'error', step: 'feats', slot: 'traits', message: `Two traits share the ${dupCat} category — pick different categories` });
  for (const t of traitDefs) {
    if (t.param && !traitParamSkill(t, dec))
      issues.push({ severity: 'info', step: 'feats', slot: 'traits', message: `${t.name}: choose which ${t.param.label.toLowerCase()} it applies to` });
  }
  // A drawback whose id has left the catalogue (or points at a non-drawback) must not keep handing
  // out its extra trait slot — the decision is suspended and named, rather than silently honoured.
  const drawbackDef = dec.drawback ? C.traitById.get(dec.drawback) : undefined;
  if (dec.drawback && drawbackDef?.category !== 'drawback')
    issues.push({ severity: 'error', step: 'feats', slot: 'traits', message: `"${dec.drawback}" is not a drawback in the catalogue — choose one again (its extra trait is suspended)` });
  const traitBudget = 2 + (drawbackDef?.category === 'drawback' ? 1 : 0);
  if (dec.traits.length > traitBudget) issues.push({ severity: 'error', step: 'feats', slot: 'traits', message: `${dec.traits.length} traits selected, only ${traitBudget} allowed` });
  else if (dec.traits.length < traitBudget) {
    const left = traitBudget - dec.traits.length;
    issues.push({ severity: 'info', step: 'feats', slot: 'traits', message: `Choose ${left} more trait${left === 1 ? '' : 's'} — you can take up to ${traitBudget}` });
  }

  // ---------- SPELLS (per accessible spell level) ----------
  // No progression filter: a four-level caster's slots simply come out empty until 4th level,
  // because the known table it reads is empty there. Filtering by progression instead is what
  // kept the bloodrager and the vampire hunter from ever picking a spell.
  if (klass?.spellcasting) {
    const sc = klass.spellcasting;
    const listSpells = C.SPELLS.filter((s) => C.castableBy(s, sc.list, klass.id));
    // Filter by the spell's level *on this class's list*, not its flat level — a spell that is bard 2
    // but wizard 3 must appear at the right level for each caster.
    const spellsAt = (lvl: number) => listSpells.filter((s) => C.spellLevelOn(s, sc.list) === lvl);
    const opposed = new Set((dec.classChoices['opposition'] ?? []).map((o) => C.schoolById.get(o)?.name ?? o));
    const deity = C.deityById.get(dec.deityId ?? '');
    const optFor = (s: C.SpellDef): SlotOption => {
      const clash = opposedSpell(s, klass, dec.alignment, deity);
      return {
        id: s.id, name: s.name, desc: s.summary, tags: [s.school],
        legal: !clash, whyNot: clash?.why,
        caution: opposed.has(s.school) ? 'opposed — double slot' : undefined,
        meta: { level: C.spellLevelOn(s, sc.list), school: s.school },
      };
    };
    const M = ctx.maxSpellLevel;

    if (sc.kind === 'spontaneous') {
      // A hard "spells known" cap per spell level, from the known table.
      const known = ctx.spellsKnown ?? [];
      for (let L = 0; L <= M; L++) {
        const cnt = known[L] ?? 0;
        if (cnt <= 0) continue;
        const sel = dec.spellPicks[L] ?? [];
        slots.push({
          id: `spell-picks-L${L}`, step: 'spells', label: `${spellLevelLabel(L)} known (${sel.length}/${cnt})`,
          count: cnt, multi: true, selected: sel, options: spellsAt(L).map(optFor),
        });
        if (sel.length < cnt)
          issues.push({ severity: 'info', step: 'spells', slot: `spell-picks-L${L}`, message: `Choose ${cnt - sel.length} more ${spellLevelLabel(L).toLowerCase()} spell${cnt - sel.length === 1 ? '' : 's'}` });
      }
    } else if (sc.kind === 'prepared-book') {
      // Spellbook: cantrips are all known; 1st..M are a free-distribution book with a total budget
      // of 3 + Int at 1st, plus 2 new spells per level thereafter.
      if (M >= 0) {
        const cantrips = spellsAt(0);
        slots.push({ id: 'spell-picks-L0', step: 'spells', label: 'Cantrips (all in spellbook)', count: cantrips.length, multi: true, selected: cantrips.map((s) => s.id), options: cantrips.map(optFor), auto: true });
      }
      let totalPicked = 0;
      for (let L = 1; L <= M; L++) {
        const opts = spellsAt(L);
        const sel = dec.spellPicks[L] ?? [];
        totalPicked += sel.length;
        slots.push({ id: `spell-picks-L${L}`, step: 'spells', label: `${spellLevelLabel(L)} spellbook`, count: opts.length, multi: true, selected: sel, options: opts.map(optFor) });
      }
      const budget = 3 + Math.max(0, ctx.mods.int) + 2 * Math.max(0, ctx.level - 1);
      if (totalPicked > budget)
        issues.push({ severity: 'error', step: 'spells', slot: 'spell-picks-L1', message: `Spellbook: ${totalPicked} spells exceed your ${budget} — remove ${totalPicked - budget}` });
      else if (totalPicked < budget)
        issues.push({ severity: 'info', step: 'spells', slot: 'spell-picks-L1', message: `Spellbook: ${totalPicked}/${budget} spells — add ${budget - totalPicked} more (any accessible level)` });
      for (const [L, ids] of Object.entries(dec.spellPicks)) for (const pid of ids) {
        const sp = C.spellById.get(pid);
        if (sp && opposed.has(sp.school))
          issues.push({ severity: 'info', step: 'spells', slot: `spell-picks-L${L}`, message: `${sp.name} is from an opposition school — it costs two slots to prepare` });
      }
    }
  }

  // ---------- LANGUAGES ----------
  if (race) {
    const bonusCount = Math.max(0, ctx.mods.int);
    if (bonusCount > 0) {
      slots.push({
        id: 'languages', step: 'basics', label: `Bonus languages (Int)`, count: bonusCount, multi: true,
        selected: dec.languages,
        options: race.languagesBonus.map((l) => ({ id: l, name: cap(l), legal: true })),
      });
    }
  }

  // ---------- EQUIPMENT ----------
  if (ctx.load > ctx.carry.heavy)
    issues.push({ severity: 'warning', step: 'equipment', slot: 'load', message: `Overloaded: ${ctx.load} lb exceeds your heavy load of ${ctx.carry.heavy} lb` });
  if (ctx.gold < 0)
    issues.push({ severity: 'error', step: 'equipment', slot: 'gold', message: `Overspent by ${-ctx.gold} gp` });
  // A body slot only supports so many items; extras are worn but do nothing.
  for (const { item, active } of wornItemsWithStatus(doc)) {
    if (active) continue;
    issues.push({
      severity: 'warning', step: 'equipment', slot: 'worn-items',
      message: `${item.name} does nothing — your ${item.slot} slot is already full.`,
    });
  }
  // Named weapon abilities need a +1 enhancement, and the combined bonus caps at +10.
  for (const [id, q] of Object.entries(itemQuality(doc))) {
    if (!(doc.purchases[id] ?? 0)) continue;
    const kind = C.weaponById.has(id) ? 'weapon' : 'armor';
    const problem = qualityProblem(kind, q, propertyPrice);
    if (problem) {
      const name = C.weaponById.get(id)?.name ?? C.armorById.get(id)?.name ?? id;
      issues.push({ severity: 'error', step: 'equipment', slot: 'item-quality', message: `${name}: ${problem}` });
    }
  }

  // ---------- REPEATED-PICK UNIQUENESS ----------
  // A recurring subsystem choice (rage power at 2/4/6…, hex, talent, arcana…) may not select the
  // same option twice across its per-level slots. Slots share a series once their `-L<n>` suffix
  // is stripped; flag any option chosen in more than one slot of the same series.
  const seriesPicks = new Map<string, Map<string, number>>(); // seriesId -> optionId -> count
  for (const slot of slots) {
    if (slot.auto || slot.id.startsWith('feat')) continue;
    const series = slot.id.replace(/-L\d+$/, '');
    const counts = seriesPicks.get(series) ?? new Map<string, number>();
    for (const sel of slot.selected) counts.set(sel, (counts.get(sel) ?? 0) + 1);
    seriesPicks.set(series, counts);
  }
  for (const [series, counts] of seriesPicks) {
    for (const [optId, n] of counts) {
      if (n <= 1) continue;
      const slot = slots.find((s) => s.id === series || s.id.startsWith(`${series}-L`));
      const optName = slot?.options.find((o) => o.id === optId)?.name ?? optId;
      issues.push({
        severity: 'error', step: slot?.step ?? 'class', slot: series,
        message: `${slot?.label ?? series}: "${optName}" is chosen ${n} times — each may be taken only once`,
      });
    }
  }

  // ---------- GENERIC SLOT INTEGRITY ----------
  // Catch decisions that became over-count or reference now-illegal/removed options after an
  // upstream change: dropping Dual Talent (2 ability picks → 1 allowed), changing deity
  // (domains/blessings no longer granted), reusing a school as its own opposition, or lowering
  // Int (spellbook/languages shrink). Feat slots are excluded — orphan/prerequisite handling
  // above already covers them, and would double-report here.
  for (const slot of slots) {
    if (slot.auto || slot.id.startsWith('feat')) continue;
    if (slot.selected.length > slot.count) {
      const excess = slot.selected.length - slot.count;
      issues.push({
        severity: 'error', step: slot.step, slot: slot.id,
        message: `${slot.label}: ${slot.selected.length} selected but only ${slot.count} allowed — remove ${excess}`,
      });
    }
    for (const selId of slot.selected) {
      const opt = slot.options.find((o) => o.id === selId);
      if (!opt) {
        issues.push({
          severity: 'error', step: slot.step, slot: slot.id,
          message: `${slot.label}: a selected option is no longer available — reselect`,
        });
      } else if (!opt.legal) {
        issues.push({
          severity: 'error', step: slot.step, slot: slot.id,
          message: `${slot.label}: ${opt.name} is no longer allowed${opt.whyNot ? ` — ${opt.whyNot}` : ''}`,
        });
      }
    }
  }

  // Sort issues: severity then step order.
  const sevRank = { error: 0, warning: 1, info: 2 };
  const stepOrder = deriveSteps(klass, ctx.spellsKnown);
  issues.sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || stepOrder.indexOf(a.step) - stepOrder.indexOf(b.step));

  return { slots, issues };
}

// ---- helpers ----

function withinOneStep(a: Alignment, b: Alignment): boolean {
  const axis = (al: Alignment): [number, number] => {
    const lc = al.includes('L') ? -1 : al.includes('C') ? 1 : 0;
    const ge = al.includes('G') ? -1 : al.includes('E') ? 1 : 0;
    return [lc, ge];
  };
  const [la, ga] = axis(a);
  const [lb, gb] = axis(b);
  return Math.abs(la - lb) + Math.abs(ga - gb) <= 1;
}

function dualTalent(dec: Decisions): boolean {
  return dec.altTraits.includes('human-dual-talent');
}

/** `level` is the level the slot belongs to *within its own track* — the character level for a
 *  general feat, the class level for a class bonus feat. `charLevel` is always the character
 *  level at which it was actually gained, which is what the advancement table rows key off. */
interface FeatSlotKey {
  key: string; label: string; combatOnly?: boolean; level: number; charLevel: number;
  /** A class bonus slot whose class's levels count as another class's for prerequisites
   *  (warpriest → fighter); see `BonusFeatsDef.levelsCountAs`. */
  levelsCountAs?: { from: string; as: string };
}

/** The prerequisite context for a slot that lets one class's levels stand in for another's: the
 *  higher of the two counts, so a fighter 2 / warpriest 4 is fighter level 4 there, not 6. */
function withLevelsCountingAs(pc: PredicateCtx, sub: { from: string; as: string }): PredicateCtx {
  const levels = Math.max(pc.classLevels[sub.from] ?? 0, pc.classLevels[sub.as] ?? 0);
  return { ...pc, classLevels: { ...pc.classLevels, [sub.as]: levels } };
}

/** One class feature letting its class's levels count as another class's for feat prerequisites,
 *  worked out at the class's current level (see `CountsAsClassLevelsDef`). */
interface QualifyingLevels {
  featureName: string;
  as: string;
  value: number;
  stacks: boolean;
  weapons?: C.CountsAsClassLevelsDef['weapons'];
}

/** The level substitutions the character's class features grant. A feature counts only once its
 *  class has it — an archetype that replaces it (the Staff Magus's Fighter Training) takes it away. */
function qualifyingLevels(classes: ClassEntry[]): QualifyingLevels[] {
  const out: QualifyingLevels[] = [];
  for (const c of classes) {
    for (const f of classFeaturesUpTo(c.klass, c.levels)) {
      const q = f.countsAsClassLevels;
      if (!q) continue;
      const value = q.amount === 'half' ? Math.floor(c.levels / 2) : q.amount === 'minus-3' ? c.levels - 3 : c.levels;
      if (value <= 0) continue;
      for (const as of q.as) out.push({ featureName: f.name, as, value, stacks: !!q.stacks, weapons: q.weapons });
    }
  }
  return out;
}

/** Class levels for feat prerequisites: the real ones, raised by each substitution given. One that
 *  stacks adds to the real levels in its class (magus, kensai: "these levels stack"); one that
 *  doesn't counts only when it is the higher (brawler, Martial Arts Master), as for the warpriest.
 *  Two substitutions for the same class never add to each other, since neither is a real level in
 *  it, so the best one counts. */
function classLevelsForFeats(classes: ClassEntry[], subs: QualifyingLevels[]): Record<string, number> {
  const real: Record<string, number> = Object.fromEntries(classes.map((c) => [c.klass.id, c.levels]));
  const out = { ...real };
  for (const s of subs) {
    const r = real[s.as] ?? 0;
    out[s.as] = Math.max(out[s.as] ?? 0, s.stacks ? r + s.value : Math.max(r, s.value));
  }
  return out;
}

/** The weapon the kensai (or any `chosenVia` feature) picked for the feat its feature grants. */
function chosenWeapon(featureId: string, dec: Decisions): string | null {
  return dec.featParams[sourceGrantParamKey(featureId)] || null;
}

/** Whether a weapon-limited substitution counts for a feat applied to `weapon`. */
function weaponCovered(q: QualifyingLevels, weapon: string, dec: Decisions): boolean {
  if (!q.weapons) return true;
  if (q.weapons === 'unarmed-or-monk') return weapon === C.UNARMED_STRIKE_ID || !!C.weaponById.get(weapon)?.monk;
  return chosenWeapon(q.weapons.chosenVia, dec) === weapon;
}

function coveredWeaponsText(q: QualifyingLevels, dec: Decisions): string {
  if (!q.weapons) return 'any weapon';
  if (q.weapons === 'unarmed-or-monk') return 'unarmed strikes and monk weapons';
  const w = chosenWeapon(q.weapons.chosenVia, dec);
  return w ? `your chosen weapon (${weaponLabel(w)})` : 'your chosen weapon (not yet picked)';
}

function weaponLabel(id: string): string {
  return id === C.UNARMED_STRIKE_ID ? 'Unarmed strike' : C.weaponById.get(id)?.name ?? id;
}

/** All feat slots opened up through `level`: a general feat at each odd level, racial bonus
 *  feat(s) at level 1, and class bonus feats at the class's `bonusFeats.levels`. Level-1 keys
 *  keep their bare form (`feat-1`, `feat-<class>`) for back-compat; later levels are suffixed. */
function featSlots(dec: Decisions, race: C.RaceDef | undefined, level: number): FeatSlotKey[] {
  const out: FeatSlotKey[] = [];
  // General feats come from the *character* level — they don't care how the levels are split.
  for (const l of generalFeatLevels(level))
    out.push({ key: l === 1 ? 'feat-1' : `feat-L${l}`, label: `${ordinal(l)}-level feat`, level: l, charLevel: l });
  const { standard, alternates } = activeRacialTraits(dec);
  for (const t of [...standard, ...alternates])
    if (t.grantsFeatSlot) out.push({ key: t.grantsFeatSlot, label: `${race?.name ?? 'Racial'} bonus feat`, level: 1, charLevel: 1 });
  // Class bonus feats key off that class's own level, so the slot key is stable no matter which
  // character levels the class was taken at.
  const ids = classIdAtLevels(dec, level);
  for (const c of classBreakdown(dec, level)) {
    const bf = c.klass.bonusFeats;
    if (!bf) continue;
    const label = `${bf.label ?? `${c.klass.name} bonus feat`}${bf.combatOnly ? ' · combat only' : ''}`;
    // Character levels at which this class was taken, in order: index n-1 is its nth class level.
    const takenAt = ids.map((id, i) => (id === c.klass.id ? i + 1 : 0)).filter(Boolean);
    for (const l of bf.levels) {
      if (l > c.levels) continue;
      out.push({
        key: l === 1 ? `feat-${c.klass.id}` : `feat-${c.klass.id}-L${l}`,
        label, combatOnly: bf.combatOnly, level: l, charLevel: takenAt[l - 1] ?? l,
        ...(bf.levelsCountAs ? { levelsCountAs: { from: c.klass.id, as: bf.levelsCountAs } } : {}),
      });
    }
  }
  // Talents that open a feat slot (Combat Trick → combat feat; the "Feat" advanced talent → any feat)
  // the player fills. Each talent pick that chose one gets its own slot, keyed off the talent slot so
  // it is stable across levels. The key starts with `feat-` so it is recognised as a feat slot by the
  // Feats step and the suspended-level checks, and keeps the talent's `-L<n>` suffix for level grouping.
  for (const { slot, level: l, id } of activeClassChoices(dec, level)) {
    const g = TALENT_FEAT_GRANTS[id];
    if (!g?.combatSlot && !g?.anySlot) continue;
    out.push({ key: `feat-talent-${slot}`, label: `${g.label} feat${g.combatSlot ? ' · combat only' : ''}`, combatOnly: !!g.combatSlot, level: l, charLevel: l });
  }
  return out;
}

/** How many stored decisions belong to levels above the current target (suspended, not lost). */
function countSuspendedAboveLevel(dec: Decisions, level: number): number {
  let n = 0;
  const lvlOf = (k: string): number | null => { const m = k.match(/-L(\d+)$/); return m ? Number(m[1]) : null; };
  for (const [k, v] of Object.entries(dec.feats)) { const l = lvlOf(k); if (l && l > level && v) n++; }
  for (const [k, v] of Object.entries(dec.classChoices)) { const l = lvlOf(k); if (l && l > level && Array.isArray(v) && v.length) n++; }
  for (const k of Object.keys(dec.abilityIncreases)) if (Number(k) > level) n++;
  for (const k of Object.keys(dec.hpRolls)) if (Number(k) > level) n++;
  return n;
}

/** Would selecting this alt trait orphan a feat sitting in a soon-removed slot? */
function altWouldInvalidate(a: C.AltTraitDef, dec: Decisions): { slotLabel: string; decisionName: string }[] {
  const out: { slotLabel: string; decisionName: string }[] = [];
  const race = dec.raceId ? C.raceById.get(dec.raceId) : undefined;
  if (!race) return out;
  // Find standard traits this alt replaces that currently grant a feat slot that is filled.
  for (const rid of a.replaces) {
    const std = race.traits.find((t) => t.id === rid);
    if (std?.grantsFeatSlot && dec.feats[std.grantsFeatSlot]) {
      const fid = dec.feats[std.grantsFeatSlot]!;
      out.push({ slotLabel: `${race.name} bonus feat`, decisionName: C.featById.get(fid)?.name ?? fid });
    }
  }
  return out;
}

/** The eidolon's evolution pool at a given summoner class level (1–20). */
function evolutionPool(summonerLevel: number): number {
  const i = Math.min(20, Math.max(1, summonerLevel)) - 1;
  return C.EIDOLON_EVOLUTION_POOL[i];
}

/** The companion the character's archetype fuses them with, if any — the Synthesist's eidolon.
 *  It is derived from the base form, the table and the evolutions alone, never from the character's
 *  own scores, so it can be resolved before the character's abilities are settled and then feed
 *  them. Returns undefined for everyone else, which is almost everyone. */
function fusedCompanion(dec: Decisions, level: number): CompanionBlock | undefined {
  return resolveCompanions(dec, level, { masterHp: 0, masterLevel: level, masterBab: 0, masterSaves: { fort: 0, ref: 0, will: 0 } })
    .find((c) => c.fused);
}

/** Every companion creature the character's classes grant, resolved to a stat block. A class only
 *  produces one once its `minLevel` is reached and the creature has actually been picked — an
 *  unfilled companion slot already raises its own "choose…" issue, so nothing is emitted here. */
function resolveCompanions(
  dec: Decisions, level: number, master: CompanionContext,
  /** Each companion's own play state, keyed by slot id — the conditions on the creature itself. */
  companionPlay: Record<string, CompanionPlayState> = {},
): CompanionBlock[] {
  const out: CompanionBlock[] = [];
  for (const entry of classBreakdown(dec, level)) {
    const klass = effectiveClass(entry.klass, dec);
    for (const src of klass.companions ?? []) {
      if (entry.levels < (src.minLevel ?? 1)) continue;
      // The pick is only real while the slot that offers it is: a wizard who chose a bonded object
      // may still carry a familiar decision from before, and it must not resurface as a creature.
      const ch = (klass.choices ?? []).find((c) => c.id === src.choiceId);
      if (ch?.requires && !choiceHasValue(dec, ch.requires.choiceId, ch.requires.value)) continue;
      const picked = choiceValue(dec, src.choiceId);
      if (!picked) continue;
      const def = C.companionById(src.kind, picked);
      if (!def) continue;
      const arch = dec.archetype ? entry.klass.archetypes?.find((a) => a.id === dec.archetype) : undefined;
      const block = resolveCompanion({
        def,
        slotId: src.choiceId,
        label: arch?.fusedCompanion ? 'Fused Eidolon' : src.label,
        className: klass.name,
        // The effective companion level, which is the class's own level less any offset — never
        // the character level, so a ranger 6 / fighter 4 still has a 3rd-level companion.
        level: Math.max(1, entry.levels - (src.levelOffset ?? 0)),
        ...(src.kind === 'eidolon' ? { evolutions: dec.classChoices['evolutions'] ?? [] } : {}),
        ...(src.kind === 'familiar' ? { context: master } : {}),
        // A fused eidolon is the character's own body, so the character's conditions already apply
        // to it; it never carries a set of its own.
        ...(arch?.fusedCompanion ? {} : { conditions: companionPlay[src.choiceId]?.conditions ?? [] }),
      });
      out.push(arch?.fusedCompanion
        ? {
          ...block,
          fused: true,
          notes: [
            'You wear this eidolon: its Strength, Dexterity and Constitution are already your own on the sheet above, as is its natural armour.',
            'Its hit points are your temporary hit points — when they run out the fusion ends.',
            "Its base attack bonus and natural attacks are not folded into your attack lines; the eidolon's own numbers are shown here.",
            ...block.notes,
          ],
        }
        : block);
    }
  }
  return out;
}

/** A one-line summary for a companion in its picker: enough to choose between a bear and a bird
 *  without opening the stat block — size, speed, and what it hits with. */
function companionOptionDesc(c: C.CompanionDef): string {
  const s = c.start;
  const speeds = [`${s.speed.base} ft`,
    ...(s.speed.fly ? [`fly ${s.speed.fly}`] : []),
    ...(s.speed.climb ? [`climb ${s.speed.climb}`] : []),
    ...(s.speed.swim ? [`swim ${s.speed.swim}`] : []),
    ...(s.speed.burrow ? [`burrow ${s.speed.burrow}`] : [])];
  const atks = s.attacks.length
    ? s.attacks.map((a) => `${a.count > 1 ? `${a.count} ${a.name}s` : a.name} ${a.damage}`).join(', ')
    : 'no attack';
  const head = `${C.SIZE_LABEL[s.size]} · ${speeds.join(', ')} · ${atks}`;
  if (c.kind === 'familiar' && c.masterBenefit) return `${head} · ${c.masterBenefit}`;
  if (c.kind === 'eidolon' && c.desc) return `${head} · ${c.desc}`;
  if (c.advance) return `${head} · advances at ${c.advance.level}th`;
  return head;
}

/** Whether a class choice holds a value, at whichever level it was granted. Recurring choices key
 *  their slots `<id>-L<level>`, so a branch that gates on a level-4 pick (the ranger's Hunter's
 *  Bond) cannot look the decision up by the bare id alone. */
function choiceHasValue(dec: Decisions, choiceId: string, value: string): boolean {
  if ((dec.classChoices[choiceId] ?? []).includes(value)) return true;
  for (let l = 2; l <= 20; l++) if ((dec.classChoices[`${choiceId}-L${l}`] ?? []).includes(value)) return true;
  return false;
}

/** The value a class choice holds, at whichever level it was granted. */
function choiceValue(dec: Decisions, choiceId: string): string | undefined {
  const bare = dec.classChoices[choiceId]?.[0];
  if (bare) return bare;
  for (let l = 2; l <= 20; l++) {
    const v = dec.classChoices[`${choiceId}-L${l}`]?.[0];
    if (v) return v;
  }
  return undefined;
}

function classChoiceOptions(ch: C.ClassChoiceDef, dec: Decisions, level = 1): SlotOption[] {
  switch (ch.kind) {
    case 'companion': {
      const kind = ch.companionKind ?? 'animal';
      const pool = ch.companionIds
        ? ch.companionIds.map((id) => C.companionById(kind, id)).filter((c): c is C.CompanionDef => !!c)
        : C.companionsOfKind(kind);
      return pool.map((c) => ({
        id: c.id,
        name: c.name,
        desc: companionOptionDesc(c),
        legal: true,
      }));
    }
    case 'wizard-school':
      return C.SCHOOLS.map((s) => ({ id: s.id, name: s.name, desc: s.desc, legal: true }));
    case 'wizard-opposition': {
      const school = (dec.classChoices['school'] ?? [])[0];
      const chosenOpp = dec.classChoices['opposition'] ?? [];
      return C.SCHOOLS.filter((s) => s.id !== 'universalist' && s.id !== school).map((s) => ({
        id: s.id, name: s.name, desc: s.desc,
        legal: true,
        caution: chosenOpp.includes(s.id) ? undefined : undefined,
      }));
    }
    case 'arcane-bond':
      return [
        { id: 'familiar', name: 'Familiar', desc: 'A magical animal companion that grants a skill or save bonus.', legal: true },
        { id: 'bonded-object', name: 'Bonded object', desc: 'An amulet, ring, staff, wand, or weapon you can cast through.', legal: true },
      ];
    case 'cleric-domains':
    case 'warpriest-blessings': {
      // Warpriest blessings are chosen from the deity's domains — same filter as cleric domains.
      const isBlessing = ch.kind === 'warpriest-blessings';
      const noun = isBlessing ? 'blessing' : 'domain';
      const deity = dec.deityId ? C.deityById.get(dec.deityId) : undefined;
      const allowed = deity && deity.id !== 'none' ? new Set(deity.domains) : null;
      // Blessings come from the blessing catalogue, not the domain list. Curse, Godfist,
      // Scalykind and Void are blessings with no cleric domain behind them, so building this
      // from DOMAINS would drop them from the picker entirely.
      const rows = isBlessing
        ? C.BLESSINGS.map((b) => ({
            id: b.id, name: b.name, parent: b.parent,
            desc: `Minor (1st): ${b.minor}  ·  Major (10th): ${b.major}`,
          }))
        : C.DOMAINS.map((d) => ({ id: d.id, name: d.name, parent: undefined as string | undefined, desc: d.desc }));
      return rows.map((r) => {
        // A subdomain blessing rides on its parent domain: a deity granting Luck grants Curse.
        const granted = !allowed || allowed.has(r.id) || (r.parent !== undefined && allowed.has(r.parent));
        return {
          id: r.id, name: r.name, desc: r.desc,
          legal: granted,
          whyNot: granted ? undefined : `${deity!.name} does not grant the ${r.name} ${noun}`,
        };
      });
    }
    case 'sorcerer-bloodline':
      return C.BLOODLINES.map((b) => ({ id: b.id, name: b.name, desc: b.desc, legal: true, meta: { classSkill: b.classSkill } }));
    case 'oracle-revelation': {
      // Source-dependent: revelations come from the chosen mystery.
      const mystery = (dec.classChoices['mystery'] ?? [])[0];
      const list = mystery ? C.ORACLE_REVELATIONS[mystery] : undefined;
      if (!list) return [];
      return list.map((o) => ({ id: o.id, name: o.name, desc: o.desc, legal: true }));
    }
    case 'eidolon-evolutions': {
      const form = (dec.classChoices['eidolon-form'] ?? [])[0];
      return C.EIDOLON_EVOLUTIONS.map((e) => {
        const minLevel = e.minLevel ?? 1;
        const levelOk = level >= minLevel;
        const formOk = !e.forms || !form || e.forms.includes(form);
        const legal = levelOk && formOk;
        const whyNot = !levelOk ? `Requires summoner level ${minLevel}`
          : !formOk ? `Requires a ${e.forms!.join(' or ')} eidolon`
          : undefined;
        return {
          id: e.id, name: e.name,
          desc: `◆ ${e.cost} pt${e.cost === 1 ? '' : 's'} · ${e.desc}`,
          legal, whyNot, meta: { cost: e.cost, multi: e.multi ? 1 : 0 },
        };
      });
    }
    case 'list':
      return (ch.options ?? []).map((o) => ({ id: o.id, name: o.name, desc: o.desc, legal: true }));
    default:
      return [];
  }
}

function cap(s: string): string { return s.charAt(0).toUpperCase() + s.slice(1); }

// Re-export for other modules.
export { activeRacialTraits, finalAbilities, effectiveClass, readDecisions };
