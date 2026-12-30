import { describe, expect, it } from 'vitest';
import { allyCastableBuffs, spellBuffTimer, spellDamageAt } from './buffs';
import { newCharacter, withDecision } from './character';
import { addTimer } from './clock';
import { resolve } from './resolve';
import { emptyPlayState, type CharacterDoc } from './types';
import { SPELLS, spellById } from '../content/index';

// Ultimate Magic's cleric spells on a real sheet. The lists, levels and formulas themselves are
// checked in content.test.ts.

function hero(cls: string, level: number, race = 'human'): CharacterDoc {
  let d = newCharacter('t-um', 'Kadric');
  d = withDecision(d, 'ability-base', { str: 14, dex: 12, con: 14, int: 10, wis: 14, cha: 14 });
  d = withDecision(d, 'race', race);
  if (race === 'human') d = withDecision(d, 'floating-bonus', ['wis']);
  d = withDecision(d, 'alignment', 'LG');
  d = withDecision(d, 'class', cls);
  return { ...d, level };
}
const running = (d: CharacterDoc, ids: string[], cl: number): CharacterDoc => ({
  ...d,
  play: ids.reduce((p, id) => addTimer(p, spellBuffTimer(spellById.get(id)!, cl, id)!), d.play ?? emptyPlayState()),
});
const stat = (d: CharacterDoc, id: string) => resolve(d).sheet.stats[id];
const gain = (d: CharacterDoc, on: CharacterDoc, id: string) => stat(on, id).total - stat(d, id).total;

describe('Ultimate Magic buffs on the sheet', () => {
  it('blessing of the mole adds 2 to Stealth and nothing else', () => {
    const d = hero('warpriest', 7);
    const on = running(d, ['blessing-of-the-mole'], 7);
    expect(gain(d, on, 'skill:stealth')).toBe(2);
    expect(gain(d, on, 'skill:perception')).toBe(0);
  });

  it('ride the waves adds 8 to Swim, but not to a race that swims already', () => {
    const d = hero('cleric', 7);
    expect(gain(d, running(d, ['ride-the-waves'], 7), 'skill:swim')).toBe(8);
    const undine = hero('cleric', 7, 'undine');
    expect(gain(undine, running(undine, ['ride-the-waves'], 7), 'skill:swim')).toBe(0);
  });

  it('circle of clarity and protective penumbra are offered on the roll, never in the total', () => {
    const d = hero('cleric', 14);
    const on = running(d, ['circle-of-clarity', 'protective-penumbra'], 14);
    for (const id of ['save:will', 'save:ref', 'skill:perception']) expect(gain(d, on, id), id).toBe(0);
    const extra = (id: string) => stat(on, id).conditional.filter((c) => /Clarity|Penumbra/.test(c.note)).map((c) => [c.note, c.value]);
    expect(extra('skill:perception')).toEqual([['Circle of Clarity', 7]]);
    expect(extra('save:will')).toEqual(expect.arrayContaining([['Circle of Clarity', 4], ['Protective Penumbra', 2]]));
    expect(extra('save:ref')).toEqual([['Protective Penumbra', 2]]);
  });

  it('an ally can cast any of the four on you', () => {
    const ids = allyCastableBuffs(SPELLS).map((s) => s.id);
    for (const id of ['blessing-of-the-mole', 'ride-the-waves', 'circle-of-clarity', 'protective-penumbra']) expect(ids).toContain(id);
  });

  it('spear of purity shows what an evil outsider takes beside the ordinary roll', () => {
    const at = spellDamageAt(spellById.get('spear-of-purity')!, 7)!;
    expect(at.formula).toBe('3d8');
    expect(at.label).toBe('damage');
    expect(at.note).toBe('to evil creatures, half to neutral ones; evil outsiders take 7d6 and are blinded for 1 round');
  });
});

describe('oracle’s vessel is offered to an oracle only', () => {
  it('is a 4th-level choice for the oracle, beside the spells shared with the cleric', () => {
    const slot = resolve(hero('oracle', 8)).slots.find((s) => s.id === 'spell-picks-L4')!;
    const ids = slot.options.map((o) => o.id);
    expect(ids).toContain('oracles-vessel');
    expect(ids).toContain('aura-of-doom');
  });

  it('is in no other class’s choices', () => {
    for (const cls of ['cleric', 'warpriest', 'inquisitor', 'wizard', 'witch', 'shaman']) {
      const offered = resolve(hero(cls, 12)).slots.flatMap((s) => s.options.map((o) => o.id));
      expect(offered, cls).not.toContain('oracles-vessel');
    }
  });
});
