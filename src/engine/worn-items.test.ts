import { describe, expect, it } from 'vitest';
import { newCharacter, withDecision } from './character';
import { resolve } from './resolve';
import { addTimer, advanceTime, nextRound, removeTimer, rest } from './clock';
import { activateWornItem, setWornUses, startWornSpell } from './worn-items';
import { spellBuffTimer } from './buffs';
import { emptyPlayState, type CharacterDoc, type PlayState, type WornWeaponPower } from './types';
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
const power = (d: CharacterDoc, index = 0) => resolve(d).sheet.worn[index].activation as WornWeaponPower;

describe('scabbard of vigor: what the button offers', () => {
  it('carries the published bonuses and durations, once per day', () => {
    expect(C.wondrousItemById.get('scabbard-of-vigor')!.activation).toEqual({
      kind: 'weapon',
      perDay: 1,
      weaponEnhancement: [{ bonus: 4, rounds: 1 }, { bonus: 3, rounds: 3 }, { bonus: 2, rounds: 5 }, { bonus: 1, rounds: 10 }],
    });
  });

  it('is there for the scabbard and not for an item with only a standing bonus', () => {
    const { worn } = resolve(fighter({ worn: ['cloak-resistance-1', 'scabbard-of-vigor'] })).sheet;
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

// ---- Items that put a spell on their wearer ----

/** Press "use" on the first worn item. */
const start = (d: CharacterDoc): CharacterDoc => ({ ...d, play: startWornSpell(d.play, resolve(d).sheet.worn[0], `t${nextId++}`) });
const stop = (d: CharacterDoc): CharacterDoc => ({ ...d, play: removeTimer(d.play!, d.play!.timers[0].id) });
const total = (d: CharacterDoc, id: string) => resolve(d).sheet.stats[id].total;
/** What haste moves: melee and ranged attack, AC, Reflex and land speed. */
const pace = (d: CharacterDoc) => [...['attack:melee', 'attack:ranged', 'ac', 'save:ref'].map((id) => total(d, id)), resolve(d).sheet.speed.base];
const spell = (id: string, cl: number) => spellBuffTimer(C.spellById.get(id)!, cl, `t${nextId++}`)!;
const withSpell = (d: CharacterDoc, id: string, cl: number): CharacterDoc => ({ ...d, play: addTimer(d.play ?? emptyPlayState(), spell(id, cl)) });

describe('boots of speed: haste for up to 10 rounds a day, not necessarily in a row', () => {
  const boots = () => fighter({ worn: ['boots-of-speed'] });
  const USES = 'worn:boots-of-speed:0';
  const used = (d: CharacterDoc) => d.play!.usedPools[USES] ?? 0;

  it('hastes the wearer: +1 attack, AC and Reflex, +30 ft', () => {
    // Fighter 5, Str 17, Dex 14: melee +8, ranged +7, AC 12, Reflex +3, 30 ft.
    expect(pace(boots())).toEqual([8, 7, 12, 3, 30]);
    const on = start(boots());
    expect(pace(on)).toEqual([9, 8, 13, 4, 60]);
    expect(on.play!.timers[0]).toMatchObject({ label: 'Boots of speed', spellId: 'haste', remaining: 10 });
  });

  it('uses a round of the day for each that ends, and keeps the rest when stopped', () => {
    let d = start(boots());
    for (let i = 0; i < 3; i++) d = after(d, nextRound);
    expect(used(d)).toBe(3);
    d = stop(d);
    expect(used(d)).toBe(3);
    expect(pace(d)).toEqual(pace(boots()));
    d = start(d);
    expect(d.play!.timers[0].remaining).toBe(7);
    for (let i = 0; i < 7; i++) d = after(d, nextRound);
    expect(d.play!.timers).toEqual([]);
    expect(used(d)).toBe(10);
    expect(start(d).play!.timers).toEqual([]); // nothing left today
  });

  it('charges the round it was started in even when stopped before it ends', () => {
    const d = stop(start(boots()));
    expect(used(d)).toBe(1);
    expect(start(d).play!.timers[0].remaining).toBe(9);
  });

  it('never uses more than it has when a longer time passes', () => {
    const d = after(after(start(boots()), nextRound), (p) => advanceTime(p, 600));
    expect(used(d)).toBe(10);
    expect(d.play!.timers).toEqual([]);
  });

  it('cannot be switched on twice, and says when it is on', () => {
    const on = start(boots());
    expect(start(on).play).toEqual(on.play);
    expect(resolve(on).sheet.worn[0].activation).toMatchObject({ kind: 'spell', runningId: on.play!.timers[0].id });
    expect(resolve(stop(on)).sheet.worn[0].activation).not.toHaveProperty('runningId');
  });

  it('a night’s rest restores all 10, even for boots left running at bedtime', () => {
    const d = after(after(start(boots()), nextRound), (p) => rest(p, 5));
    expect(d.play!.timers).toEqual([]);
    expect(used(d)).toBe(0);
  });

  it('does not stack with haste from somebody else, which outlasts it', () => {
    const both = withSpell(start(boots()), 'haste', 5);
    expect(pace(both)).toEqual([9, 8, 13, 4, 60]); // +1 and +30 ft once each
    expect(pace(stop(both))).toEqual([9, 8, 13, 4, 60]);
  });

  it('correcting the count by hand moves the time left with it', () => {
    const on = start(boots());
    const spell = resolve(on).sheet.worn[0].activation!;
    const six = setWornUses(on.play, spell, 6);
    expect([six.usedPools[USES], six.timers[0].remaining]).toEqual([6, 4]);
    expect(setWornUses(on.play, spell, 10).timers).toEqual([]);
    expect(setWornUses(on.play, spell, 99).usedPools[USES]).toBe(10);
  });
});

describe('bracers of falcon’s aim: aspect of the falcon, once a day for a minute', () => {
  const bracers = () => fighter({ worn: ['bracers-falcons-aim'] });

  it('gives +1 on ranged attacks and +3 on Perception for 10 rounds, and no more that day', () => {
    const d = bracers();
    const on = start(d);
    expect(total(on, 'attack:ranged') - total(d, 'attack:ranged')).toBe(1);
    expect(total(on, 'skill:perception') - total(d, 'skill:perception')).toBe(3);
    expect(total(on, 'attack:melee')).toBe(total(d, 'attack:melee'));
    expect(on.play!.timers[0].remaining).toBe(10);
    const over = after(on, (p) => advanceTime(p, 10));
    expect(total(over, 'attack:ranged')).toBe(total(d, 'attack:ranged'));
    expect(start(over).play!.timers).toEqual([]);
    expect(start(after(over, (p) => rest(p, 5))).play!.timers).toHaveLength(1);
  });

  it('cannot be used from under another pair of bracers', () => {
    const { worn } = resolve(fighter({ worn: ['bracers-armor-1', 'bracers-falcons-aim'] })).sheet;
    expect(worn[1]).toMatchObject({ active: false });
    expect(worn[1].activation).toBeUndefined();
  });
});

describe('the same spell twice', () => {
  it('counts once, the stronger casting of it', () => {
    const d = fighter();
    expect(pace(withSpell(withSpell(d, 'haste', 5), 'haste', 9))).toEqual(pace(withSpell(d, 'haste', 5)));
    // Different spells still stack where their types allow: haste's untyped +1 with bless's morale +1.
    expect(total(withSpell(withSpell(d, 'haste', 5), 'bless', 5), 'attack:melee')).toBe(total(d, 'attack:melee') + 2);
  });

  it('no spell lists two bonuses that this would mistake for one', () => {
    for (const s of C.SPELLS) {
      if (!s.buff) continue;
      const keys = s.buff.at(10, s.buff.param?.options[0].id).effects.map((e) => [e.target, e.type, e.condition ?? ''].join('|'));
      expect(new Set(keys).size, s.id).toBe(keys.length);
    }
  });

  it('haste’s speed is an enhancement bonus, so the higher of it and longstrider applies', () => {
    const d = fighter();
    expect(resolve(withSpell(d, 'longstrider', 5)).sheet.speed.base).toBe(40);
    expect(resolve(withSpell(withSpell(d, 'longstrider', 5), 'haste', 5)).sheet.speed.base).toBe(60);
  });
});

describe('worn items that act as a spell name one the engine can run', () => {
  it('every one resolves to a buff with bonuses and needs no choice', () => {
    for (const item of C.WONDROUS_ITEMS) {
      if (item.activation?.kind !== 'spell') continue;
      const buff = C.spellById.get(item.activation.spellId)?.buff;
      expect(buff, item.id).toBeDefined();
      expect(buff!.param, item.id).toBeUndefined();
      expect(buff!.at(item.activation.casterLevel).effects.length, item.id).toBeGreaterThan(0);
    }
  });
});
