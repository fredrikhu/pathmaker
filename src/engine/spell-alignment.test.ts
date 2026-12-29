import { describe, expect, it } from 'vitest';
import { newCharacter, withDecision } from './character';
import { resolve } from './resolve';
import { opposedSpell } from './spell-alignment';
import type { Alignment, CharacterDoc } from './types';
import { CLASSES, classById, deityById, SPELLS, spellById } from '../content/index';

// "A cleric can't cast spells of an alignment opposed to her own or her deity's (if she has one)."

const why = (spell: string, cls: string, alignment: Alignment | null, deity?: string) =>
  opposedSpell(spellById.get(spell)!, classById.get(cls)!, alignment, deity ? deityById.get(deity) : undefined)?.why ?? null;

function hero(cls: string, alignment: Alignment, deity: string, level = 9, extra: Record<string, unknown> = {}): CharacterDoc {
  let d = newCharacter('t-align', 'Kadric');
  d = withDecision(d, 'ability-base', { str: 14, dex: 12, con: 14, int: 10, wis: 16, cha: 14 });
  d = withDecision(d, 'race', 'human');
  d = withDecision(d, 'floating-bonus', ['wis']);
  d = withDecision(d, 'alignment', alignment);
  d = withDecision(d, 'deity', deity);
  d = withDecision(d, 'class', cls);
  for (const [k, v] of Object.entries(extra)) d = withDecision(d, k, v);
  return { ...d, level };
}
const opposed = (d: CharacterDoc) => Object.keys(resolve(d).sheet.casting[0].opposedSpells ?? {});

describe('which classes the rule binds', () => {
  it('is printed for five classes and no others', () => {
    expect(CLASSES.filter((c) => c.noOpposedSpells).map((c) => c.id).sort())
      .toEqual(['cleric', 'druid', 'hunter', 'inquisitor', 'warpriest']);
    for (const cls of ['oracle', 'shaman', 'paladin', 'ranger', 'witch', 'wizard', 'bard'])
      expect(why('animate-dead', cls, 'LG', 'iomedae'), cls).toBeNull();
  });
});

describe('what is opposed to what', () => {
  it('good against evil, and law against chaos', () => {
    const bans = (al: Alignment) => ['dread-bolt', 'spear-of-purity', 'shard-of-chaos', 'arrow-of-law'].filter((s) => why(s, 'cleric', al));
    expect(bans('NG')).toEqual(['dread-bolt']);
    expect(bans('NE')).toEqual(['spear-of-purity']);
    expect(bans('LN')).toEqual(['shard-of-chaos']);
    expect(bans('CN')).toEqual(['arrow-of-law']);
    expect(bans('LG')).toEqual(['dread-bolt', 'shard-of-chaos']);
    expect(bans('CE')).toEqual(['spear-of-purity', 'arrow-of-law']);
    expect(bans('N')).toEqual([]);
  });

  it('a spell of two alignments is lost to either opposite', () => {
    expect(why('archons-aura', 'cleric', 'NE')).toBe('good spell, opposed to your alignment (NE)');
    expect(why('archons-aura', 'cleric', 'CG')).toBe('lawful spell, opposed to your alignment (CG)');
    expect(why('archons-aura', 'cleric', 'LN')).toBeNull();
  });

  it('counts the deity as well as the character, and names whichever it is', () => {
    expect(why('animate-dead', 'warpriest', 'N', 'sarenrae')).toBe('evil spell, opposed to Sarenrae (NG)');
    expect(why('animate-dead', 'warpriest', 'NG', 'sarenrae')).toBe('evil spell, opposed to your alignment (NG)');
    expect(why('animate-dead', 'warpriest', 'N', 'pharasma')).toBeNull();
    // Without a deity, or before an alignment is chosen, only what is known can forbid anything.
    expect(why('animate-dead', 'warpriest', 'N', 'none')).toBeNull();
    expect(why('animate-dead', 'warpriest', null)).toBeNull();
    expect(why('animate-dead', 'warpriest', null, 'sarenrae')).toBe('evil spell, opposed to Sarenrae (NG)');
  });
});

describe('the spells that have an alignment', () => {
  const of = (a: string) => SPELLS.filter((s) => s.alignments?.includes(a as never)).map((s) => s.id);

  it('come in opposites: each family has one of all four, the right way round', () => {
    // Protection from evil is a good spell, and so on. The four of a family differ only in this.
    const families: Record<string, string[]> = {
      good: ['protection-from-evil', 'magic-circle-against-evil', 'dispel-evil', 'holy-smite', 'holy-aura', 'holy-word', 'spear-of-purity'],
      evil: ['protection-from-good', 'magic-circle-against-good', 'dispel-good', 'unholy-blight', 'unholy-aura', 'blasphemy', 'dread-bolt'],
      chaotic: ['protection-from-law', 'magic-circle-against-law', 'dispel-law', 'chaos-hammer', 'cloak-of-chaos', 'word-of-chaos', 'shard-of-chaos'],
      lawful: ['protection-from-chaos', 'magic-circle-against-chaos', 'dispel-chaos', 'order-s-wrath', 'shield-of-law', 'dictum', 'arrow-of-law'],
    };
    for (const [a, ids] of Object.entries(families)) for (const id of ids) expect(spellById.get(id)!.alignments, id).toEqual([a]);
  });

  it('are the 57 whose pages print a descriptor', () => {
    expect(['good', 'evil', 'chaotic', 'lawful'].map((a) => of(a).length)).toEqual([15, 28, 7, 9]);
    expect(SPELLS.filter((s) => s.alignments).length).toBe(57); // two are both good and lawful
    // Unaligned on the page, whatever their names suggest.
    for (const id of ['detect-evil', 'bless-weapon', 'deathwatch', 'eyebite', 'bestow-curse', 'summon-monster-i', 'align-weapon', 'planar-ally'])
      expect(spellById.get(id)!.alignments, id).toBeUndefined();
  });
});

describe('on the sheet', () => {
  it('a good warpriest is told which spells they cannot cast', () => {
    const ids = opposed(hero('warpriest', 'NG', 'sarenrae'));
    expect(ids).toHaveLength(28); // every evil one, and nothing lawful or chaotic
    expect(ids).toEqual(expect.arrayContaining(['dread-bolt', 'unholy-ice', 'animate-dead', 'protection-from-good']));
    expect(ids).not.toContain('protection-from-evil');
    expect(ids).not.toContain('arrow-of-law');
  });

  it('a neutral follower of a neutral god, and an oracle, are told of none', () => {
    expect(resolve(hero('cleric', 'N', 'pharasma')).sheet.casting[0].opposedSpells).toBeUndefined();
    expect(resolve(hero('oracle', 'LG', 'iomedae')).sheet.casting[0].opposedSpells).toBeUndefined();
  });

  it('an inquisitor is offered an opposed spell as one they cannot take, with the reason', () => {
    const slot = resolve(hero('inquisitor', 'NG', 'sarenrae')).slots.find((s) => s.id === 'spell-picks-L1')!;
    const option = (id: string) => slot.options.find((o) => o.id === id)!;
    expect(option('protection-from-good')).toMatchObject({ legal: false, whyNot: 'evil spell, opposed to your alignment (NG)' });
    expect(option('protection-from-evil')).toMatchObject({ legal: true, whyNot: undefined });
  });

  it('one already known becomes an issue when the alignment changes', () => {
    const picks = { 'spell-picks': { 1: ['protection-from-good'] } };
    const messages = (al: Alignment, deity: string) => resolve(hero('inquisitor', al, deity, 9, picks)).issues.map((i) => i.message).filter((m) => /Protection from Good/.test(m));
    expect(messages('N', 'pharasma')).toEqual([]);
    const [m] = messages('NG', 'sarenrae');
    expect(m).toContain('Protection from Good is no longer allowed — evil spell, opposed to your alignment (NG)');
  });
});
