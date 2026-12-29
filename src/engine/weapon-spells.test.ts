import { describe, expect, it } from 'vitest';
import { allyCastableBuffs, castChoice, defaultCastChoice, moveWeaponBuff, spellBuffTimer, weaponOfTimer } from './buffs';
import { newCharacter, withDecision } from './character';
import { addTimer, advanceTime } from './clock';
import { resolve } from './resolve';
import { activateWornItem, startWornSpell } from './worn-items';
import { emptyPlayState, type CharacterDoc } from './types';
import { SPELLS, spellById, UNARMED_STRIKE_ID } from '../content/index';

// Magic weapon and greater magic weapon (Core Rulebook). Each gives one weapon an enhancement bonus
// on attack and damage rolls: +1 for 1 minute per level, or +1 per four caster levels (maximum +5)
// for 1 hour per level. The bonus does not stack with the weapon's own enhancement or masterwork.

const MAGIC_WEAPON = spellById.get('magic-weapon')!;
const GREATER = spellById.get('greater-magic-weapon')!;

/** A 5th-level character with Str 17 (+3) and Dex 14 (+2). As a fighter (BAB +5) an ordinary
 *  longsword is +8, 1d8+3 and a longbow +7, 1d8. */
function hero(opts: { main?: string; owned?: string[]; quality?: Record<string, unknown>; cls?: string; race?: string; feats?: Record<string, string>; worn?: string[] } = {}): CharacterDoc {
  let d = newCharacter('t-weapon-spells', 'Valeria');
  d = withDecision(d, 'ability-base', { str: 15, dex: 14, con: 14, int: 10, wis: 12, cha: 8 });
  d = withDecision(d, 'race', opts.race ?? 'human');
  d = withDecision(d, 'floating-bonus', ['str']);
  d = withDecision(d, 'alignment', 'LN');
  d = withDecision(d, 'class', opts.cls ?? 'fighter');
  if (opts.quality) d = withDecision(d, 'item-quality', opts.quality);
  if (opts.feats) d = withDecision(d, 'feats', opts.feats);
  if (opts.worn) d = withDecision(d, 'worn-items', opts.worn);
  const main = opts.main ?? 'longsword';
  return {
    ...d, level: 5, purchases: Object.fromEntries([main, ...(opts.owned ?? [])].map((id) => [id, 1])),
    equipped: { armor: null, mainHand: main, offHand: null },
  };
}
const attacks = (d: CharacterDoc) => resolve(d).sheet.attacks;
const cast = (d: CharacterDoc, spell: typeof GREATER, cl: number, weaponId: string, id = 'spell'): CharacterDoc =>
  ({ ...d, play: addTimer(d.play ?? emptyPlayState(), spellBuffTimer(spell, cl, id, weaponId)!) });
const line = (d: CharacterDoc, id: string, mode?: string) => attacks(d).find((a) => a.id === id && a.mode === mode)!;
const numbers = (d: CharacterDoc, id: string, mode?: string) => [line(d, id, mode).bonuses[0], line(d, id, mode).damage];
const weapons = (d: CharacterDoc, spell = MAGIC_WEAPON, cl = 5) => castChoice(spell, cl, attacks(d))!.options;

describe('magic weapon: bonus and duration', () => {
  it('magic weapon is +1 at any level, for 1 minute per caster level', () => {
    for (const cl of [1, 5, 20]) {
      const t = spellBuffTimer(MAGIC_WEAPON, cl, 'x', 'longsword')!;
      expect(t.weaponEnhancement).toEqual({ weaponId: 'longsword', bonus: 1, source: 'Magic Weapon' });
      expect(t.remaining).toBe(cl * 10);
    }
  });

  it('greater magic weapon is +1 per four caster levels, maximum +5, for 1 hour per level', () => {
    const at = (cl: number) => spellBuffTimer(GREATER, cl, 'x', 'longsword')!;
    expect([4, 5, 7, 8, 11, 12, 16, 20, 24].map((cl) => at(cl).weaponEnhancement!.bonus)).toEqual([1, 1, 1, 2, 2, 3, 4, 5, 5]);
    expect(at(5).remaining).toBe(5 * 600);
    expect(spellBuffTimer(GREATER, 5, 'x', 'longsword', undefined, ['extend-spell'])!.remaining).toBe(10 * 600);
  });

  it('starts nothing without a weapon, or with no bonus to give', () => {
    expect(spellBuffTimer(MAGIC_WEAPON, 5, 'x')).toBeNull();
    expect(spellBuffTimer(GREATER, 3, 'x', 'longsword')).toBeNull(); // below caster level 4
  });

  it('an ally can cast either on you', () => {
    const ids = allyCastableBuffs(SPELLS).map((s) => s.id);
    expect(ids).toContain('magic-weapon');
    expect(ids).toContain('greater-magic-weapon');
  });
});

describe('magic weapon: on the attack lines', () => {
  it('raises the one weapon’s attack and damage, and names the spell', () => {
    const d = hero({ owned: ['battleaxe'] });
    const on = cast(d, GREATER, 8, 'longsword');
    expect(numbers(d, 'longsword')).toEqual([8, '1d8+3']);
    expect(numbers(on, 'longsword')).toEqual([10, '1d8+5']);
    expect(line(on, 'longsword').attackLines).toContainEqual({ label: 'Greater Magic Weapon (enhancement)', value: 2 });
    expect(line(on, 'longsword').lentEnhancement).toBe('+2 greater magic weapon');
    expect(numbers(on, 'battleaxe')).toEqual(numbers(d, 'battleaxe'));
  });

  it('works on a bow, which adds the bonus to its arrows', () => {
    const d = hero({ main: 'longbow' });
    expect(numbers(d, 'longbow')).toEqual([7, '1d8']);
    expect(numbers(cast(d, MAGIC_WEAPON, 5, 'longbow'), 'longbow')).toEqual([8, '1d8+1']);
  });

  it('does not stack with masterwork: +1 improves the damage only', () => {
    const d = hero({ quality: { longsword: { masterwork: true } } });
    expect(numbers(d, 'longsword')).toEqual([9, '1d8+3']);
    expect(numbers(cast(d, MAGIC_WEAPON, 5, 'longsword'), 'longsword')).toEqual([9, '1d8+4']);
  });

  it('replaces a lower enhancement bonus on the weapon rather than adding to it', () => {
    const d = hero({ quality: { longsword: { enhancement: 1 } } });
    expect(numbers(cast(d, GREATER, 12, 'longsword'), 'longsword')).toEqual([11, '1d8+6']); // +3, not +4
  });

  it('with a scabbard of vigor the higher bonus applies, and the spell is still there after it', () => {
    const spelled = cast(hero({ worn: ['scabbard-of-vigor'] }), MAGIC_WEAPON, 5, 'longsword');
    const both = { ...spelled, play: activateWornItem(spelled.play, resolve(spelled).sheet.worn[0], 'longsword', 4, 'scabbard') };
    expect(numbers(both, 'longsword')).toEqual([12, '1d8+7']);
    const later = { ...both, play: advanceTime(both.play!, 1).play };
    expect(numbers(later, 'longsword')).toEqual([9, '1d8+4']);
  });
});

describe('magic weapon: which weapon', () => {
  it('offers each weapon once, melee or ranged, the one in hand first', () => {
    // The dagger's thrown line is the same dagger.
    expect(weapons(hero({ owned: ['dagger', 'longbow'] })).map((w) => w.name)).toEqual(['Longsword', 'Dagger', 'Longbow']);
  });

  it('marks the weapons whose own bonus is as high, at this caster level', () => {
    const d = hero({ owned: ['dagger'], quality: { longsword: { enhancement: 2 }, dagger: { masterwork: true } } });
    const noGain = (spell: typeof GREATER, cl: number) => weapons(d, spell, cl).filter((w) => w.noGain).map((w) => w.name);
    expect(noGain(MAGIC_WEAPON, 5)).toEqual(['+2 Longsword']);
    expect(noGain(GREATER, 8)).toEqual(['+2 Longsword']);
    expect(noGain(GREATER, 12)).toEqual([]);
  });

  it('takes a monk’s or brawler’s unarmed strike, but nobody else’s', () => {
    const fists = (d: CharacterDoc) => weapons(d).some((w) => w.id === UNARMED_STRIKE_ID);
    expect(fists(hero({ cls: 'monk' }))).toBe(true);
    expect(fists(hero({ cls: 'brawler' }))).toBe(true);
    const trained = hero({ feats: { 'feat-1': 'improved-unarmed-strike' } });
    expect(attacks(trained).some((a) => a.slot === 'unarmed')).toBe(true); // the line is there…
    expect(fists(trained)).toBe(false); // …but it is a natural weapon, which needs magic fang
  });

  it('reaches a monk’s flurry as well as the single strike', () => {
    const d = hero({ cls: 'monk' });
    const on = cast(d, GREATER, 8, UNARMED_STRIKE_ID);
    for (const mode of [undefined, 'flurry'])
      expect(line(on, UNARMED_STRIKE_ID, mode).bonuses).toEqual(line(d, UNARMED_STRIKE_ID, mode).bonuses.map((b) => b + 2));
  });

  it('never offers natural attacks', () => {
    const d = hero({ race: 'lizardfolk' });
    expect(attacks(d).some((a) => a.slot === 'natural')).toBe(true);
    expect(weapons(d).map((w) => w.name)).toEqual(['Longsword']);
  });

  it('casting without choosing takes the first weapon that gains, and none if none would', () => {
    const pick = (d: CharacterDoc) => defaultCastChoice(castChoice(MAGIC_WEAPON, 5, attacks(d)));
    expect(pick(hero({ owned: ['dagger'] }))).toBe('longsword');
    expect(pick(hero({ owned: ['dagger'], quality: { longsword: { enhancement: 1 } } }))).toBe('dagger');
    expect(pick(hero({ quality: { longsword: { enhancement: 1 } } }))).toBeUndefined();
  });

  it('a spell’s target can be corrected afterwards; a scabbard’s cannot', () => {
    const d = cast(hero({ owned: ['dagger'] }), MAGIC_WEAPON, 5, 'longsword');
    const moved = { ...d, play: moveWeaponBuff(d.play, 'spell', 'dagger') };
    expect(numbers(moved, 'longsword')).toEqual([8, '1d8+3']);
    expect(numbers(moved, 'dagger')).toEqual([9, '1d4+4']);
    expect(moved.play.timers[0].remaining).toBe(50);
    const s = hero({ owned: ['dagger'], worn: ['scabbard-of-vigor'] });
    const drawn = activateWornItem(s.play, resolve(s).sheet.worn[0], 'longsword', 4, 'scabbard');
    expect(moveWeaponBuff(drawn, 'scabbard', 'dagger')).toEqual(drawn);
  });

  it('still asks resist energy for its energy type, defaulting to the first', () => {
    const choice = castChoice(spellById.get('resist-energy')!, 5, [])!;
    expect(choice.label).toBe('Energy type');
    expect(defaultCastChoice(choice)).toBe(choice.options[0].id);
    expect(castChoice(spellById.get('divine-favor')!, 5, [])).toBeNull();
  });
});

// Keen edge (Core Rulebook): "doubles the threat range of the weapon", 10 minutes per level, "only on
// piercing or slashing weapons", and it does not stack with keen or Improved Critical.
describe('keen edge', () => {
  const KEEN = spellById.get('keen-edge')!;
  const crit = (d: CharacterDoc, id: string, mode?: string) => line(d, id, mode).crit;

  it('doubles the range as the spell’s own examples say, for 10 minutes a level', () => {
    // "20 becomes 19-20, 19-20 becomes 17-20, and 18-20 becomes 15-20."
    for (const [id, before, on] of [
      ['battleaxe', '×3', '19–20/×3'], ['longsword', '19–20/×2', '17–20/×2'], ['scimitar', '18–20/×2', '15–20/×2'],
      ['gnome-hooked-hammer', '×3/×4', '19–20/×3/×4'],
    ]) {
      const d = hero({ main: id });
      expect(crit(d, id)).toBe(before);
      expect(crit(cast(d, KEEN, 5, id), id)).toBe(on);
    }
    expect(spellBuffTimer(KEEN, 5, 'x', 'longsword')!.remaining).toBe(500);
    expect(spellBuffTimer(KEEN, 5, 'x')).toBeNull();
  });

  it('touches only that weapon, thrown as well as in hand, and leaves its bonuses alone', () => {
    const d = hero({ main: 'dagger', owned: ['longsword'] });
    const on = cast(d, KEEN, 5, 'dagger');
    expect([crit(on, 'dagger'), crit(on, 'dagger', 'thrown'), crit(on, 'longsword')]).toEqual(['17–20/×2', '17–20/×2', '19–20/×2']);
    expect(numbers(on, 'dagger')).toEqual(numbers(d, 'dagger'));
    expect(line(on, 'dagger').lentKeen).toBe('keen edge');
    expect(line(on, 'longsword').lentKeen).toBeUndefined();
  });

  it('can be cast on piercing and slashing weapons only, and not on a fist', () => {
    const ids = weapons(hero({ owned: ['heavy-mace', 'morningstar', 'longbow', 'sling'], cls: 'monk' }), KEEN).map((w) => w.id);
    expect(ids).toContain('longsword');
    expect(ids).toContain('morningstar'); // bludgeoning and piercing
    expect(ids).toContain('longbow');     // its arrows
    for (const id of ['heavy-mace', 'sling', UNARMED_STRIKE_ID]) expect(ids, id).not.toContain(id);
  });

  it('does not stack with keen, Improved Critical or itself', () => {
    const keen = hero({ quality: { longsword: { masterwork: true, enhancement: 1, properties: ['keen'] } } });
    const feat = { ...withDecision(hero({ feats: { 'feat-1': 'improved-critical' } }), 'feat-params', { 'feat-1': 'longsword' }), level: 8 };
    for (const [name, d] of [['+1 Longsword', keen], ['Longsword', feat]] as const) {
      expect(crit(d, 'longsword'), name).toBe('17–20/×2');
      expect(weapons(d, KEEN)).toEqual([{ id: 'longsword', name, noGain: true }]);
      const on = cast(d, KEEN, 5, 'longsword');
      expect(crit(on, 'longsword'), name).toBe('17–20/×2');
      expect(line(on, 'longsword').lentKeen, name).toBeUndefined();
    }
    expect(crit(cast(cast(hero(), KEEN, 5, 'longsword', 'a'), KEEN, 9, 'longsword', 'b'), 'longsword')).toBe('17–20/×2');
  });

  it('runs alongside magic weapon, and each can be moved to another weapon', () => {
    const d = cast(cast(hero({ owned: ['scimitar'] }), KEEN, 5, 'longsword', 'k'), MAGIC_WEAPON, 5, 'longsword', 'm');
    expect([crit(d, 'longsword'), ...numbers(d, 'longsword')]).toEqual(['17–20/×2', 9, '1d8+4']);
    const moved = { ...d, play: moveWeaponBuff(d.play, 'k', 'scimitar') };
    expect([crit(moved, 'longsword'), crit(moved, 'scimitar'), ...numbers(moved, 'longsword')]).toEqual(['19–20/×2', '15–20/×2', 9, '1d8+4']);
  });

  it('a scabbard’s is on the blade that was in it, and stays there', () => {
    const d = hero({ owned: ['scimitar'], worn: ['scabbard-of-keen-edges'] });
    const play = startWornSpell(d.play, resolve(d).sheet.worn[0], 's', 'longsword');
    expect(weaponOfTimer(play.timers[0], attacks(d))).toEqual({ weaponId: 'longsword', options: [] });
    expect(moveWeaponBuff(play, 's', 'scimitar').timers).toEqual(play.timers);
  });
});
