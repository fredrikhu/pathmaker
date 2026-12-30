import { describe, expect, it } from 'vitest';
import { newCharacter, withDecision } from './character';
import { resolve } from './resolve';
import { opposedSpell, alignmentAtCast } from './spell-alignment';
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

// "When you use a summoning spell to summon a creature with an alignment or elemental subtype, it is a
// spell of that type." So the spell can be cast, but not to bring a creature of an opposed alignment.
describe('summon spells', () => {
  const choices = (spell: string, d: CharacterDoc, inBonusSlot = false) =>
    alignmentAtCast(spellById.get(spell)!, resolve(d).sheet.casting[0], d.decisions['alignment'] as Alignment, inBonusSlot)!;
  const barred = (spell: string, d: CharacterDoc, inBonusSlot = false) =>
    choices(spell, d, inBonusSlot).lists.flatMap((l) => l.creatures.filter((c) => c.barred).map((c) => c.name));

  it('bar the creatures opposed to the caster, and say which and why', () => {
    const good = hero('warpriest', 'NG', 'sarenrae');
    expect(barred('summon-monster-iii', good)).toEqual(['Dretch (demon)', 'Lemure (devil)']);
    expect(choices('summon-monster-iii', good).limits).toEqual(['No evil creatures: opposed to your alignment (NG)']);
    // An evil one loses the archon instead, and a lawful neutral one the dretch, which is chaotic.
    expect(barred('summon-monster-iii', hero('cleric', 'NE', 'norgorber'))).toEqual(['Lantern archon']);
    expect(barred('summon-monster-iii', hero('cleric', 'LN', 'abadar'))).toEqual(['Dretch (demon)']);
  });

  it('count both halves of an alignment, and the deity', () => {
    expect(choices('summon-monster-v', hero('cleric', 'LG', 'iomedae')).limits).toEqual(['No evil or chaotic creatures: opposed to your alignment (LG)']);
    // Bralani azata: good, but chaotic.
    expect(barred('summon-monster-v', hero('cleric', 'LG', 'iomedae'))).toContain('Bralani azata');
    expect(barred('summon-monster-v', hero('cleric', 'NG', 'sarenrae'))).not.toContain('Bralani azata');
    const neutral = hero('cleric', 'N', 'sarenrae');
    expect(choices('summon-monster-iii', neutral).limits).toEqual(['No evil creatures: opposed to Sarenrae (NG)']);
    expect(barred('summon-monster-iii', neutral)).toEqual(['Dretch (demon)', 'Lemure (devil)']);
  });

  it('bar nothing for a neutral caster of a neutral god, or a class without the rule', () => {
    for (const d of [hero('cleric', 'N', 'pharasma'), hero('oracle', 'LG', 'iomedae'), hero('wizard', 'LG', 'iomedae')]) {
      expect(barred('summon-monster-ix', d)).toEqual([]);
      expect(choices('summon-monster-ix', d).limits).toEqual([]);
    }
  });

  it('never bar an animal: it takes the summoner’s alignment, and the template that goes with it', () => {
    for (const [al, deity, template] of [['NG', 'sarenrae', 'the celestial template'], ['NE', 'norgorber', 'the fiendish template'], ['N', 'pharasma', 'the celestial or the fiendish template']] as const) {
      const c = choices('summon-monster-i', hero('cleric', al, deity));
      expect(c.lists.flatMap((l) => l.creatures).every((x) => x.yours && !x.barred)).toBe(true);
      expect(c.limits).toEqual([]); // nothing on the list is affected, so there is nothing to warn of
      expect(c.yours).toContain(template);
    }
  });

  it('draw on the lower lists too, in greater numbers', () => {
    const of = (id: string) => spellById.get(id)!.summons!.map((l) => `${l.count}×${l.level}`);
    expect(of('summon-monster-i')).toEqual(['1×1']);
    expect(of('summon-monster-ii')).toEqual(['1×2', '1d3×1']);
    expect(of('summon-monster-v')).toEqual(['1×5', '1d3×4', '1d4+1×3', '1d4+1×2', '1d4+1×1']);
  });

  it('planar ally and gate can call anything, so the limit is stated without a list', () => {
    const d = hero('cleric', 'NG', 'sarenrae');
    for (const id of ['lesser-planar-ally', 'planar-ally', 'greater-planar-ally', 'gate'])
      expect(choices(id, d), id).toEqual({ limits: ['No evil creatures: opposed to your alignment (NG)'], lists: [] });
    expect(choices('planar-ally', hero('cleric', 'N', 'pharasma')).limits).toEqual([]);
    expect(alignmentAtCast(spellById.get('bless')!, resolve(d).sheet.casting[0], 'NG')).toBeNull();
  });

  it('an alignment domain grants summon monster IX only as a spell of its own alignment', () => {
    const d = hero('cleric', 'NG', 'sarenrae', 17, { 'class-choices': { domains: ['good', 'sun'] } });
    const slot = choices('summon-monster-ix', d, true);
    expect(slot.limits).toEqual(['No evil creatures: opposed to your alignment (NG)', 'Only good creatures: your domain grants it as a good spell']);
    const open = slot.lists[0].creatures.filter((c) => !c.barred).map((c) => c.name);
    expect(open).toEqual(['Astral deva (angel)', 'Ghaele azata', 'Trumpet archon']);
    // An elemental has no alignment, so the domain slot cannot bring one; an animal is good because its summoner is.
    expect(slot.lists[1].creatures.find((c) => c.name === 'Elemental (elder)')?.barred).toBe('not good');
    expect(slot.lists.flatMap((l) => l.creatures).filter((c) => c.yours && c.barred)).toEqual([]);
    // Prepared in an ordinary slot, the same spell has only the alignment rule.
    expect(barred('summon-monster-ix', d)).not.toContain('Elemental (elder)');
  });

  it('align weapon cannot give a weapon an opposed alignment', () => {
    expect(choices('align-weapon', hero('warpriest', 'NG', 'sarenrae'))).toEqual({ limits: ['Can’t make the weapon evil: opposed to your alignment (NG)'], lists: [] });
    expect(choices('align-weapon', hero('inquisitor', 'LG', 'iomedae')).limits).toEqual(['Can’t make the weapon evil or chaotic: opposed to your alignment (LG)']);
    expect(choices('align-weapon', hero('cleric', 'N', 'sarenrae')).limits).toEqual(['Can’t make the weapon evil: opposed to Sarenrae (NG)']);
    expect(choices('align-weapon', hero('cleric', 'N', 'pharasma')).limits).toEqual([]);
    expect(choices('align-weapon', hero('oracle', 'LG', 'iomedae')).limits).toEqual([]);
    // "2nd: align weapon (good only)" in the Good domain's list. An ordinary slot keeps the choice.
    const d = hero('cleric', 'NG', 'sarenrae', 5, { 'class-choices': { domains: ['good', 'sun'] } });
    expect(choices('align-weapon', d, true).limits).toEqual(['Can’t make the weapon evil: opposed to your alignment (NG)', 'Only to make the weapon good: your domain grants it as a good spell']);
    expect(choices('align-weapon', d).limits).toHaveLength(1);
    // The spell itself is never blocked: some alignment is always open.
    expect(opposed(d)).not.toContain('align-weapon');
  });

  it('nature’s ally has its caster’s alignment, so only a deity can be opposed to it', () => {
    expect(why('summon-natures-ally-iii', 'druid', 'NE')).toBeNull();
    expect(why('summon-natures-ally-iii', 'druid', 'NE', 'sarenrae')).toBe('evil spell, opposed to Sarenrae (NG)');
    expect(why('summon-natures-ally-iii', 'druid', 'N', 'sarenrae')).toBeNull();
  });

  it('the lists are the ones printed: 95 creatures, 26 of them with an alignment', () => {
    const lists = spellById.get('summon-monster-ix')!.summons!.map((l) => l.creatures).reverse();
    expect(lists.map((l) => l.length)).toEqual([8, 12, 15, 16, 12, 12, 11, 3, 6]);
    const aligned = lists.flat().filter((c) => c.alignments);
    expect(aligned.length).toBe(26);
    for (const [name, al] of [['Lemure (devil)', ['evil', 'lawful']], ['Lantern archon', ['good', 'lawful']], ['Bralani azata', ['chaotic', 'good']], ['Vrock (demon)', ['chaotic', 'evil']], ['Astral deva (angel)', ['good']], ['Xill', ['evil']]] as const)
      expect(aligned.find((c) => c.name === name)?.alignments, name).toEqual(al);
    // Marked as taking the summoner's alignment, or having one of its own, but never both.
    expect(lists.flat().filter((c) => c.yours && c.alignments)).toEqual([]);
    expect(lists.flat().filter((c) => !c.yours && !c.alignments).map((c) => c.name.replace(/ \(.*/, ''))).toEqual(['Elemental', 'Elemental', 'Mephit', 'Elemental', 'Elemental', 'Invisible stalker', 'Elemental', 'Elemental']);
  });
});
