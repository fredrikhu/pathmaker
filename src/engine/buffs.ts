// Turning a cast spell into a running effect. Kept in the engine so the play sheet never has to
// know how a spell scales — it asks for a timer and renders what comes back.

import type { SpellDef } from '../content/model';
import { normalizePlayState, type Ability, type AttackLine, type IndependentAttacker, type PlayState, type Timer } from './types';
import { iterativeBonuses } from './resolve';

/** What a buff asks for when it is cast: resist energy's energy type, magic weapon's weapon. */
export interface CastChoice {
  label: string;
  /** `noGain` marks a weapon whose own enhancement bonus is already as high as the spell's. */
  options: { id: string; name: string; noGain?: boolean }[];
}

/** The character's weapons an enhancement bonus could be put on, in-hand ones first. One entry per
 *  weapon: its thrown and flurry lines are the same weapon used another way. */
export function weaponChoices(bonus: number, attacks: AttackLine[]): CastChoice['options'] {
  return attacks.flatMap((a) => (a.ownEnhancement === undefined || a.mode ? [] : [{
    id: a.id,
    name: `${a.qualityLabel ? `${a.qualityLabel} ` : ''}${a.name}`,
    ...(bonus <= a.ownEnhancement ? { noGain: true } : {}),
  }]));
}

/** The character's weapons keen edge can go on, in-hand ones first. */
export function keenChoices(attacks: AttackLine[]): CastChoice['options'] {
  return attacks.flatMap((a) => (!a.keenEdge || a.mode ? [] : [{
    id: a.id,
    name: `${a.qualityLabel ? `${a.qualityLabel} ` : ''}${a.name}`,
    ...(a.keenEdge === 'no gain' ? { noGain: true } : {}),
  }]));
}

/** The choice a spell needs before it can start running, or null for one that needs none. Takes the
 *  caster level because greater magic weapon's bonus, and so which weapons it would improve, depends
 *  on it. */
export function castChoice(spell: SpellDef, casterLevel: number, attacks: AttackLine[]): CastChoice | null {
  if (!spell.buff) return null;
  if (spell.buff.param) return spell.buff.param;
  const { weaponEnhancement: bonus, keenWeapon } = spell.buff.at(Math.max(1, Math.floor(casterLevel)));
  if (keenWeapon) return { label: 'Weapon', options: keenChoices(attacks) };
  return bonus === undefined ? null : { label: 'Weapon', options: weaponChoices(bonus, attacks) };
}

/** The pick for a route that casts without asking (the prepared list's cast button): the first one
 *  that does something. Undefined when no weapon of yours would gain, as when the spell was for
 *  someone else's. */
export function defaultCastChoice(choice: CastChoice | null): string | undefined {
  return choice?.options.find((o) => !o.noGain)?.id;
}

/** The weapon a running effect is on, and the weapons it could be said to be on. Those are empty when
 *  it cannot be moved. The prepared list casts without asking which weapon, so a spell's can be put
 *  right afterwards; a scabbard's is on the weapon that was in it. Null for any other effect. */
export function weaponOfTimer(t: Timer, attacks: AttackLine[]): { weaponId: string; options: CastChoice['options'] } | null {
  if (t.weaponEnhancement) {
    const { weaponId, bonus } = t.weaponEnhancement;
    return { weaponId, options: t.spellId ? weaponChoices(bonus, attacks) : [] };
  }
  if (t.keenWeapon) return { weaponId: t.keenWeapon.weaponId, options: t.keenWeapon.fixed ? [] : keenChoices(attacks) };
  return null;
}

/** Say that a running weapon spell was cast on a different weapon, for when the default was the
 *  wrong one. The time already run stands. */
export function moveWeaponBuff(play: PlayState | undefined, timerId: string, weaponId: string): PlayState {
  const p = normalizePlayState(play);
  return {
    ...p,
    timers: p.timers.map((t) => {
      if (t.id !== timerId || !t.spellId) return t;
      if (t.weaponEnhancement) return { ...t, weaponEnhancement: { ...t.weaponEnhancement, weaponId } };
      return t.keenWeapon && !t.keenWeapon.fixed ? { ...t, keenWeapon: { ...t.keenWeapon, weaponId } } : t;
    }),
  };
}

/** Build the running-effect timer a buff spell starts, resolved at the caster level it was cast at.
 *  Returns null for a spell with no engine-computable effect, which is most of them.
 *
 *  The caster level is a parameter rather than something this reads off the character precisely so
 *  a spell an ally cast on you resolves at *their* caster level; `castBy` then names them in the
 *  label, since a chip reading "Bless (CL 5)" on a fighter's sheet would otherwise be a puzzle.
 *
 *  `param` is the cast-time choice. A spell on a weapon takes the weapon's id, and with no weapon, or
 *  no bonus to give it, there is nothing to run and the result is null.
 *
 *  `metaIds` is the metamagic the cast was made with. Only Extend Spell changes a running effect —
 *  it doubles the duration — but it has to be passed in: the play sheet tracks metamagic per
 *  prepared slot, and an extended buff whose timer ran the base duration was tracked and ignored. */
export function spellBuffTimer(spell: SpellDef, casterLevel: number, id: string, param?: string, castBy?: string, metaIds: readonly string[] = []): Timer | null {
  if (!spell.buff) return null;
  // Caster level 0 is not a thing you can cast at; guard so a half-built character cannot produce
  // a zero-round timer that expires the instant it starts.
  const cl = Math.max(1, Math.floor(casterLevel));
  // Resolve the cast-time choice once: an unknown or absent param falls back to the first option,
  // so the label and the effect it drives always agree on what was cast.
  const opts = spell.buff.param?.options;
  const chosen = opts ? (opts.find((o) => o.id === param) ?? opts[0]) : undefined;
  const { effects, rounds, dr, resistances, absorb, weaponEnhancement, keenWeapon } = spell.buff.at(cl, chosen?.id);
  if (weaponEnhancement !== undefined && (!param || weaponEnhancement <= 0)) return null;
  if (keenWeapon && !param) return null;
  // "The spell's duration is doubled." A duration of 1 round or longer is all this engine models,
  // so there is no instantaneous case to exclude.
  const extended = metaIds.includes('extend-spell');
  const remaining = extended ? rounds * 2 : rounds;
  const label = `${spell.name} (${[chosen?.name, extended ? 'Extended' : null, `CL ${cl}`, castBy].filter(Boolean).join(', ')})`;
  return {
    id, label, remaining, effects, spellId: spell.id,
    ...(dr?.length ? { dr } : {}),
    ...(resistances?.length ? { resistances } : {}),
    ...(absorb ? { absorb: { type: absorb.type, remaining: absorb.amount } } : {}),
    ...(weaponEnhancement && param ? { weaponEnhancement: { weaponId: param, bonus: weaponEnhancement, source: spell.name } } : {}),
    ...(keenWeapon && param ? { keenWeapon: { weaponId: param, source: spell.name } } : {}),
  };
}

/** The buffs someone else can put on you: every spell with an engine-computable buff except the
 *  Personal-range ones, which only ever affect their own caster however high their level. Who a
 *  spell can legally target is a rule, so it is decided here rather than in the picker. */
export function allyCastableBuffs(spells: SpellDef[]): SpellDef[] {
  return spells.filter((s) => s.buff && !/^personal$/i.test(s.range));
}

/** The caster's numbers a self-directed attacker needs at cast time. */
export interface AttackerContext {
  casterLevel: number;
  /** The caster's base attack bonus, which drives the attacker's iteratives. */
  bab: number;
  /** Ability modifiers, so an attacker that adds one (spiritual weapon → Wis) can. */
  abilityMods: Record<Ability, number>;
  /** 10 + the caster's casting-ability modifier; the spell's own DC adds its level. */
  dcBase: number;
}

/** Build the running-effect timer a self-directed attacker spell places on the field, resolved
 *  against the caster at cast time. Null for a spell that summons no attacker. */
export function spellAttackerTimer(spell: SpellDef, ctx: AttackerContext, id: string): Timer | null {
  const a = spell.attacker;
  if (!a) return null;
  const cl = Math.max(1, Math.floor(ctx.casterLevel));
  const { damage, rounds } = a.at(cl);
  const attacker: IndependentAttacker = a.attacks
    ? {
        // It strikes with the caster's BAB (with iteratives) plus, for spiritual weapon, Wisdom.
        attackBonuses: iterativeBonuses(ctx.bab + (a.attackAbility ? ctx.abilityMods[a.attackAbility] : 0), ctx.bab),
        ...(a.crit ? { crit: a.crit } : {}),
        damage, dmgType: a.dmgType,
      }
    : {
        damage, dmgType: a.dmgType,
        ...(a.save ? { save: `${a.save.replace(/ (negates|half)$/i, '')} DC ${ctx.dcBase + spell.level}${/half$/i.test(a.save) ? ' halves' : ' negates'}` } : {}),
      };
  return { id, label: `${spell.name} (CL ${cl})`, remaining: rounds, spellId: spell.id, attacker };
}

/** The damage (or healing) a spell rolls at a given caster level, with any caveat the formula
 *  alone does not carry. Null when the spell's damage is not a plain rollable formula. */
export function spellDamageAt(spell: SpellDef, casterLevel: number): { formula: string; label: string; note?: string } | null {
  if (!spell.damage) return null;
  const cl = Math.max(1, Math.floor(casterLevel));
  return {
    formula: spell.damage.at(cl),
    label: spell.damage.label ?? 'damage',
    ...(spell.damage.note ? { note: spell.damage.note(cl) } : {}),
  };
}
