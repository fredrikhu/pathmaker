import { describe, expect, it } from 'vitest';
import { newCharacter, withDecision } from './character';
import { resolve } from './resolve';
import { advanceTime, nextRound, rest } from './clock';
import { activateWornItem } from './worn-items';
import { emptyPlayState, type CharacterDoc, type PlayState } from './types';
import * as C from '../content/index';

// The scabbard of vigor's use button (Advanced Player's Guide). "Once per day, as part of the action
// of drawing forth the weapon held by the scabbard, the wearer can order it to endow the weapon with
// an enhancement bonus on attack and damage rolls": +4 for 1 round, +3 for 3, +2 for 5, +1 for 10.

/** A human fighter 5 with Str 17 (+3) and Dex 14 (+2), so BAB +5 makes an ordinary longsword +8,
 *  1d8+3. */
function fighter(opts: { main?: string; off?: string; owned?: string[]; quality?: Record<string, unknown>; worn?: string[] } = {}): CharacterDoc {
  let d = newCharacter('t-scabbard', 'Valeria');
  d = withDecision(d, 'ability-base', { str: 15, dex: 14, con: 14, int: 10, wis: 12, cha: 8 });
  d = withDecision(d, 'race', 'human');
  d = withDecision(d, 'floating-bonus', ['str']);
  d = withDecision(d, 'alignment', 'LN');
  d = withDecision(d, 'class', 'fighter');
  d = withDecision(d, 'worn-items', opts.worn ?? ['scabbard-of-vigor']);
  if (opts.quality) d = withDecision(d, 'item-quality', opts.quality);
  const main = opts.main ?? 'longsword';
  const owned = [main, ...(opts.off ? [opts.off] : []), ...(opts.owned ?? [])];
  return {
    ...d, level: 5, purchases: Object.fromEntries(owned.map((id) => [id, 1])),
    equipped: { armor: null, mainHand: main, offHand: opts.off ?? null },
  };
}

let nextId = 0;
/** Press the button on the worn item at `index`. */
function use(d: CharacterDoc, weaponId: string, bonus: number, index = 0): CharacterDoc {
  return { ...d, play: activateWornItem(d.play, resolve(d).sheet.worn[index], weaponId, bonus, `t${nextId++}`) };
}
const after = (d: CharacterDoc, fn: (p: PlayState) => { play: PlayState }): CharacterDoc => ({ ...d, play: fn(d.play!).play });
const line = (d: CharacterDoc, id: string, mode?: string) =>
  resolve(d).sheet.attacks.find((a) => a.id === id && a.mode === mode)!;
const numbers = (d: CharacterDoc, id: string, mode?: string) => {
  const a = line(d, id, mode);
  return [a.bonuses[0], a.damage];
};
const power = (d: CharacterDoc, index = 0) => resolve(d).sheet.worn[index].activation!;

describe('scabbard of vigor: what the button offers', () => {
  it('carries the published bonuses and durations, once per day', () => {
    expect(C.wondrousItemById.get('scabbard-of-vigor')!.activation).toEqual({
      perDay: 1,
      weaponEnhancement: [{ bonus: 4, rounds: 1 }, { bonus: 3, rounds: 3 }, { bonus: 2, rounds: 5 }, { bonus: 1, rounds: 10 }],
    });
  });

  it('is there for the scabbard and for no other worn item', () => {
    const { worn } = resolve(fighter({ worn: ['boots-of-speed', 'scabbard-of-vigor'] })).sheet;
    expect(worn[0].activation).toBeUndefined();
    expect(worn[1].activation).toBeDefined();
  });

  it('lists each melee weapon once, the one in hand first, and leaves out bows', () => {
    // The dagger has a thrown line as well; it is still one dagger to draw.
    const d = fighter({ main: 'dagger', owned: ['longsword', 'longbow'], quality: { longsword: { enhancement: 1 } } });
    expect(power(d).weapons.map((w) => w.name)).toEqual(['Dagger', '+1 Longsword']);
  });

  it('has nothing to offer a character with only a bow', () => {
    expect(power(fighter({ main: 'longbow' })).weapons).toEqual([]);
  });

  it('marks the bonuses the weapon already matches as no gain', () => {
    const gains = (quality: Record<string, unknown>) =>
      power(fighter({ quality })).weapons[0].choices.filter((c) => c.gains).map((c) => c.bonus);
    expect(gains({})).toEqual([4, 3, 2, 1]);
    expect(gains({ longsword: { masterwork: true } })).toEqual([4, 3, 2, 1]); // masterwork adds no damage
    expect(gains({ longsword: { enhancement: 2 } })).toEqual([4, 3]);
    expect(gains({ longsword: { enhancement: 4 } })).toEqual([]);
  });
});

describe('scabbard of vigor: the bonus', () => {
  it('raises attack and damage of the drawn weapon, and names itself in the breakdown', () => {
    const d = fighter();
    expect(numbers(d, 'longsword')).toEqual([8, '1d8+3']);
    const on = use(d, 'longsword', 4);
    expect(numbers(on, 'longsword')).toEqual([12, '1d8+7']);
    const a = line(on, 'longsword');
    expect(a.attackLines).toContainEqual({ label: 'Scabbard of vigor (enhancement)', value: 4 });
    expect(a.damageLines).toContainEqual({ label: 'Scabbard of vigor (enhancement)', value: 4 });
    expect(a.lentEnhancement).toBe('+4 scabbard of vigor');
    // The breakdown still adds up to the number it explains.
    expect(a.attackLines.reduce((n, l) => n + l.value, 0)).toBe(12);
  });

  it('touches no other weapon, nor the general melee bonus', () => {
    const d = fighter({ owned: ['battleaxe'] });
    const on = use(d, 'longsword', 4);
    expect(numbers(on, 'battleaxe')).toEqual(numbers(d, 'battleaxe'));
    expect(line(on, 'battleaxe').lentEnhancement).toBeUndefined();
    expect(resolve(on).sheet.stats['attack:melee'].total).toBe(resolve(d).sheet.stats['attack:melee'].total);
  });

  it('replaces the weapon’s own enhancement bonus rather than adding to it', () => {
    const d = fighter({ quality: { longsword: { enhancement: 2 } } });
    expect(numbers(d, 'longsword')).toEqual([10, '1d8+5']);
    const on = use(d, 'longsword', 3);
    expect(numbers(on, 'longsword')).toEqual([11, '1d8+6']); // +3, not +5
    expect(line(on, 'longsword').attackLines.some((l) => l.label === 'Enhancement +2')).toBe(false);
    expect(line(on, 'longsword').notes.join(' ')).toContain('does not stack with this weapon’s own +2');
  });

  it('on a masterwork weapon, +1 improves the damage only', () => {
    const d = fighter({ quality: { longsword: { masterwork: true } } });
    expect(numbers(d, 'longsword')).toEqual([9, '1d8+3']);
    expect(numbers(use(d, 'longsword', 1), 'longsword')).toEqual([9, '1d8+4']);
    expect(numbers(use(d, 'longsword', 2), 'longsword')).toEqual([10, '1d8+5']);
  });

  it('follows the weapon when it is thrown', () => {
    const d = fighter({ main: 'dagger' });
    expect(numbers(d, 'dagger', 'thrown')).toEqual([7, '1d4+3']); // Dex +2
    const on = use(d, 'dagger', 2);
    expect(numbers(on, 'dagger')).toEqual([10, '1d4+5']);
    expect(numbers(on, 'dagger', 'thrown')).toEqual([9, '1d4+5']);
  });

  it('reaches every attack of a flurry with a monk weapon', () => {
    const d = withDecision(fighter({ main: 'kama' }), 'class', 'monk');
    const before = line(d, 'kama', 'flurry').bonuses;
    expect(before.length).toBeGreaterThan(1);
    expect(line(use(d, 'kama', 3), 'kama', 'flurry').bonuses).toEqual(before.map((b) => b + 3));
  });

  it('stops counting once the weapon itself is enchanted past it', () => {
    const on = use(fighter(), 'longsword', 1);
    const better = withDecision(on, 'item-quality', { longsword: { enhancement: 3 } });
    expect(numbers(better, 'longsword')).toEqual([11, '1d8+6']);
    expect(line(better, 'longsword').lentEnhancement).toBeUndefined();
  });
});

describe('scabbard of vigor: once a day, for a few rounds', () => {
  it.each([[4, 1], [3, 3], [2, 5], [1, 10]])('+%i lasts %i round(s)', (bonus, rounds) => {
    let d = use(fighter(), 'longsword', bonus);
    for (let r = 1; r < rounds; r++) d = after(d, nextRound);
    expect(numbers(d, 'longsword')[0]).toBe(8 + bonus);
    d = after(d, nextRound);
    expect(numbers(d, 'longsword')).toEqual([8, '1d8+3']);
    expect(d.play!.timers).toEqual([]);
  });

  it('is spent after one use, and the bonus running out does not give it back', () => {
    const once = use(fighter(), 'longsword', 4);
    expect(use(once, 'longsword', 3).play).toEqual(once.play);
    const later = after(once, (p) => advanceTime(p, 100));
    expect(use(later, 'longsword', 3).play!.timers).toEqual([]);
  });

  it('comes back after a rest, which also ends the bonus', () => {
    const rested = after(use(fighter(), 'longsword', 1), (p) => rest(p, 5));
    expect(numbers(rested, 'longsword')).toEqual([8, '1d8+3']);
    expect(numbers(use(rested, 'longsword', 4), 'longsword')).toEqual([12, '1d8+7']);
  });

  it('spends nothing on a weapon you do not have, or a bonus that would not help', () => {
    const d = fighter({ quality: { longsword: { enhancement: 2 } } });
    expect(use(d, 'greatsword', 4).play).toEqual(emptyPlayState());
    expect(use(d, 'longsword', 2).play).toEqual(emptyPlayState());
    expect(use(d, 'longsword', 5).play).toEqual(emptyPlayState()); // never offered
  });

  it('two scabbards each have their own use, one per weapon', () => {
    const d = fighter({ off: 'short-sword', worn: ['scabbard-of-vigor', 'cloak-resistance-1', 'scabbard-of-vigor'] });
    expect(power(d, 0).poolId).not.toBe(power(d, 2).poolId);
    const before = [numbers(d, 'longsword')[0], numbers(d, 'short-sword')[0]] as number[];
    const both = use(use(d, 'longsword', 4, 0), 'short-sword', 2, 2);
    expect([numbers(both, 'longsword')[0], numbers(both, 'short-sword')[0]]).toEqual([before[0] + 4, before[1] + 2]);
    // Both on the one weapon: same bonus type, so the higher applies rather than +6.
    expect(numbers(use(use(d, 'longsword', 4, 0), 'longsword', 2, 2), 'longsword')[0]).toBe(before[0] + 4);
  });
});
