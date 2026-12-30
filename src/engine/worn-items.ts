// Using a worn item's daily power. Pure functions over PlayState, like the clock: the play sheet
// says what was used, and stores what comes back.

import { spellById } from '../content/index';
import { spellBuffTimer } from './buffs';
import { addTimer } from './clock';
import { recalledLevelKey } from './resolve';
import { normalizePlayState, type PlayState, type WornActivation } from './types';

type Usable = { name: string; activation?: WornActivation };

/** Use a worn item's power on a weapon: spends one of the day's uses and starts the timer that
 *  carries the bonus, in one step so neither can happen without the other. Returns the play state
 *  unchanged when there is no use left, or when the bonus is not one that would improve the weapon.
 *
 *  Drawing the weapon is what triggers it ("as part of the action of drawing forth the weapon"), so
 *  this costs no action of its own; the draw is spent on the action bar like any other. */
export function activateWornItem(play: PlayState | undefined, item: Usable, weaponId: string, bonus: number, timerId: string): PlayState {
  const p = normalizePlayState(play);
  const power = item.activation;
  if (power?.kind !== 'weapon') return p;
  const used = p.usedPools[power.poolId] ?? 0;
  const choice = power.weapons.find((w) => w.id === weaponId)?.choices.find((c) => c.bonus === bonus);
  if (used >= power.perDay || !choice?.gains) return p;
  return addTimer({ ...p, usedPools: { ...p.usedPools, [power.poolId]: used + 1 } }, {
    id: timerId, label: item.name, remaining: choice.rounds, weaponEnhancement: { weaponId, bonus },
  });
}

/** Switch on a worn item that puts a spell on its wearer. The spell's own bonuses run under the
 *  item's name. One with uses spends a use now and lasts its set time; one with a daily allowance of
 *  rounds runs until it is stopped or they are gone, and the clock spends them as they pass. A
 *  scabbard that casts on the blade in it needs that weapon's id. Returns the play state unchanged
 *  when nothing is left, it is already on, or the spell would do nothing for that weapon. */
export function startWornSpell(play: PlayState | undefined, item: Usable, timerId: string, weaponId?: string): PlayState {
  const p = normalizePlayState(play);
  const power = item.activation;
  if (power?.kind !== 'spell') return p;
  const { poolId, perDay, duration } = power;
  const used = p.usedPools[poolId] ?? 0;
  const spell = spellById.get(power.spellId);
  const cast = spell && spellBuffTimer(spell, power.casterLevel, timerId, weaponId);
  const timer = cast?.keenWeapon ? { ...cast, keenWeapon: { ...cast.keenWeapon, fixed: true as const } } : cast;
  if (power.weapons && !power.weapons.some((w) => w.id === weaponId && w.gains)) return p;
  if (!timer || used >= perDay || p.timers.some((t) => t.drawsOn?.poolId === poolId)) return p;
  return duration.unit === 'uses'
    ? addTimer({ ...p, usedPools: { ...p.usedPools, [poolId]: used + 1 } }, { ...timer, label: item.name, remaining: duration.rounds })
    : addTimer(p, { ...timer, label: item.name, remaining: perDay - used, drawsOn: { poolId, spent: 0 } });
}

/** Prepare a spent spell again with a pearl of power, "just as if it had not been cast": spends the
 *  use and frees the slot in one step. Whatever the spell started keeps running. Returns the play
 *  state unchanged when there is no use left, or the pearl cannot recall that spell. */
export function recallSpell(play: PlayState | undefined, item: Usable, spellKey: string): PlayState {
  const p = normalizePlayState(play);
  const power = item.activation;
  if (power?.kind !== 'recall') return p;
  const { poolId, perDay } = power;
  const used = p.usedPools[poolId] ?? 0;
  const spell = power.spells.find((s) => s.id === spellKey);
  if (!spell || used >= perDay) return p;
  const { classId, slotLevel, slot, level } = spell;
  const next: PlayState = {
    ...p, usedPools: { ...p.usedPools, [poolId]: used + 1, ...(perDay > 1 ? { [recalledLevelKey(poolId, level)]: 1 } : {}) },
  };
  return slot === 'bonus'
    ? { ...next, castBonus: { ...p.castBonus, [classId]: { ...p.castBonus?.[classId], [slotLevel]: false } } }
    : { ...next, castPrepared: { ...p.castPrepared, [classId]: {
        ...p.castPrepared?.[classId], [slotLevel]: (p.castPrepared?.[classId]?.[slotLevel] ?? []).filter((i) => i !== slot),
      } } };
}

/** Correct how much of a worn item's day has been used, by hand. An effect running on that allowance
 *  is given the time that leaves it, so the two never disagree, and ends if that is none. A pearl
 *  given a use back forgets which level it had recalled, since there is no telling which was undone. */
export function setWornUses(play: PlayState | undefined, power: WornActivation, used: number): PlayState {
  const p = normalizePlayState(play);
  const now = Math.max(0, Math.min(power.perDay, used));
  const pools = now < (p.usedPools[power.poolId] ?? 0)
    ? Object.fromEntries(Object.entries(p.usedPools).filter(([id]) => !id.startsWith(recalledLevelKey(power.poolId, ''))))
    : p.usedPools;
  return {
    ...p, usedPools: { ...pools, [power.poolId]: now },
    timers: p.timers
      .map((t) => (t.drawsOn?.poolId === power.poolId ? { ...t, remaining: power.perDay - now } : t))
      .filter((t) => t.remaining > 0),
  };
}
