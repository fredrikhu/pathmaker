// Using a worn item's daily power. A pure function over PlayState, like the clock: the play sheet
// says which weapon and which bonus, and stores what comes back.

import { addTimer } from './clock';
import { normalizePlayState, type PlayState, type WornActivation } from './types';

/** Use a worn item's power on a weapon: spends one of the day's uses and starts the timer that
 *  carries the bonus, in one step so neither can happen without the other. Returns the play state
 *  unchanged when there is no use left, or when the bonus is not one that would improve the weapon.
 *
 *  Drawing the weapon is what triggers it ("as part of the action of drawing forth the weapon"), so
 *  this costs no action of its own; the draw is spent on the action bar like any other. */
export function activateWornItem(
  play: PlayState | undefined, item: { name: string; activation?: WornActivation },
  weaponId: string, bonus: number, timerId: string,
): PlayState {
  const p = normalizePlayState(play);
  const power = item.activation;
  if (!power) return p;
  const used = p.usedPools[power.poolId] ?? 0;
  const choice = power.weapons.find((w) => w.id === weaponId)?.choices.find((c) => c.bonus === bonus);
  if (used >= power.perDay || !choice?.gains) return p;
  return addTimer({ ...p, usedPools: { ...p.usedPools, [power.poolId]: used + 1 } }, {
    id: timerId, label: item.name, remaining: choice.rounds, weaponEnhancement: { weaponId, bonus },
  });
}
