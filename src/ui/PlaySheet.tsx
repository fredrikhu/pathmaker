import { useState } from 'react';
import { loadCharacter } from '../storage/store';
import { newCharacter } from '../engine/character';
import { ABILITIES, abilityMod, emptyPlayState, normalizePlayState, fmtMod, type Ability, type ActionType, type Alignment, type CastingBlock, type CompanionPlayState, type DamageKind, type OpposedSpell, type PlayState, type Timer, type WornRecallPower, type WornSpellPower, type WornWeaponPower } from '../engine/types';
import {
  advanceTime, nextRound, startEncounter, endEncounter, addTimer, removeTimer, rest as restPlay,
  durationLabel, ROUNDS_PER_MINUTE, ROUNDS_PER_HOUR,
} from '../engine/clock';
import { consume, unconsume, spendCharges, restoreCharges, restock } from '../engine/inventory';
import { rollAttack, rollCheck, rollDamage, rollSave, rollMissChance, threatRange, CONCEALMENT, type Concealment, type MetamagicDamageMods } from '../engine/dice';
import { applyDamage, bypassOptions, ENERGY_TYPES } from '../engine/damage';
import { vitals, takeLethal, takeNonlethal, heal as healHp } from '../engine/vitals';
import { allyCastableBuffs, castChoice, defaultCastChoice, moveWeaponBuff, spellBuffTimer, spellDamageAt, spellAttackerTimer, weaponOfTimer, type CastChoice } from '../engine/buffs';
import { activateWornItem, recallSpell, setWornUses, startWornSpell } from '../engine/worn-items';
import { spendAction, resetActions, COMMON_ACTIONS, type ActionCost } from '../engine/actions';
import { CONDITIONS, conditionById, SPELLS, spellById, spellLevelOn, castableBy, classById, skillById, METAMAGIC, effectiveSpellLevel, dcSpellLevel, type MetamagicDef } from '../content/index';
import { useCharacter } from './useCharacter';
import { useTip } from './Tooltip';
import { spellCard, spellLevelLabel, spellStatLine } from './spellInfo';
import { AlignmentAtCast } from './AlignmentAtCast';
import type { SpellDef } from '../content/model';
import { navigate } from './App';
import { ThemeToggle } from './ThemeToggle';
import { CompanionCard } from './CompanionCard';

const SPELL_LEVEL = (l: number) => (l === 0 ? '0' : String(l));
const attackLabel = (bonuses: number[]) => bonuses.map(fmtMod).join('/');

/** One entry in the roll log. Deliberately session-only React state, never persisted: a roll is a
 *  moment, and a log restored from last week's session would be noise on the sheet. */
interface LoggedRoll {
  key: number;
  /** "Longsword attack", "Fireball damage". */
  source: string;
  /** "d20 14 +7", "1d8+4" — the arithmetic, so the reader can check it. */
  detail: string;
  total: number;
  /** How the roll landed, for the badge and its colour. */
  outcome?: 'threat' | 'fumble' | 'success' | 'failure' | 'miss';
}
const ROLL_LOG_LIMIT = 12;

export function PlaySheet({ id }: { id: string }) {
  const initial = loadCharacter(id) ?? newCharacter(id);
  const ch = useCharacter(initial);
  const tip = useTip();
  const { doc, resolution } = ch;
  const sheet = resolution.sheet;
  // Older saved docs predate the phase-4 clock fields, so fill defaults in on read.
  const play: PlayState = normalizePlayState(doc.play);

  // Open a stat's breakdown card (reuses the builder StatStrip tooltip infra).
  const statTip = (key: string, shown: string) => {
    const st = sheet.stats[key];
    return st ? tip.card({ kicker: 'Breakdown', title: `${st.label} ${shown}`, lines: st.lines, annotations: st.annotations }) : undefined;
  };

  // Functional update — reads the freshest play state so rapid clicks don't clobber each other.
  const updatePlay = (fn: (p: PlayState) => Partial<PlayState>) =>
    ch.patch((d) => { const p = { ...emptyPlayState(), ...d.play }; return { ...d, play: { ...p, ...fn(p) } }; });
  const setPlay = (patch: Partial<PlayState>) => updatePlay(() => patch);
  /** Apply a pure clock action (engine does the arithmetic; this just stores the result). */
  const applyClock = (fn: (p: PlayState) => PlayState) =>
    ch.patch((d) => ({ ...d, play: fn(normalizePlayState(d.play)) }));

  // ---- Dice ----
  // The engine rolls (pure functions over an injected rng); this only records what came back.
  const [rolls, setRolls] = useState<LoggedRoll[]>([]);
  // The target's concealment, applied to every attack roll while set — the player declares it when
  // facing a concealed foe, since only they (and the GM) know what they are swinging at.
  const [targetConcealment, setTargetConcealment] = useState<Concealment>('none');
  const targetMissChance = CONCEALMENT[targetConcealment];
  const log = (entry: Omit<LoggedRoll, 'key'>) =>
    setRolls((prev) => [{ ...entry, key: Date.now() + Math.random() }, ...prev].slice(0, ROLL_LOG_LIMIT));

  const rollAttackLine = (name: string, bonus: number, crit: string) => {
    const r = rollAttack(bonus, threatRange(crit));
    let detail = `d20 ${r.natural} ${fmtMod(r.bonus)}`;
    let outcome: LoggedRoll['outcome'] = r.threat ? 'threat' : r.fumble ? 'fumble' : undefined;
    // Concealment is a post-attack step: the attack resolves normally, then — only if it lands —
    // the target's concealment gets a chance to spoil it. A natural 1 has already missed, so skip.
    if (targetMissChance > 0 && !r.fumble) {
      const m = rollMissChance(targetMissChance);
      detail += ` · concealment ${m.chance}%: rolled ${m.roll}${m.missed ? ' — missed through concealment' : ' — got through'}`;
      // A concealment miss overrides a hit, so it wins the badge.
      if (m.missed) outcome = 'miss';
    }
    log({ source: `${name} attack`, detail, total: r.total, ...(outcome ? { outcome } : {}) });
  };
  /** Roll a damage formula; falls back to showing the text when it is not a plain formula. Metamagic
   *  that changes the numbers (Empower, Maximize) is applied to the dice and noted in the readout. */
  const rollDamageFor = (source: string, formula: string, meta: MetamagicDamageMods = {}) => {
    const r = rollDamage(formula, undefined, meta);
    if (!r) { log({ source, detail: `${formula} — not a rollable formula`, total: 0 }); return; }
    const dice = r.dice.join(' + ');
    const tags = [
      ...(r.maximized ? ['maximized'] : []),
      ...(r.empowerBonus ? [`empowered +${r.empowerBonus}`] : []),
    ];
    const detail = `${r.formula} → ${dice}${r.modifier ? ` ${fmtMod(r.modifier)}` : ''}${tags.length ? ` · ${tags.join(', ')}` : ''}`;
    log({ source, detail, total: r.total });
  };
  /** Turn a set of applied metamagic ids into the damage mods the dice roller understands. */
  const dmgModsFrom = (metaIds: readonly string[]): MetamagicDamageMods => ({
    empower: metaIds.includes('empower-spell'),
    maximize: metaIds.includes('maximize-spell'),
  });

  // ---- Saving throws ----
  // A save is where conditional bonuses finally become usable: "+2 against fear" is prose on the
  // sheet, but at the moment you roll a save against fear you know whether it applies. The chips
  // below are those bonuses, and the engine adds the ones you switch on.
  const [saveExtras, setSaveExtras] = useState<Record<string, boolean>>({});
  const extraKey = (sv: string, i: number) => `${sv}:${i}`;
  const rollSavingThrow = (sv: 'fort' | 'ref' | 'will') => {
    const st = sheet.stats[`save:${sv}`];
    if (!st) return;
    const chosen = st.conditional.filter((_, i) => saveExtras[extraKey(sv, i)]);
    const extra = chosen.reduce((n, c) => n + c.value, 0);
    const r = rollSave(st.total + extra, null);
    const why = chosen.length ? ` (incl. ${chosen.map((c) => c.note).join(', ')})` : '';
    log({
      source: `${st.label} save${r.dc !== undefined ? ` vs DC ${r.dc}` : ''}`,
      detail: `d20 ${r.natural} ${fmtMod(r.bonus)}${why}`
        + (r.success === undefined ? '' : r.automatic ? (r.success ? ' — natural 20, automatic success' : ' — natural 1, automatic failure') : r.success ? ' — made it' : ' — failed'),
      total: r.total,
      ...(r.success === true ? { outcome: 'success' as const } : r.success === false ? { outcome: 'failure' as const } : {}),
    });
  };

  // ---- Typed damage ----
  // The engine decides what a hit is reduced to; this only says what arrived and records the result.
  const [incomingAmount, setIncomingAmount] = useState('');
  const [incomingKind, setIncomingKind] = useState<DamageKind>('physical');
  const [bypassed, setBypassed] = useState<Record<string, boolean>>({});
  // Damage reduction applies to nonlethal damage too, so the entry that knows what hit you has to
  // be able to say it was nonlethal — otherwise the only nonlethal path skips DR entirely.
  const [incomingNonlethal, setIncomingNonlethal] = useState(false);
  const bypassChoices = bypassOptions(sheet.defenses);
  const takeTypedDamage = () => {
    const n = Number(incomingAmount);
    if (!Number.isFinite(n) || n <= 0) return;
    const r = applyDamage(n, incomingKind, sheet.defenses, {
      bypassed: bypassChoices.filter((b) => bypassed[b]),
    });
    if (incomingNonlethal) damageNonlethal(r.applied); else damage(r.applied);
    // Protection from energy is stateful: subtract what it absorbed, and end the spell if spent.
    if (r.deplete) {
      const dep = r.deplete;
      applyClock((p) => ({
        ...p,
        timers: p.timers
          .map((t) => (t.id === dep.timerId && t.absorb ? { ...t, absorb: { ...t.absorb, remaining: t.absorb.remaining - dep.amount } } : t))
          .filter((t) => !t.absorb || t.absorb.remaining > 0),
      }));
    }
    log({ source: incomingNonlethal ? 'Nonlethal damage taken' : 'Damage taken', detail: r.explain, total: r.applied });
    setIncomingAmount('');
  };

  // ---- Action economy ----
  // A turn's budget lives in play state and resets each round (the clock does that). Quick buttons
  // spend through the engine so the standard-as-move downgrade and the full-round rule apply; the
  // pips are manual toggles for corrections.
  const doAction = (cost: ActionCost) =>
    updatePlay((p) => { const r = spendAction(p.actionsUsed, cost); return r.ok ? { actionsUsed: r.used } : {}; });
  const toggleAction = (a: ActionType) =>
    updatePlay((p) => { const next = { ...p.actionsUsed }; if (next[a]) delete next[a]; else next[a] = true; return { actionsUsed: next }; });
  const newTurn = () => setPlay({ actionsUsed: resetActions() });
  const canSpend = (cost: ActionCost) => spendAction(play.actionsUsed, cost).ok;

  const maxHp = sheet.stats['hp:max']?.total ?? 0;
  // What the numbers mean — disabled, dying, dead, staggered or out cold — is a rule, so the engine
  // reads it. The death threshold is the Constitution *score*, which is why it is passed in.
  const conScore = sheet.stats['ability:con']?.total ?? 10;
  const vit = vitals({ maxHp, hpDamage: play.hpDamage, tempHp: play.tempHp, nonlethal: play.nonlethal, conScore });
  const currentHp = vit.current;
  /** Take lethal damage (positive) or heal it (negative). Both go through the engine: temporary hit
   *  points absorb first, and healing also clears an equal amount of nonlethal damage. */
  const damage = (n: number) => updatePlay((p) => (n >= 0 ? takeLethal(p, n) : healHp(p, -n)));
  const damageNonlethal = (n: number) => updatePlay((p) => takeNonlethal(p, n, maxHp));

  // Every tracker below is keyed by casting class: a multiclass caster spends, prepares and
  // recovers each class's slots independently, so nothing here is shared between classes.
  const usedAt = (cls: string, l: number) => play.usedSlots[cls]?.[l] ?? 0;
  const setUsed = (cls: string, l: number, v: number) => updatePlay((p) => ({
    usedSlots: { ...p.usedSlots, [cls]: { ...p.usedSlots[cls], [l]: Math.max(0, v) } },
  }));

  const alignment = (doc.decisions['alignment'] as Alignment | null) ?? null;
  const rawBook = doc.decisions['spell-picks'];
  const spellbook: Record<number, string[]> = Array.isArray(rawBook) ? { 1: rawBook as string[] } : ((rawBook as Record<number, string[]>) ?? {});

  /** The pool preparable at a spell level: the class's whole list, or its spellbook. */
  const preparablePool = (cls: string, level: number) => {
    const csc = classById.get(cls)?.spellcasting;
    if (!csc) return [];
    const pool = csc.kind === 'prepared-book'
      ? (spellbook[level] ?? []).map((id) => spellById.get(id)!).filter(Boolean)
      : SPELLS.filter((s) => castableBy(s, csc.list, cls) && spellLevelOn(s, csc.list) === level);
    return pool.slice().sort((a, b) => a.name.localeCompare(b.name));
  };

  const preparedAt = (cls: string, l: number) => play.prepared?.[cls]?.[l] ?? [];
  const castAt = (cls: string, l: number) => play.castPrepared?.[cls]?.[l] ?? [];
  const setPreparedAt = (cls: string, l: number, i: number, spell: string) =>
    updatePlay((p) => {
      const arr = [...(p.prepared?.[cls]?.[l] ?? [])];
      arr[i] = spell;
      // Changing the spell in a slot drops any metamagic that was applied to it.
      const metaLvl = { ...(p.preparedMeta?.[cls]?.[l] ?? {}) };
      delete metaLvl[i];
      return {
        prepared: { ...p.prepared, [cls]: { ...p.prepared?.[cls], [l]: arr } },
        preparedMeta: { ...p.preparedMeta, [cls]: { ...p.preparedMeta?.[cls], [l]: metaLvl } },
      };
    });

  // Metamagic owned by the character (feat ids on the sheet), and per-prepared-slot application.
  const ownedMeta = METAMAGIC.filter((m) => sheet.feats.includes(m.id));
  const preparedMetaAt = (cls: string, l: number, i: number) => play.preparedMeta?.[cls]?.[l]?.[i] ?? [];
  const togglePreparedMeta = (cls: string, l: number, i: number, mid: string) =>
    updatePlay((p) => {
      const cur = new Set(p.preparedMeta?.[cls]?.[l]?.[i] ?? []);
      cur.has(mid) ? cur.delete(mid) : cur.add(mid);
      const lvlMap = { ...(p.preparedMeta?.[cls]?.[l] ?? {}), [i]: [...cur] };
      return { preparedMeta: { ...p.preparedMeta, [cls]: { ...p.preparedMeta?.[cls], [l]: lvlMap } } };
    });
  /** The pool preparable in a slot of `maxLevel` when metamagic is in play: every spell of base
   *  level 1..maxLevel, so a lower spell can be metamagically raised to fill the slot. */
  const preparablePoolUpTo = (cls: string, maxLevel: number) => {
    const out: ReturnType<typeof preparablePool> = [];
    for (let l = 1; l <= maxLevel; l++) out.push(...preparablePool(cls, l));
    return out;
  };
  const toggleCast = (cls: string, l: number, i: number) =>
    updatePlay((p) => {
      const set = new Set(p.castPrepared?.[cls]?.[l] ?? []);
      set.has(i) ? set.delete(i) : set.add(i);
      return { castPrepared: { ...p.castPrepared, [cls]: { ...p.castPrepared?.[cls], [l]: [...set] } } };
    });

  // The one restricted bonus slot (cleric domain / specialist school) per level, tracked apart from
  // the regular prepared slots because it obeys a different restriction.
  const preparedBonusAt = (cls: string, l: number) => play.preparedBonus?.[cls]?.[l] ?? '';
  const castBonusAt = (cls: string, l: number) => play.castBonus?.[cls]?.[l] ?? false;
  const setPreparedBonus = (cls: string, l: number, spell: string) =>
    updatePlay((p) => ({ preparedBonus: { ...p.preparedBonus, [cls]: { ...p.preparedBonus?.[cls], [l]: spell } } }));
  const toggleCastBonus = (cls: string, l: number) =>
    updatePlay((p) => ({ castBonus: { ...p.castBonus, [cls]: { ...p.castBonus?.[cls], [l]: !(p.castBonus?.[cls]?.[l]) } } }));
  /** The spells the bonus slot may hold at a level: the domain spell(s), or spellbook spells of the
   *  specialty school. */
  const bonusPool = (block: typeof sheet.casting[number], level: number) => {
    const bs = block.bonusSlot;
    if (!bs) return [];
    const pool = bs.kind === 'domain'
      ? (bs.allowedByLevel?.[level] ?? []).map((id) => spellById.get(id)).filter(Boolean) as typeof SPELLS
      : preparablePool(block.classId, level).filter((sp) => sp.school === bs.school);
    return pool.slice().sort((a, b) => a.name.localeCompare(b.name));
  };

  // Each class casts off its own ability, so the DC base comes from that class's block. Spell
  // Focus is school-specific, so it's listed alongside rather than folded into the number.
  const focusNote = sheet.spellFocus.map((f) => `${fmtMod(f.bonus)} ${f.school}`).join(', ');
  const dcNoteFor = (dcBase: number) => `save DC ${dcBase} + spell level${focusNote ? ` (${focusNote})` : ''}`;
  // The concrete save DC for a spell: the class's DC base (10 + casting ability) plus the spell's
  // effective level for DCs — which only Heighten raises — plus any Spell Focus for its school.
  // Null for spells that force no save, so the caller shows nothing rather than a misleading number.
  const spellSaveDcFor = (sp: (typeof SPELLS)[number], dcBase: number, dcLevel: number): number | null => {
    if (!sp.save || /^\s*none\b/i.test(sp.save)) return null;
    const focus = sheet.spellFocus.filter((f) => f.school === sp.school).reduce((n, f) => n + f.bonus, 0);
    return dcBase + dcLevel + focus;
  };

  // Rest restores the daily resources, heals at the natural healing rates (1 hp per level a night,
  // nonlethal 1 per hour per level) and lets the time pass so running effects expire on their own.
  // A companion heals alongside its master, on its own hit dice rather than the master's level.
  const companionHd = Object.fromEntries(sheet.companions.map((c) => [c.slotId, c.hd]));
  const rest = (bedRest = false) => applyClock((p) => restPlay(p, doc.level, { bedRest, companionHd }).play);

  // ---- A companion's own play state ----
  // Its damage and its conditions belong to the creature, not to a share of the master's, so they
  // are keyed by the companion's slot id. An untouched companion has no entry at all.
  const UNTOUCHED: CompanionPlayState = { hpDamage: 0, tempHp: 0, nonlethal: 0, conditions: [] };
  const companionPlay = (slotId: string): CompanionPlayState => play.companions[slotId] ?? UNTOUCHED;
  const setCompanionPlay = (slotId: string, next: CompanionPlayState) =>
    updatePlay((p) => ({ companions: { ...p.companions, [slotId]: next } }));
  /** The rolls a companion's card asks for. The dice and the log live here — one log for the table,
   *  so a wolf's bite lands in it beside its druid's scimitar — and rolling initiative for a creature
   *  also records the count it is acting on, which is play state only this component can write. */
  const companionDice = (c: { slotId: string; name: string }) => ({
    // A natural attack threatens on a 20 for ×2; the catalogue carries no crit range for one, so
    // nothing here invents a wider threat than the creature has.
    attack: (name: string, bonus: number) => rollAttackLine(name, bonus, '×2'),
    damage: (source: string, formula: string) => rollDamageFor(source, formula),
    save: (source: string, bonus: number) => {
      const r = rollSave(bonus);
      log({ source, detail: `d20 ${r.natural} ${fmtMod(r.bonus)}`
        + (r.automatic ? ` — natural ${r.natural}, ${r.natural === 20 ? 'automatic success' : 'automatic failure'}` : ''),
        total: r.total });
    },
    initiative: (bonus: number) => {
      const r = rollCheck(bonus);
      log({ source: `${c.name} initiative`, detail: `d20 ${r.natural} ${fmtMod(r.bonus)}`, total: r.total });
      updatePlay((p) => ({
        companions: {
          ...p.companions,
          [c.slotId]: { ...(p.companions[c.slotId] ?? UNTOUCHED), initiative: r.total, initiativeRoll: r.natural },
        },
      }));
    },
  });

  /** Put one of a companion's conditions on the clock. The timer joins the character's own running
   *  effects — one clock for the table — but it is scoped to the creature, so when it runs out it
   *  clears the condition on the companion and not on anyone else. */
  const startCompanionTimer = (c: { slotId: string; name: string }, conditionId: string, rounds: number) =>
    applyClock((p) => addTimer(p, {
      id: `t${Date.now()}${Math.random().toString(36).slice(2, 6)}`,
      label: `${conditionById.get(conditionId)?.name ?? conditionId} (${c.name})`,
      remaining: rounds,
      conditionId,
      companionSlot: c.slotId,
    }));

  // ---- Encounter & time (phase 4) ----
  const initMod = sheet.stats['init']?.total ?? 0;
  /** Where an initiative number came from — the die (when there was one) above the engine's own
   *  breakdown of the modifier. A stored total minus its die is the modifier that was actually
   *  used, which can differ from the current one if a buff started mid-fight; say so rather than
   *  showing lines that do not add up to the number beside them. */
  const initTip = (roll: number | null, shown: string) => {
    const st = sheet.stats['init'];
    const usedMod = roll !== null && play.initiative !== null ? play.initiative - roll : null;
    const drift = usedMod !== null && usedMod !== initMod
      ? [`Rolled with ${fmtMod(usedMod)}; your modifier is now ${fmtMod(initMod)}.`] : [];
    const annotations = [...(st?.annotations ?? []), ...drift];
    return tip.card({
      kicker: 'Breakdown',
      title: `Initiative ${shown}`,
      lines: [...(roll !== null ? [{ label: 'd20 roll', value: roll }] : []), ...(st?.lines ?? [])],
      ...(annotations.length ? { annotations } : {}),
    });
  };
  /** Roll initiative and open the encounter. The die is stored alongside the total — a bare "17"
   *  cannot say whether it was a 12 and a good character or a 2 and a great one — and logged like
   *  every other roll. */
  const rollInitiative = () => {
    const r = rollCheck(initMod);
    log({ source: 'Initiative', detail: `d20 ${r.natural} ${fmtMod(r.bonus)}`, total: r.total });
    applyClock((p) => startEncounter(p, r.total, r.natural));
  };
  const inEncounter = play.round > 0;
  const [timerLabel, setTimerLabel] = useState('');
  const [timerAmount, setTimerAmount] = useState(1);
  const [timerUnit, setTimerUnit] = useState<'rounds' | 'minutes' | 'hours'>('minutes');
  const [timerCondition, setTimerCondition] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const unitRounds = { rounds: 1, minutes: ROUNDS_PER_MINUTE, hours: ROUNDS_PER_HOUR };

  const submitTimer = () => {
    const rounds = Math.max(1, Math.round(timerAmount)) * unitRounds[timerUnit];
    const label = timerLabel.trim() || (timerCondition ? conditionById.get(timerCondition)?.name ?? 'Effect' : 'Effect');
    const t: Timer = {
      id: `t${Date.now()}${Math.random().toString(36).slice(2, 6)}`,
      label, remaining: rounds,
      ...(timerCondition ? { conditionId: timerCondition } : {}),
    };
    applyClock((p) => {
      const withTimer = addTimer(p, t);
      // Timing a condition implies it is active now.
      return timerCondition && !withTimer.conditions.includes(timerCondition)
        ? { ...withTimer, conditions: [...withTimer.conditions, timerCondition] }
        : withTimer;
    });
    setTimerLabel(''); setTimerAmount(1); setTimerCondition('');
  };

  // ---- Casting a buff ----
  // A spell's list decides which of a multiclass caster's caster levels applies, so the picker
  // offers only spells this character can actually cast, at the caster level that casts them.
  // The casting block whose caster level actually casts this spell — the highest among the classes
  // whose list contains it and whose alignment allows it. Carries the caster level and the DC base a self-directed attacker needs.
  const castingBlockFor = (spellId: string) => {
    const sp = spellById.get(spellId);
    if (!sp) return null;
    const matching = sheet.casting.filter((b) => castableBy(sp, b.list, b.classId) && !b.opposedSpells?.[sp.id]);
    return matching.length ? matching.reduce((best, b) => (b.casterLevel > best.casterLevel ? b : best)) : null;
  };
  const casterLevelFor = (spellId: string): number | null => castingBlockFor(spellId)?.casterLevel ?? null;
  // Both buffs and self-directed attackers become running timers, so they share one picker.
  const runningSpells = SPELLS.filter((s) => (s.buff || s.attacker) && casterLevelFor(s.id) !== null);
  const [buffPick, setBuffPick] = useState('');
  const [buffParam, setBuffParam] = useState('');
  // The cast-time choice the picked spell requires (resist energy's energy type, magic weapon's
  // weapon), if any.
  const choiceFor = (spellId: string, casterLevel: number): CastChoice | null => {
    const sp = spellById.get(spellId);
    return sp ? castChoice(sp, casterLevel, sheet.attacks) : null;
  };
  /** Whether the picked option is one that can be cast. A weapon can stop gaining after it was
   *  picked, when the ally's caster level is lowered. */
  const choiceMade = (choice: CastChoice | null, picked: string) =>
    !choice || choice.options.some((o) => o.id === picked && !o.noGain);
  const buffPickChoice = choiceFor(buffPick, casterLevelFor(buffPick) ?? 1);

  // ---- A buff someone else cast on you ----
  // The party cleric's Bless lands on your sheet, not theirs, and it resolves at *their* caster
  // level — so this picker is the whole buff catalogue plus a caster level, not your spell list.
  // Personal-range spells are excluded: Shield and Longstrider only ever affect their own caster,
  // whoever that is. Self-directed attackers are excluded too — an ally's spiritual weapon is
  // theirs to roll, not a running effect on you.
  const allyBuffs = allyCastableBuffs(SPELLS).sort((a, b) => a.name.localeCompare(b.name));
  const [allyPick, setAllyPick] = useState('');
  const [allyParam, setAllyParam] = useState('');
  // Defaulted to your own level: a party member is usually near it, and it beats an empty box.
  const [allyCasterLevel, setAllyCasterLevel] = useState(doc.level);
  const allyPickChoice = choiceFor(allyPick, allyCasterLevel);

  const casterAbilityMods = ABILITIES.reduce((m, ab) => {
    m[ab] = abilityMod(sheet.stats[`ability:${ab}`]?.total ?? 10);
    return m;
  }, {} as Record<Ability, number>);

  /** Start a spell's running effect — a buff, or a self-directed attacker. The engine resolves the
   *  scaling and (for an attacker) the attack bonus from the caster; this only stores the timer. */
  const castRunning = (spellId: string, param?: string, metaIds: readonly string[] = []) => {
    const sp = spellById.get(spellId);
    const block = castingBlockFor(spellId);
    if (!sp || !block) return;
    const id = `t${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
    const timer = sp.buff
      ? spellBuffTimer(sp, block.casterLevel, id, param ?? defaultCastChoice(choiceFor(spellId, block.casterLevel)), undefined, metaIds)
      : spellAttackerTimer(sp, {
          casterLevel: block.casterLevel,
          bab: sheet.stats['bab']?.total ?? 0,
          abilityMods: casterAbilityMods,
          dcBase: block.dcBase,
        }, id);
    if (timer) applyClock((p) => addTimer(p, timer));
  };

  /** Take a buff an ally cast on you. Exactly the path casting it yourself takes — the engine does
   *  not care whose caster level it resolves against — so the bonuses stack by type on your sheet
   *  and expire on the clock like any other running effect. */
  const receiveBuff = (spellId: string, casterLevel: number, param?: string) => {
    const sp = spellById.get(spellId);
    if (!sp) return;
    const id = `t${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
    const timer = spellBuffTimer(sp, casterLevel, id, param, 'from an ally');
    if (timer) applyClock((p) => addTimer(p, timer));
  };

  /** Shortest remaining timer driving a condition, for the badge on its chip. */
  const timerFor = (conditionId: string): Timer | undefined =>
    play.timers.filter((t) => t.conditionId === conditionId).sort((a, b) => a.remaining - b.remaining)[0];

  // The blessing pool is drawn in the Blessings panel, beside the powers that spend it, so the
  // Resources panel leaves it out rather than showing the same uses twice.
  const blessings = sheet.blessings;
  const pools = sheet.pools.filter((p) => p.id !== blessings?.poolId);
  const usedPoolAt = (id: string) => play.usedPools[id] ?? 0;
  const setUsedPool = (id: string, v: number, max: number) =>
    updatePlay((p) => ({ usedPools: { ...p.usedPools, [id]: Math.max(0, Math.min(max, v)) } }));
  // Delta-based (reads fresh state) so rapid spend/restore clicks accumulate correctly.
  const adjustPool = (id: string, delta: number, max: number) =>
    updatePlay((p) => ({ usedPools: { ...p.usedPools, [id]: Math.max(0, Math.min(max, (p.usedPools[id] ?? 0) + delta)) } }));

  const ranks = (doc.decisions['skill-ranks'] as Record<string, number>) ?? {};
  const trainedSkills = sheet.skillIds.filter((sid) => (ranks[sid] ?? 0) > 0);

  const conditions = play.conditions;
  const toggleCondition = (id: string) =>
    updatePlay((p) => ({ conditions: p.conditions.includes(id) ? p.conditions.filter((x) => x !== id) : [...p.conditions, id] }));

  const hpColor = currentHp <= 0 ? 'var(--err)' : currentHp <= maxHp / 4 ? 'var(--warn-fg)' : 'var(--color-accent-300)';

  return (
    <div className="play-root" style={{ minHeight: '100vh', maxWidth: 920, margin: '0 auto', padding: '16px 24px 60px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginBottom: 18 }}>
        <button className="btn btn-ghost" style={{ fontSize: 12 }} onClick={() => navigate({ name: 'roster' })}>← Roster</button>
        <div>
          <div style={{ fontSize: 22, fontWeight: 600 }}>{doc.name}</div>
          <div className="text-muted" style={{ fontSize: 13 }}>{sheet.summaryLine}</div>
        </div>
        <span style={{ flex: 1 }} />
        <ThemeToggle />
        <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={() => navigate({ name: 'builder', id })}>Edit build</button>
        <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={() => navigate({ name: 'sheet', id })}>Sheet</button>
        <button className="btn btn-primary" style={{ fontSize: 12 }} onClick={() => rest()}
          title={`A night's rest: restore daily resources, heal ${doc.level} hp (1 per level) and ${doc.level * 8} nonlethal, and let 8 hours pass`}>🌙 Rest</button>
        <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={() => rest(true)}
          title={`Complete bed rest for a day and night: heal ${doc.level * 2} hp (2 per level) and all but the worst nonlethal, and let 24 hours pass`}>🛌 Bed rest</button>
      </div>

      {/* Encounter & time */}
      <div className="mat-panel" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div className="micro">Encounter</div>
          {inEncounter ? (
            <>
              <span style={{ fontSize: 13 }}>Round <span className="num" style={{ fontSize: 19, fontWeight: 700, color: 'var(--color-accent-300)' }}>{play.round}</span></span>
              {play.initiative !== null && <InitReadout open={initTip(play.initiativeRoll ?? null, String(play.initiative))}
                text={`initiative ${play.initiative}`}
                aside={play.initiativeRoll != null ? `d20 ${play.initiativeRoll} ${fmtMod(play.initiative - play.initiativeRoll)}` : null} />}
              <button className="btn btn-primary" style={{ fontSize: 12 }} onClick={() => applyClock((p) => nextRound(p).play)}>Next round ▶</button>
              <button className="btn btn-ghost" style={{ fontSize: 11.5 }} onClick={() => applyClock(endEncounter)}>End encounter</button>
            </>
          ) : (
            <>
              <span className="text-muted" style={{ fontSize: 12 }}>not in combat</span>
              <InitReadout open={initTip(null, fmtMod(initMod))} text={`initiative ${fmtMod(initMod)}`} aside={null} />
              <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={rollInitiative}>🎲 Roll initiative &amp; start</button>
            </>
          )}
          <span style={{ flex: 1 }} />
          <span className="text-muted" style={{ fontSize: 11.5 }}>Advance time</span>
          {([['1 min', ROUNDS_PER_MINUTE], ['10 min', 10 * ROUNDS_PER_MINUTE], ['1 hr', ROUNDS_PER_HOUR]] as const).map(([label, rounds]) => (
            <button key={label} className="btn btn-ghost" style={{ fontSize: 11.5 }} onClick={() => applyClock((p) => advanceTime(p, rounds).play)}>+{label}</button>
          ))}
        </div>

        {/* This turn's action economy — only meaningful in combat. Resets each round. */}
        {inEncounter && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--color-divider)' }}>
            <span className="text-muted" style={{ fontSize: 11.5 }}>This turn</span>
            {(['standard', 'move', 'swift'] as const).map((a) => {
              const used = play.actionsUsed[a] === true;
              return (
                <button key={a} onClick={() => toggleAction(a)}
                  title={used ? `${a} action spent — click to give it back` : `${a} action available — click to mark spent`}
                  style={{
                    fontSize: 11, padding: '3px 10px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
                    textTransform: 'capitalize',
                    border: `1px solid ${used ? 'var(--color-divider)' : 'var(--color-accent-300)'}`,
                    background: used ? 'transparent' : 'color-mix(in srgb, var(--color-accent) 14%, transparent)',
                    color: used ? 'var(--color-neutral-500)' : 'var(--color-text)',
                    textDecoration: used ? 'line-through' : 'none',
                  }}>
                  {a}
                </button>
              );
            })}
            <span style={{ width: 1, height: 18, background: 'var(--color-divider)', margin: '0 2px' }} />
            {COMMON_ACTIONS.map((act) => (
              <button key={act.id} className="btn btn-ghost" style={{ fontSize: 11 }} disabled={!canSpend(act.cost)}
                title={`${act.name} — ${act.cost === 'full-round' ? 'full-round action' : `${act.cost} action`}${act.note ? ` (${act.note})` : ''}`}
                onClick={() => doAction(act.cost)}>{act.name}</button>
            ))}
            <span style={{ flex: 1 }} />
            <button className="btn btn-ghost" style={{ fontSize: 11 }} title="Start a fresh turn without advancing the round" onClick={newTurn}>↺ New turn</button>
          </div>
        )}

        {/* Running durations */}
        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <div className="micro">Running effects</div>
            <span style={{ flex: 1 }} />
            <button className="btn btn-ghost" style={{ fontSize: 11 }}
              title={addOpen ? 'Hide the add-effect form' : 'Add a buff or timed condition'}
              onClick={() => setAddOpen((o) => !o)}>{addOpen ? 'Close' : 'Add'}</button>
          </div>
          {play.timers.length === 0 ? (
            <p className="text-muted" style={{ fontSize: 11.5, margin: '0 0 10px' }}>Nothing running. Use <strong>Add</strong> to start a buff — yours or one an ally cast on you — or a timed condition. It counts down as rounds and time pass.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
              {play.timers.map((t) => {
                // A running spell carries either its resolved effects (a buff) or a self-directed
                // attacker, so the chip can say what it is doing rather than just counting down.
                const spell = t.spellId ? spellById.get(t.spellId) : undefined;
                const caveat = spell?.buff?.caveat ?? spell?.attacker?.caveat;
                const atk = t.attacker;
                const atkLabel = atk?.attackBonuses ? atk.attackBonuses.map(fmtMod).join('/') : null;
                return (
                  <div key={t.id} style={{ display: 'flex', alignItems: 'baseline', gap: 10, fontSize: 12.5, flexWrap: 'wrap' }}>
                    <span style={{ minWidth: 170, fontWeight: 500 }}>{t.label}</span>
                    <span className="num" style={{ color: t.remaining <= 3 ? 'var(--warn-fg)' : 'var(--color-accent-300)', minWidth: 90 }}>{durationLabel(t.remaining)}</span>
                    {t.conditionId && <span className="tag tag-neutral" style={{ fontSize: 10 }}>{conditionById.get(t.conditionId)?.name}</span>}
                    {t.effects?.length ? (
                      <span className="text-muted" style={{ fontSize: 11 }}>
                        {t.effects.map((e) => `${fmtMod(e.value)} ${e.target.replace('attack:', '').replace('damage:weapon', 'weapon damage').replace('save:all', 'saves').replace('skill:all', 'skills').replace(/^skill:(.+)$/, (_, id) => skillById.get(id)?.name ?? id).replace('save:ref', 'Reflex')}${e.condition ? ` ${e.condition}` : ''}`).join(' · ')}
                      </span>
                    ) : null}
                    {(() => {
                      const on = weaponOfTimer(t, sheet.attacks);
                      if (!on) return null;
                      const { weaponId, options: weapons } = on;
                      const canMove = weapons.length > 1 && weapons.some((w) => w.id === weaponId);
                      return (
                        <span className="text-muted" style={{ fontSize: 11 }}>
                          {t.weaponEnhancement ? fmtMod(t.weaponEnhancement.bonus) : 'doubles'}{' '}
                          {canMove ? (
                            <select className="input" style={{ width: 'auto', maxWidth: '100%', fontSize: 11, padding: '2px 5px' }} aria-label={`Weapon ${t.label} is on`}
                              title="The weapon this was cast on" value={weaponId}
                              onChange={(e) => applyClock((p) => moveWeaponBuff(p, t.id, e.target.value))}>
                              {weapons.map((w) => <option key={w.id} value={w.id} disabled={w.noGain && w.id !== weaponId}>{w.name}{w.noGain ? ' — no gain' : ''}</option>)}
                            </select>
                          ) : (sheet.attacks.find((a) => a.id === weaponId && !a.mode)?.name ?? 'weapon').toLowerCase()}
                          {' '}{t.weaponEnhancement ? 'attack and damage' : 'threat range'}
                        </span>
                      );
                    })()}
                    {atk ? (
                      <span className="text-muted num" style={{ fontSize: 11 }}>
                        {atkLabel ? `${atkLabel} · ` : ''}{atk.damage} {atk.dmgType}{atk.save ? ` · ${atk.save}` : ''}
                      </span>
                    ) : null}
                    {t.absorb ? (
                      <span className="text-muted num" style={{ fontSize: 11 }}>absorbs {t.absorb.type} · <strong>{t.absorb.remaining}</strong> left</span>
                    ) : null}
                    <span style={{ flex: 1 }} />
                    {/* A self-directed attacker acts each round on your turn — roll it here. */}
                    {atk?.attackBonuses && (
                      <RollButton label="d20" title={`Roll to hit at ${atkLabel}`}
                        onRoll={() => rollAttackLine(t.label, atk.attackBonuses![0], atk.crit ?? '×2')} />
                    )}
                    {atk && (
                      <RollButton label={atk.damage} title={`Roll ${atk.damage}${atk.save ? ` — ${atk.save}` : ''}`}
                        onRoll={() => rollDamageFor(`${t.label} damage`, atk.damage)} />
                    )}
                    <button className="btn btn-ghost" style={{ fontSize: 11 }} title="Cancel this countdown (leaves any condition set)"
                      onClick={() => applyClock((p) => removeTimer(p, t.id))}>✕</button>
                    {caveat && <div className="text-muted" style={{ fontSize: 11, width: '100%', marginTop: -2 }}>{caveat}</div>}
                  </div>
                );
              })}
            </div>
          )}
          {addOpen && (<>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <input className="input" style={{ width: 160, fontSize: 12, padding: '4px 7px' }} placeholder="Effect name…"
              value={timerLabel} onChange={(e) => setTimerLabel(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') submitTimer(); }} />
            <input className="input" style={{ width: 56, fontSize: 12, padding: '4px 7px', textAlign: 'center' }} type="number" min={1}
              value={timerAmount} onChange={(e) => setTimerAmount(Math.max(1, Math.round(Number(e.target.value) || 1)))} />
            <select className="input" style={{ width: 'auto', fontSize: 12, padding: '4px 7px' }} value={timerUnit} onChange={(e) => setTimerUnit(e.target.value as typeof timerUnit)}>
              <option value="rounds">rounds</option>
              <option value="minutes">minutes</option>
              <option value="hours">hours</option>
            </select>
            <select className="input" style={{ width: 'auto', fontSize: 12, padding: '4px 7px' }} value={timerCondition} onChange={(e) => setTimerCondition(e.target.value)}>
              <option value="">— no condition —</option>
              {CONDITIONS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={submitTimer}>Start timer</button>
          </div>
          {/* Casting a running-effect spell: the engine works out the bonus/attack and the duration
              from your caster level, and it flows into the sheet (buff) or is rolled each round
              (a self-directed attacker) until it runs out. */}
          {runningSpells.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
              <span className="text-muted" style={{ fontSize: 11.5 }}>Cast a spell with a running effect</span>
              <select className="input" style={{ width: 'auto', fontSize: 12, padding: '4px 7px', minWidth: 200 }} value={buffPick}
                onChange={(e) => { setBuffPick(e.target.value); setBuffParam(''); }}>
                <option value="">— choose a spell —</option>
                {runningSpells.map((s) => <option key={s.id} value={s.id}>{s.name} (CL {casterLevelFor(s.id)}) — {(s.buff ?? s.attacker)!.scaling}</option>)}
              </select>
              {/* A spell with a cast-time choice (resist energy, magic weapon) shows its options before
                  you cast. */}
              {buffPickChoice && <CastChoiceSelect choice={buffPickChoice} value={buffParam} onChange={setBuffParam} />}
              <button className="btn btn-secondary" style={{ fontSize: 12 }} disabled={!buffPick || !choiceMade(buffPickChoice, buffParam)}
                onClick={() => { castRunning(buffPick, buffParam || undefined); setBuffPick(''); setBuffParam(''); }}>Cast</button>
              <span className="text-muted" style={{ fontSize: 11 }}>expending the slot is still up to you, below</span>
            </div>
          )}
          {/* A buff an ally cast on you. Outside the block above on purpose — a fighter casts
              nothing and still spends most fights under someone else's Bless and Haste. */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
            <span className="text-muted" style={{ fontSize: 11.5 }}>Buff an ally cast on you</span>
            <select className="input" style={{ width: 'auto', fontSize: 12, padding: '4px 7px', minWidth: 200 }} value={allyPick}
              onChange={(e) => { setAllyPick(e.target.value); setAllyParam(''); }}>
              <option value="">&mdash; choose a spell &mdash;</option>
              {allyBuffs.map((s) => <option key={s.id} value={s.id}>{s.name} &mdash; {s.buff!.scaling}</option>)}
            </select>
            <label className="text-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5 }}
              title="The caster level of whoever cast it — the spell scales off theirs, not yours">
              their caster level
              <input className="input" style={{ width: 52, fontSize: 12, padding: '4px 7px', textAlign: 'center' }} type="number" min={1}
                value={allyCasterLevel} onChange={(e) => setAllyCasterLevel(Math.max(1, Math.round(Number(e.target.value) || 1)))} />
            </label>
            {allyPickChoice && <CastChoiceSelect choice={allyPickChoice} value={allyParam} onChange={setAllyParam} />}
            <button className="btn btn-secondary" style={{ fontSize: 12 }} disabled={!allyPick || !choiceMade(allyPickChoice, allyParam)}
              onClick={() => { receiveBuff(allyPick, allyCasterLevel, allyParam || undefined); setAllyPick(''); setAllyParam(''); }}>Apply</button>
          </div>
          </>)}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 18 }}>
        {/* HP tracker */}
        <div className="mat-panel">
          <div className="micro" style={{ marginBottom: 8 }}>Hit Points</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span className="num" style={{ fontSize: 44, fontWeight: 700, color: hpColor }}>{currentHp}</span>
              <span className="text-muted" style={{ fontSize: 18, cursor: 'pointer' }}
                onMouseEnter={statTip('hp:max', String(maxHp))} onMouseLeave={tip.leave} onClick={statTip('hp:max', String(maxHp))}
                title="max HP breakdown">/ {maxHp}</span>
              {play.tempHp > 0 && <span style={{ fontSize: 14, color: 'var(--color-accent-300)' }}>+{play.tempHp} temp</span>}
            </div>
            <span style={{ flex: 1 }} />
            <div style={{ display: 'flex', gap: 12, fontSize: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span className="text-muted">Temp HP</span>
                <input className="input" style={{ width: 52, padding: '3px 5px', textAlign: 'center' }} type="number" min={0} value={play.tempHp}
                  onChange={(e) => setPlay({ tempHp: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span className="text-muted">Nonlethal</span>
                <input className="input" style={{ width: 52, padding: '3px 5px', textAlign: 'center' }} type="number" min={0} value={play.nonlethal}
                  onChange={(e) => setPlay({ nonlethal: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
              </label>
            </div>
          </div>
          {vit.status !== 'healthy' && (
            <div style={{ fontSize: 12, color: vit.status === 'staggered' ? 'var(--warn-fg)' : 'var(--err)', marginTop: 2 }}>
              <strong style={{ textTransform: 'capitalize' }}>{vit.status}</strong> — {vit.note}
              {vit.stabilize && ` DC ${vit.stabilize.dc} Con check to stabilize, at ${fmtMod(vit.stabilize.penalty)}.`}
            </div>
          )}
          {vit.nonlethalIsLethal && vit.status !== 'dead' && (
            <div className="text-muted" style={{ fontSize: 11, marginTop: 2 }}>
              Nonlethal damage has reached your maximum — further nonlethal damage counts as lethal.
            </div>
          )}
          <div style={{ height: 8, borderRadius: 4, background: 'var(--color-neutral-800)', overflow: 'hidden', margin: '12px 0' }}>
            <div style={{ width: `${Math.max(0, Math.min(100, (currentHp / maxHp) * 100))}%`, height: '100%', background: hpColor, transition: 'width .15s' }} />
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={() => damage(5)}>−5</button>
            <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={() => damage(1)}>−1</button>
            <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={() => damage(-1)}>+1</button>
            <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={() => damage(-5)}>+5</button>
            <button className="btn btn-secondary" style={{ fontSize: 12 }} title="take 5 nonlethal damage — tracked apart from hit points, and lethal once it reaches your maximum"
              onClick={() => damageNonlethal(5)}>−5 nl</button>
            <button className="btn btn-ghost" style={{ fontSize: 11 }} title="clear all damage — more than a night's rest heals"
              onClick={() => setPlay({ hpDamage: 0, nonlethal: 0 })}>full</button>
          </div>

          {/* Typed damage. The quick −5/−1 buttons stay for the common case; this is the entry that
              knows what hit you, so damage reduction and energy resistance can apply themselves. */}
          <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--color-divider)' }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <input className="input" style={{ width: 58, padding: '3px 5px', textAlign: 'center', fontSize: 12 }} type="number" min={0}
                placeholder="dmg" value={incomingAmount} onChange={(e) => setIncomingAmount(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') takeTypedDamage(); }} />
              <select className="input" style={{ width: 'auto', fontSize: 12, padding: '3px 5px' }} value={incomingKind}
                onChange={(e) => setIncomingKind(e.target.value as DamageKind)}>
                <option value="physical">physical</option>
                {ENERGY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                <option value="untyped">untyped / spell</option>
              </select>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: 'var(--color-neutral-400)' }}
                title="Nonlethal damage is tracked apart from hit points — but reduction still applies to it">
                <input type="checkbox" checked={incomingNonlethal} onChange={(e) => setIncomingNonlethal(e.target.checked)} />
                nonlethal
              </label>
              <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={takeTypedDamage}>Take</button>
              {/* Only the player knows what struck them, so a bypass is declared rather than derived. */}
              {bypassChoices.map((b) => {
                const on = !!bypassed[b];
                return (
                  <button key={b} onClick={() => setBypassed((p) => ({ ...p, [b]: !p[b] }))}
                    title={`The attack was ${b}, so it gets past that DR`}
                    style={{
                      fontSize: 10.5, padding: '2px 7px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
                      border: `1px solid ${on ? 'var(--color-accent)' : 'var(--color-divider)'}`,
                      background: on ? 'color-mix(in srgb, var(--color-accent) 14%, transparent)' : 'transparent',
                      color: on ? 'var(--color-text)' : 'var(--color-neutral-500)',
                    }}>
                    {on ? '✓ ' : ''}{b}
                  </button>
                );
              })}
            </div>
            {(sheet.defenses.dr.length > 0 || sheet.defenses.resistances.length > 0 || sheet.defenses.absorb.length > 0) ? (
              <div className="text-muted" style={{ fontSize: 11, marginTop: 7 }}>
                {sheet.defenses.dr.map((d) => `DR ${d.amount}/${d.bypass} (${d.note})`)
                  .concat(sheet.defenses.resistances.map((r) => `resist ${r.type} ${r.amount} (${r.note})`))
                  .concat(sheet.defenses.absorb.map((a) => `absorb ${a.type} · ${a.remaining} left (${a.note})`))
                  .join(' · ')}
              </div>
            ) : (
              <div className="text-muted" style={{ fontSize: 11, marginTop: 7 }}>No damage reduction or resistance — typed damage applies in full.</div>
            )}
          </div>
        </div>

        {/* Quick defenses / offense (read-only from the sheet) */}
        <div className="mat-panel">
          <div className="micro" style={{ marginBottom: 10 }}>At a glance</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px 8px' }}>
            {([['AC', 'ac', false], ['Touch', 'ac:touch', false], ['FF', 'ac:ff', false], ['BAB', 'bab', true], ['Init', 'init', true], ['CMD', 'cmd', false]] as const).map(([label, key, mod]) => {
              const st = sheet.stats[key]; if (!st) return null;
              const shown = mod ? fmtMod(st.total) : String(st.total);
              const open = statTip(key, shown);
              return (
                <div key={key} onMouseEnter={open} onMouseLeave={tip.leave} onClick={open} style={{ cursor: 'pointer' }}>
                  <div className="micro">{label}</div>
                  <div className="num" style={{ fontSize: 18, fontWeight: 600 }}>{shown}</div>
                </div>
              );
            })}
          </div>
          {/* Every casting class, since a multiclass caster has a separate caster level in each. */}
          <div className="text-muted" style={{ fontSize: 11.5, marginTop: 12 }}>
            Speed {sheet.speed.base} ft
            {sheet.casting.map((b) => ` · ${sheet.casting.length > 1 ? `${b.className} ` : ''}caster level ${b.casterLevel}`).join('')}
          </div>

          {/* Saving throws, folded into this panel. */}
          <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--color-divider)' }}>
            <div className="micro" style={{ marginBottom: 10 }}>Saving throws</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {(['fort', 'ref', 'will'] as const).map((sv) => {
            const st = sheet.stats[`save:${sv}`];
            if (!st) return null;
            const open = statTip(`save:${sv}`, fmtMod(st.total));
            return (
              <div key={sv}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <span onMouseEnter={open} onMouseLeave={tip.leave} onClick={open} style={{ cursor: 'pointer' }}>
                    <span className="micro">{st.label}</span>{' '}
                    <span className="num" style={{ fontSize: 20, fontWeight: 700 }}>{fmtMod(st.total)}</span>
                  </span>
                  <span style={{ flex: 1 }} />
                  <RollButton label="roll" title={`Roll ${st.label} at ${fmtMod(st.total)}`} onRoll={() => rollSavingThrow(sv)} />
                </div>
                {/* Conditional bonuses become switches here, because this is the one moment the
                    player knows whether the circumstance applies. Off by default — a bonus that
                    only sometimes applies must never be assumed. */}
                {st.conditional.length > 0 && (
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 7 }}>
                    {st.conditional.map((c, i) => {
                      const key = extraKey(sv, i);
                      const on = !!saveExtras[key];
                      return (
                        <button key={key} onClick={() => setSaveExtras((p) => ({ ...p, [key]: !p[key] }))}
                          title={`${c.note}: ${fmtMod(c.value)} ${c.condition}`}
                          style={{
                            fontSize: 10.5, padding: '2px 7px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
                            border: `1px solid ${on ? 'var(--color-accent)' : 'var(--color-divider)'}`,
                            background: on ? 'color-mix(in srgb, var(--color-accent) 14%, transparent)' : 'transparent',
                            color: on ? 'var(--color-text)' : 'var(--color-neutral-500)',
                          }}>
                          {on ? '✓ ' : ''}{fmtMod(c.value)} {c.condition}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Attacks (per equipped/carried weapon) */}
      {sheet.attacks.length > 0 && (
        <div className="mat-panel" style={{ marginTop: 18 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
            <div className="micro">Attacks</div>
            <span className="text-muted" style={{ fontSize: 11.5 }}>iteratives from BAB · weapon feats, enhancement and any declared option folded in · hover for the breakdown</span>
            <span style={{ flex: 1 }} />
            {/* Declared options: off by default, because a character who owns Power Attack but
                isn't using it should see their honest attack bonus. */}
            {/* `on` reflects what the engine actually applied, so a stale flag never shows as
                active while the attack lines ignore it. */}
            <OptionToggle label="Power Attack" on={play.powerAttack && sheet.combatOptions.canPowerAttack}
              disabled={!sheet.combatOptions.canPowerAttack}
              title={sheet.combatOptions.canPowerAttack ? 'Trade attack for damage on every melee attack' : 'Requires the Power Attack feat'}
              onClick={() => setPlay({ powerAttack: !play.powerAttack })} />
            <OptionToggle label="Two-weapon" on={play.twoWeapon && sheet.combatOptions.canTwoWeapon}
              disabled={!sheet.combatOptions.canTwoWeapon}
              title={sheet.combatOptions.canTwoWeapon ? 'Apply two-weapon penalties to both hands' : 'Requires a weapon in each hand'}
              onClick={() => setPlay({ twoWeapon: !play.twoWeapon })} />
            {/* Only meaningful when you have natural attacks: toggling it makes them all secondary. */}
            {sheet.attacks.some((a) => a.slot === 'natural') && (
              <OptionToggle label="+ weapon" on={!!play.naturalWithWeapon} disabled={false}
                title="Also attacking with a manufactured weapon this round — makes every natural attack secondary (−5 to hit, ½ Str)"
                onClick={() => setPlay({ naturalWithWeapon: !play.naturalWithWeapon })} />
            )}
            {/* Target's concealment, applied to every attack roll below until you change it back. */}
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11 }}
              title="Concealment gives a hit a chance to miss anyway — rolled after each attack.">
              <span className="text-muted">Target</span>
              <select className="input" style={{ fontSize: 11, padding: '2px 5px' }} value={targetConcealment}
                onChange={(e) => setTargetConcealment(e.target.value as Concealment)}>
                <option value="none">in the open</option>
                <option value="concealment">concealed (20%)</option>
                <option value="total">total concealment (50%)</option>
              </select>
            </label>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {sheet.attacks.map((atk) => {
              const label = attackLabel(atk.bonuses);
              // The card's title names the weapon as it is: enhancement, then the abilities on it.
              // Unconditional ones are already in the damage string and conditional ones are in the
              // notes, but neither tells you *which* sword you are reading about.
              const open = tip.card({
                kicker: atk.kind === 'ranged' ? 'Ranged attack' : 'Melee attack',
                title: `${atk.qualityLabel ? `${atk.qualityLabel} ` : ''}${atk.name}${atk.properties?.length ? ` (${atk.properties.map((p) => p.toLowerCase()).join(', ')})` : ''} ${label}`,
                lines: atk.attackLines,
                body: `Damage ${atk.damage} · crit ${atk.crit} · ${atk.dmgType}${atk.range ? ` · range ${atk.range} ft` : ''}`,
                annotations: atk.notes,
              });
              return (
                <div key={`${atk.slot}:${atk.id}:${atk.mode ?? 'normal'}`} onMouseEnter={open} onMouseLeave={tip.leave} onClick={open}
                  style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap', cursor: 'pointer', padding: '4px 0', borderBottom: '1px solid var(--color-divider)' }}>
                  <span style={{ width: 150, fontSize: 13.5, fontWeight: 500 }}>
                    {atk.qualityLabel && <span style={{ color: 'var(--color-accent-300)' }}>{atk.qualityLabel} </span>}
                    {atk.name}
                    {atk.slot !== 'main' && atk.slot !== 'unarmed' && <span className="text-muted" style={{ fontSize: 10.5, marginLeft: 5 }}>{atk.slot === 'off' ? 'off-hand' : atk.slot === 'natural' ? 'natural' : 'carried'}</span>}
                  </span>
                  <span className="num" style={{ fontSize: 16, fontWeight: 600, color: 'var(--color-accent-300)', minWidth: 84 }}>{label}</span>
                  <span className="num" style={{ fontSize: 13 }}>{atk.damage}</span>
                  <span className="text-muted" style={{ fontSize: 12 }}>{atk.crit} · {atk.dmgType}{atk.kind === 'ranged' && atk.range ? ` · ${atk.range} ft` : ''}</span>
                  {atk.properties?.map((p) => (
                    <span key={p} className="tag tag-neutral" style={{ fontSize: 10 }}>{p}</span>
                  ))}
                  {[atk.lentEnhancement, atk.lentKeen].map((lent) => lent && (
                    <span key={lent} className="tag" style={{ fontSize: 10, color: 'var(--color-accent-300)' }}>{lent}</span>
                  ))}
                  <span style={{ flex: 1 }} />
                  {/* Rolling must not also open the breakdown card, hence stopPropagation. */}
                  <RollButton label="d20" title={`Roll to hit at ${fmtMod(atk.bonuses[0])}`}
                    onRoll={() => rollAttackLine(atk.name, atk.bonuses[0], atk.crit)} />
                  <RollButton label="dmg" title={`Roll ${atk.damage}`}
                    onRoll={() => rollDamageFor(`${atk.name} damage`, atk.damage)} />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Roll log */}
      {rolls.length > 0 && (
        <div className="mat-panel" style={{ marginTop: 18 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
            <div className="micro">Rolls</div>
            <span className="text-muted" style={{ fontSize: 11.5 }}>most recent first · this session only, not saved with the character</span>
            <span style={{ flex: 1 }} />
            <button className="btn btn-ghost" style={{ fontSize: 11 }} onClick={() => setRolls([])}>clear</button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {rolls.map((r) => (
              <div key={r.key} style={{ display: 'flex', alignItems: 'baseline', gap: 10, fontSize: 12.5 }}>
                <span style={{ minWidth: 190 }}>{r.source}</span>
                <span className="text-muted num" style={{ fontSize: 11.5, flex: 1 }}>{r.detail}</span>
                {r.outcome === 'threat' && <span className="tag" style={{ fontSize: 10, color: 'var(--color-accent-300)' }}>threat</span>}
                {r.outcome === 'success' && <span className="tag" style={{ fontSize: 10, color: 'var(--color-accent-300)' }}>save</span>}
                {r.outcome === 'fumble' && <span className="tag" style={{ fontSize: 10, color: 'var(--err)' }}>natural 1</span>}
                {r.outcome === 'failure' && <span className="tag" style={{ fontSize: 10, color: 'var(--err)' }}>failed</span>}
                {r.outcome === 'miss' && <span className="tag" style={{ fontSize: 10, color: 'var(--err)' }}>concealment miss</span>}
                <span className="num" style={{ fontSize: 16, fontWeight: 700, minWidth: 34, textAlign: 'right' }}>{r.total}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* One panel per casting class. A multiclass caster tracks each class separately, because
          the slots, the preparation and the recovery are all per class. */}
      {sheet.casting.filter((b) => b.slots?.some((n) => n > 0)).map((block) => {
        const cls = block.classId;
        const slots = block.slots ?? [];
        const isPrepared = block.kind !== 'spontaneous';
        const title = sheet.casting.length > 1
          ? `${block.className} — ${isPrepared ? 'prepared spells' : 'spell slots / day'}`
          : (isPrepared ? 'Prepared spells' : 'Spell slots / day');
        return (
          <div key={cls} className="mat-panel" style={{ marginTop: 18 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
              <div className="micro">{title}</div>
              <span className="text-muted" style={{ fontSize: 11.5 }}>
                {dcNoteFor(block.dcBase)}
                {!isPrepared && ' · tap a pip to expend'}
                {isPrepared && block.preparedPerLevel && ' · prepare from your spellbook, then spend a casting from the pips — any prepared spell, any slot · cantrips at-will'}
                {isPrepared && !block.preparedPerLevel &&
                  ` · ${block.kind === 'prepared-book' ? 'prepare from your spellbook' : 'prepare from your class list'}, then tick as cast · cantrips at-will`}
              </span>
            </div>

            {!isPrepared && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {slots.map((total, level) => {
                  if (total <= 0) return null;
                  const used = usedAt(cls, level);
                  return (
                    <div key={level} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <span className="micro" style={{ width: 62 }}>{level === 0 ? 'Cantrips' : `Level ${SPELL_LEVEL(level)}`}</span>
                      {level === 0 ? (
                        <span className="text-muted" style={{ fontSize: 12 }}>at will</span>
                      ) : (
                        <>
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            {Array.from({ length: total }).map((_, i) => {
                              const spent = i < used;
                              return (
                                <button key={i} title={spent ? 'restore' : 'expend'}
                                  onClick={() => setUsed(cls, level, spent ? i : i + 1)}
                                  style={{ width: 22, height: 22, borderRadius: 6, cursor: 'pointer', border: '1px solid var(--color-divider)', background: spent ? 'transparent' : 'var(--color-accent)', opacity: spent ? 0.5 : 1 }} />
                              );
                            })}
                          </div>
                          <span className="num text-muted" style={{ fontSize: 12 }}>{total - used}/{total}</span>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Spontaneous casters apply metamagic at cast time: pick a spell + the feats you own,
                and it spends a slot of the raised effective level. */}
            {!isPrepared && ownedMeta.length > 0 && (
              <MetamagicSpontaneousTool
                block={block} ownedMeta={ownedMeta} alignment={alignment}
                usedAt={(l) => usedAt(cls, l)}
                spend={(l) => setUsed(cls, l, usedAt(cls, l) + 1)}
                rollDamageFor={rollDamageFor}
                dmgModsFrom={dmgModsFrom}
                castRunning={castRunning}
                saveDc={(sp, dcLevel) => spellSaveDcFor(sp, block.dcBase, dcLevel)}
              />
            )}

            {isPrepared && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {slots.map((perDay, level) => {
                  if (perDay <= 0 || level === 0) return null;
                  // With metamagic, a lower-level spell can be raised to fill this slot, so the pool
                  // opens up to every base level ≤ this slot's level.
                  const pool = ownedMeta.length ? preparablePoolUpTo(cls, level) : preparablePool(cls, level);
                  const csList = block.list;
                  const prep = preparedAt(cls, level);
                  const cast = new Set(castAt(cls, level));
                  // The arcanist prepares one number of spells and casts a different number of
                  // times, so it gets a prepare list sized by the prepared count plus its own
                  // slot pips. Every other prepared caster spends the preparation itself.
                  const prepCount = block.preparedPerLevel?.[level] ?? perDay;
                  const splitPool = !!block.preparedPerLevel;
                  const used = usedAt(cls, level);
                  return (
                    <div key={level}>
                      <div className="micro" style={{ marginBottom: 6, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span>
                          Level {level} · <span className="num">{splitPool ? perDay - used : perDay - cast.size}</span>/{perDay} {splitPool ? 'castings left' : 'unspent'}
                        </span>
                        {splitPool && (
                          <span style={{ display: 'flex', gap: 4 }}>
                            {Array.from({ length: perDay }).map((_, i) => {
                              const spent = i < used;
                              return (
                                <button key={i} title={spent ? 'restore' : 'expend a casting'}
                                  onClick={() => setUsed(cls, level, spent ? i : i + 1)}
                                  style={{ width: 16, height: 16, borderRadius: 5, cursor: 'pointer', border: '1px solid var(--color-divider)', background: spent ? 'transparent' : 'var(--color-accent)', opacity: spent ? 0.5 : 1 }} />
                              );
                            })}
                          </span>
                        )}
                        {splitPool && <span className="text-muted" style={{ textTransform: 'none' }}>{prepCount} prepared</span>}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 8 }}>
                        {Array.from({ length: prepCount }).map((_, i) => {
                          const casted = !splitPool && cast.has(i);
                          const filled = !!prep[i];
                          const sp = prep[i] ? spellById.get(prep[i]!) : undefined;
                          const opposed = sp && block.opposedSpells?.[sp.id];
                          const dmg = sp && !opposed ? spellDamageAt(sp, block.casterLevel) : null;
                          const applied = ownedMeta.length ? preparedMetaAt(cls, level, i) : [];
                          const baseLvl = sp && csList ? spellLevelOn(sp, csList) : null;
                          // Heighten fills a slot up to its own level; other metamagic add flat levels.
                          const eff = baseLvl != null ? effectiveSpellLevel(baseLvl, applied, level) : null;
                          const overSlot = eff != null && eff > level;
                          // The save DC follows only Heighten (which fills to this slot's level); the
                          // damage roll follows Empower/Maximize. Both are the metamagic "payoff".
                          const dmgMods = dmgModsFrom(applied);
                          const dcLevel = baseLvl != null ? dcSpellLevel(baseLvl, applied, level) : null;
                          const dc = sp && dcLevel != null ? spellSaveDcFor(sp, block.dcBase, dcLevel) : null;
                          return (
                            <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <select className="input" style={{ flex: 1, padding: '4px 6px', fontSize: 12, opacity: casted ? 0.5 : 1, textDecoration: casted ? 'line-through' : 'none' }}
                                value={prep[i] ?? ''} onChange={(e) => setPreparedAt(cls, level, i, e.target.value)}>
                                <option value="">— empty —</option>
                                {pool.map((s) => <option key={s.id} value={s.id} disabled={!!block.opposedSpells?.[s.id]}>{s.name}{ownedMeta.length && csList && spellLevelOn(s, csList) !== level ? ` (L${spellLevelOn(s, csList)})` : ''}{opposedTag(block, s.id)}</option>)}
                              </select>
                              {dmg && (
                                <RollButton label={`${dmg.formula}${dmgMods.maximize ? ' ✦' : dmgMods.empower ? ' ½+' : ''}`}
                                  title={`Roll ${dmg.formula} ${dmg.label}${dmg.note ? ` — ${dmg.note}` : ''}${dmgMods.maximize ? ' — maximized' : ''}${dmgMods.empower ? ' — empowered (+half)' : ''}`}
                                  onRoll={() => rollDamageFor(`${sp!.name} ${dmg.label}${dmg.note ? ` (${dmg.note})` : ''}`, dmg.formula, dmgMods)} />
                              )}
                              {!splitPool && (
                                <button className="btn btn-ghost" style={{ fontSize: 11, flex: 'none', color: casted ? 'var(--color-accent-300)' : undefined }}
                                  disabled={!filled || (!!opposed && !casted)}
                                  title={casted ? 'restore' : (sp?.buff || sp?.attacker) ? 'mark cast and start its running effect' : 'mark cast'}
                                  onClick={() => {
                                    // Casting a buff or a self-directed attacker starts its running
                                    // effect as well as spending the casting — always together.
                                    // The metamagic applied to this slot goes with the cast — an
                                    // Extended buff has to run twice as long.
                                    if (!casted && (sp?.buff || sp?.attacker)) castRunning(sp.id, undefined, applied);
                                    toggleCast(cls, level, i);
                                  }}>
                                  {casted ? '↺' : 'cast'}
                                </button>
                              )}
                              </div>
                              {/* The dropdown carries only the name, so what the spell actually does
                                  sits under it — hover or tap for the full text. */}
                              {sp && <SpellBlurb sp={sp} kicker="Prepared spell" level={baseLvl} />}
                              {opposed && <OpposedNote opposed={opposed} />}
                              {sp && !opposed && <AlignmentAtCast sp={sp} block={block} alignment={alignment} indent={2} />}
                              {/* Metamagic chips: toggle the feats you own onto this prepared spell. A
                                  lower-level spell raised to this slot's level "fits"; over it warns. */}
                              {ownedMeta.length > 0 && filled && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', paddingLeft: 2 }}>
                                  {ownedMeta.map((m) => {
                                    const on = applied.includes(m.id);
                                    return (
                                      <button key={m.id} title={`${m.name} Spell — ${m.desc}${m.levelAdj ? ` (+${m.levelAdj})` : ''}`}
                                        onClick={() => togglePreparedMeta(cls, level, i, m.id)}
                                        style={{ fontSize: 10, padding: '1px 6px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
                                          border: `1px solid ${on ? 'var(--color-accent)' : 'var(--color-divider)'}`,
                                          background: on ? 'var(--color-accent)' : 'transparent', color: on ? '#fff' : 'var(--color-neutral-400)' }}>
                                        {m.name}
                                      </button>
                                    );
                                  })}
                                  {applied.length > 0 && (
                                    <span style={{ fontSize: 10.5, color: overSlot ? 'var(--warn)' : 'var(--color-neutral-500)' }}>
                                      {overSlot ? `needs a level-${eff} slot` : `effective L${eff}`}
                                    </span>
                                  )}
                                  {dc != null && (
                                    <span style={{ fontSize: 10.5, color: 'var(--color-neutral-500)' }} title="10 + casting ability + effective spell level (Heighten only) + Spell Focus">
                                      save DC {dc}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {(() => {
                        // The one restricted bonus slot (domain / specialty school) for this level.
                        const bs = block.bonusSlot;
                        if (!bs) return null;
                        const options = bonusPool(block, level);
                        // A domain with no spell authored at this level offers no bonus slot yet.
                        if (bs.kind === 'domain' && options.length === 0) return null;
                        const cur = preparedBonusAt(cls, level);
                        const casted = castBonusAt(cls, level);
                        const sp = cur ? spellById.get(cur) : undefined;
                        const opposed = sp && block.opposedSpells?.[sp.id];
                        const dmg = sp && !opposed ? spellDamageAt(sp, block.casterLevel) : null;
                        return (
                          <div style={{ marginTop: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span className="micro" style={{ minWidth: 62, color: 'var(--color-accent-300)' }} title={`Bonus ${bs.kind} slot — restricted to a ${bs.kind === 'domain' ? 'domain' : bs.school} spell`}>+ {bs.label}</span>
                            <select className="input" style={{ flex: 1, maxWidth: 240, padding: '4px 6px', fontSize: 12, opacity: casted ? 0.5 : 1, textDecoration: casted ? 'line-through' : 'none' }}
                              value={cur} onChange={(e) => setPreparedBonus(cls, level, e.target.value)}>
                              <option value="">— {bs.kind === 'domain' ? 'domain' : bs.school} spell —</option>
                              {options.map((o) => <option key={o.id} value={o.id} disabled={!!block.opposedSpells?.[o.id]}>{o.name}{opposedTag(block, o.id)}</option>)}
                            </select>
                            {dmg && (
                              <RollButton label={dmg.formula} title={`Roll ${dmg.formula} ${dmg.label}${dmg.note ? ` — ${dmg.note}` : ''}`}
                                onRoll={() => rollDamageFor(`${sp!.name} ${dmg.label}${dmg.note ? ` (${dmg.note})` : ''}`, dmg.formula)} />
                            )}
                            <button className="btn btn-ghost" style={{ fontSize: 11, flex: 'none', color: casted ? 'var(--color-accent-300)' : undefined }}
                              disabled={!cur || (!!opposed && !casted)}
                              title={casted ? 'restore' : (sp?.buff || sp?.attacker) ? 'mark cast and start its running effect' : 'mark cast'}
                              onClick={() => {
                                if (!casted && (sp?.buff || sp?.attacker)) castRunning(sp.id);
                                toggleCastBonus(cls, level);
                              }}>
                              {casted ? '↺' : 'cast'}
                            </button>
                          </div>
                          {sp && <SpellBlurb sp={sp} kicker="Bonus slot" level={csList ? spellLevelOn(sp, csList) : null} indent={68} />}
                          {opposed && <OpposedNote opposed={opposed} indent={68} />}
                          {sp && !opposed && <AlignmentAtCast sp={sp} block={block} alignment={alignment} inBonusSlot indent={68} />}
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            )}

            {block.kind === 'prepared-book' && Object.values(spellbook).flat().length === 0 && (
              <p className="text-muted" style={{ fontSize: 11.5, marginTop: 10 }}>Your spellbook is empty — add spells in the builder's Spells step, then prepare them here.</p>
            )}
          </div>
        );
      })}

      {/* Resource pools */}
      {pools.length > 0 && (
        <div className="mat-panel" style={{ marginTop: 18 }}>
          <div className="micro" style={{ marginBottom: 12 }}>Resources</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {pools.map((pool) => (
              <div key={pool.id} style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <span style={{ width: 148, fontSize: 13, fontWeight: 500 }}>{pool.name}</span>
                <PoolTrack used={usedPoolAt(pool.id)} max={pool.max} unit={pool.unit}
                  onSet={(v) => setUsedPool(pool.id, v, pool.max)} onAdjust={(d) => adjustPool(pool.id, d, pool.max)} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Warpriest blessings. Every call on any power, minor or major, spends one use of a single
          daily pool, so the pool sits at the top and each power's button draws on it. Major powers
          open at 10th warpriest level; before that they show dimmed, as what is coming. */}
      {blessings && (() => {
        const used = usedPoolAt(blessings.poolId);
        const left = blessings.perDay - used;
        const spend = () => adjustPool(blessings.poolId, 1, blessings.perDay);
        const power = (tier: 'minor' | 'major', desc: string, ready: boolean) => (
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, fontSize: 12.5, opacity: ready ? 1 : 0.55 }}>
            <span className="tag tag-neutral" style={{ fontSize: 9.5, minWidth: 42, textAlign: 'center', flexShrink: 0 }}>{tier}</span>
            <span style={{ flex: 1, minWidth: 0, lineHeight: 1.5 }}>{desc}</span>
            {ready ? (
              <button className="btn btn-secondary" style={{ fontSize: 11, flexShrink: 0 }} disabled={left <= 0}
                title={left > 0 ? 'Spend one use of your blessings' : 'No blessing uses left today'} onClick={spend}>use</button>
            ) : (
              <span className="text-muted" style={{ fontSize: 11, flexShrink: 0 }}>at level {blessings.majorAt}</span>
            )}
          </div>
        );
        return (
          <div className="mat-panel" style={{ marginTop: 18 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
              <div className="micro">Blessings</div>
              <span className="text-muted" style={{ fontSize: 11.5 }}>
                one pool for every power · save DC <span className="num">{blessings.saveDc}</span>
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
              <PoolTrack used={used} max={blessings.perDay} unit="uses per day"
                onSet={(v) => setUsedPool(blessings.poolId, v, blessings.perDay)}
                onAdjust={(d) => adjustPool(blessings.poolId, d, blessings.perDay)} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {blessings.blessings.map((b) => (
                <div key={b.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 500 }}>{b.name}</span>
                  {power('minor', b.minor, true)}
                  {power('major', b.major, blessings.majorReady)}
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Worn magic items. Their numbers already reach the stats above, but the items themselves
          were only ever visible in the builder — so at the table you could not answer "what am I
          wearing?" without leaving play. The ones whose effect the engine does not model as a
          number (goggles of night) were invisible entirely. The ones with a daily power are used
          from here. */}
      {sheet.worn.length > 0 && (
        <div className="mat-panel" style={{ marginTop: 18 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
            <div className="micro">Worn magic items</div>
            <span className="text-muted" style={{ fontSize: 11.5 }}>standing bonuses are already in the numbers above</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {sheet.worn.map((w, i) => (
              <div key={`${w.id}-${i}`} style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 10, fontSize: 12.5, opacity: w.active ? 1 : 0.55 }}>
                <span style={{ minWidth: 200, fontWeight: 500 }}>
                  {w.name}
                  <span className="tag tag-neutral" style={{ fontSize: 9.5, marginLeft: 6 }}>{w.slot}</span>
                </span>
                {/* The basis drops the text and controls below the name on a phone, where the two
                    side by side leave no room for either. */}
                <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                  <span className="text-muted" style={{ fontSize: 11.5 }}>{w.desc}</span>
                  {w.activation && (() => {
                    const power = w.activation;
                    const used = usedPoolAt(power.poolId);
                    const onSet = (v: number) => applyClock((p) => setWornUses(p, power, v));
                    const timerId = () => `t${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
                    return power.kind === 'weapon' ? (
                      <WornWeaponUse activation={power} used={used} onSet={onSet}
                        onUse={(weaponId, bonus) => applyClock((p) => activateWornItem(p, w, weaponId, bonus, timerId()))} />
                    ) : power.kind === 'recall' ? (
                      <WornRecallUse activation={power} used={used} onSet={onSet}
                        onUse={(spellKey) => applyClock((p) => recallSpell(p, w, spellKey))} />
                    ) : (
                      <WornSpellUse activation={power} used={used} onSet={onSet}
                        onUse={(weaponId) => applyClock((p) => startWornSpell(p, w, timerId(), weaponId))}
                        onStop={(id) => applyClock((p) => removeTimer(p, id))} />
                    );
                  })()}
                </div>
                {!w.active && <span style={{ fontSize: 11, color: 'var(--warn-fg)' }}>slot full, no effect</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Inventory (phase 5) */}
      {sheet.inventory.length > 0 && (
        <div className="mat-panel" style={{ marginTop: 18 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
            <div className="micro">Inventory</div>
            <span className="text-muted" style={{ fontSize: 11.5 }}>
              carrying <span className="num" style={{ color: sheet.load.label === 'Light' ? 'var(--color-accent-300)' : 'var(--warn-fg)' }}>{sheet.load.current} lb</span>
              {' · '}{sheet.load.label.toLowerCase()} load (light ≤{sheet.load.light}, medium ≤{sheet.load.medium}, heavy ≤{sheet.load.heavy})
              {sheet.speed.reducedFrom ? ` · speed ${sheet.speed.base} ft` : ''}
            </span>
            <span style={{ flex: 1 }} />
            <button className="btn btn-ghost" style={{ fontSize: 11 }} title="Refill consumables and recharge to the amounts on your build"
              onClick={() => applyClock(restock)}>Restock</button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {sheet.inventory.map((it) => {
              const out = it.consumable && it.qty === 0;
              return (
                <div key={it.id} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12.5, opacity: out ? 0.5 : 1 }}>
                  <span style={{ minWidth: 200, fontWeight: 500 }}>
                    {it.name}
                    {it.equipped && <span className="tag tag-neutral" style={{ fontSize: 9.5, marginLeft: 6 }}>{it.equipped === 'main' ? 'wielded' : it.equipped === 'off' ? 'off-hand' : it.equipped}</span>}
                    {it.properties?.map((p) => (
                      <span key={p} className="tag tag-neutral" style={{ fontSize: 9.5, marginLeft: 4 }}>{p}</span>
                    ))}
                  </span>

                  {it.charges ? (
                    <>
                      <span className="num" style={{ minWidth: 62, color: it.charges.remaining <= 5 ? 'var(--warn-fg)' : 'var(--color-accent-300)' }}>
                        {it.charges.remaining}/{it.charges.max}
                      </span>
                      <button className="btn btn-secondary" style={{ fontSize: 11 }} disabled={it.charges.remaining <= 0}
                        onClick={() => applyClock((p) => spendCharges(p, it.id, 1, it.charges!.remaining))}>use charge</button>
                      <button className="btn btn-ghost" style={{ fontSize: 11 }} disabled={it.charges.remaining >= it.charges.max}
                        onClick={() => applyClock((p) => restoreCharges(p, it.id, 1))}>+1</button>
                    </>
                  ) : it.consumable ? (
                    <>
                      <span className="num" style={{ minWidth: 62, color: out ? 'var(--warn-fg)' : undefined }}>{it.qty}/{it.purchased}</span>
                      <button className="btn btn-secondary" style={{ fontSize: 11 }} disabled={it.qty <= 0}
                        onClick={() => applyClock((p) => consume(p, it.id, 1, it.qty))}>use</button>
                      <button className="btn btn-ghost" style={{ fontSize: 11 }} disabled={it.qty >= it.purchased}
                        onClick={() => applyClock((p) => unconsume(p, it.id, 1))}>+1</button>
                    </>
                  ) : (
                    <span className="num text-muted" style={{ minWidth: 62 }}>×{it.qty}</span>
                  )}

                  <span style={{ flex: 1 }} />
                  {it.note && <span className="text-muted" style={{ fontSize: 11 }}>{it.note}</span>}
                  <span className="num text-muted" style={{ fontSize: 11.5, minWidth: 52, textAlign: 'right' }}>{it.weight} lb</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Conditions */}
      <div className="mat-panel" style={{ marginTop: 18 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
          <div className="micro">Conditions</div>
          {conditions.length > 0 && <span className="text-muted" style={{ fontSize: 11.5 }}>active penalties are folded into the stats above</span>}
        </div>
        <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
          {CONDITIONS.map((c) => {
            const on = conditions.includes(c.id);
            const t = on ? timerFor(c.id) : undefined;
            return (
              <button key={c.id} onClick={() => toggleCondition(c.id)} title={c.desc}
                style={{ padding: '5px 12px', borderRadius: 999, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit',
                  border: `1px solid ${on ? 'var(--warn-fg)' : 'var(--color-divider)'}`,
                  background: on ? 'var(--warn)' : 'transparent',
                  color: on ? 'var(--warn-fg)' : 'var(--color-text)' }}>
                {c.name}
                {t && <span className="num" style={{ marginLeft: 6, fontSize: 10.5, opacity: 0.85 }}>⏱ {durationLabel(t.remaining)}</span>}
              </button>
            );
          })}
        </div>
        {conditions.length > 0 && (
          <div style={{ fontSize: 11.5, color: 'var(--color-neutral-400)', marginTop: 10, lineHeight: 1.6 }}>
            {conditions.map((id) => conditionById.get(id)?.desc).filter(Boolean).join(' ')}
          </div>
        )}
      </div>

      {/* Companions — a second creature to run at the table, so its block lives right on the mat. */}
      {sheet.companions.length > 0 && sheet.companions.map((c) => (
        <CompanionCard key={c.slotId} c={c}
          // A fused eidolon has no hit points or conditions of its own — it *is* the character, whose
          // own block above carries both — so it gets the static card.
          play={c.fused ? undefined : {
            state: companionPlay(c.slotId),
            onChange: (next) => setCompanionPlay(c.slotId, next),
            timers: play.timers.filter((t) => t.companionSlot === c.slotId),
            startTimer: (conditionId, rounds) => startCompanionTimer(c, conditionId, rounds),
            inEncounter,
            dice: companionDice(c),
          }} />
      ))}

      {/* Skills (trained) */}
      {trainedSkills.length > 0 && (
        <div className="mat-panel" style={{ marginTop: 18 }}>
          <div className="micro" style={{ marginBottom: 10 }}>Skills</div>
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            {trainedSkills.map((sid) => {
              const shown = fmtMod(sheet.stats[`skill:${sid}`]?.total ?? 0);
              const open = statTip(`skill:${sid}`, shown);
              return (
                <span key={sid} onMouseEnter={open} onMouseLeave={tip.leave} onClick={open}
                  style={{ padding: '5px 11px', borderRadius: 999, fontSize: 12.5, background: 'var(--color-neutral-800)', cursor: 'pointer' }}>
                  {skillById.get(sid)?.name} <span className="num" style={{ fontWeight: 600, color: 'var(--color-accent-300)' }}>{shown}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Senses & innate abilities — a reminder for the things that are easy to forget you have:
          racial senses (badges) and innate spell-like abilities (daily uses tracked like a pool). */}
      {(sheet.senses.length > 0 || sheet.spellLikeAbilities.length > 0) && (
        <div className="mat-panel" style={{ marginTop: 18 }}>
          <div className="micro" style={{ marginBottom: 12 }}>Senses &amp; innate abilities</div>
          {sheet.senses.length > 0 && (
            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginBottom: sheet.spellLikeAbilities.length > 0 ? 14 : 0 }}>
              {sheet.senses.map((s) => (
                <span key={s} style={{ padding: '5px 12px', borderRadius: 999, fontSize: 12, border: '1px solid var(--color-divider)', color: 'var(--color-text)' }}>{s}</span>
              ))}
            </div>
          )}
          {sheet.spellLikeAbilities.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {sheet.spellLikeAbilities.map((sla) => {
                const atWill = sla.uses === 'at-will';
                const max = atWill ? 0 : (sla.uses as number);
                const used = usedPoolAt(sla.id);
                // When the SLA names a spell we have, its name opens the spell's card and we show the
                // computed caster level and (for spells with a save) the DC.
                const sp = sla.spellId ? spellById.get(sla.spellId) : undefined;
                const open = sp ? tip.card(spellCard(sp, 'Spell-like ability')) : undefined;
                return (
                  <div key={sla.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <span className={sp ? 'term' : undefined} style={{ minWidth: 150, fontSize: 13, fontWeight: 500, cursor: sp ? 'pointer' : undefined }}
                      {...(open ? { onMouseEnter: open, onMouseLeave: tip.leave, onClick: open } : {})}>{sla.name}</span>
                    {atWill ? (
                      <span className="text-muted" style={{ fontSize: 12 }}>at will</span>
                    ) : (
                      <>
                        <div style={{ display: 'flex', gap: 5 }}>
                          {Array.from({ length: max }).map((_, i) => {
                            const spent = i < used;
                            return (
                              <button key={i} title={spent ? 'restore' : 'use'} onClick={() => setUsedPool(sla.id, spent ? i : i + 1, max)}
                                style={{ width: 22, height: 22, borderRadius: 6, cursor: 'pointer', border: '1px solid var(--color-divider)', background: spent ? 'transparent' : 'var(--color-accent)', opacity: spent ? 0.5 : 1 }} />
                            );
                          })}
                        </div>
                        <span className="num text-muted" style={{ fontSize: 12 }}>{max - used}/{max} per day</span>
                      </>
                    )}
                    <span className="num text-muted" style={{ fontSize: 11.5 }}>CL {sla.casterLevel}{sla.saveDc !== undefined ? ` · save DC ${sla.saveDc}` : ''}</span>
                    <span className="text-muted" style={{ fontSize: 11.5 }}>
                      {sla.source}{sla.note ? ` · ${sla.note}` : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          <p className="text-muted" style={{ fontSize: 11, marginTop: 12 }}>Spell-like abilities behave as the named spell; daily uses reset on Rest.</p>
        </div>
      )}

      <p className="text-muted" style={{ fontSize: 11, marginTop: 16 }}>Play state (HP, conditions, resources, prepared/expended spells) is saved with the character. Rest restores daily resources and cast spells, and heals at the natural rate — 1 hp per level a night, not all of it.</p>
    </div>
  );
}

/** A daily pool's spend track and what is left of it: a pip per use while they fit on a line,
 *  steppers past ten. Clicking a lit pip spends up to it; clicking a spent one restores from it. */
function PoolTrack({ used, max, unit, onSet, onAdjust }: {
  used: number;
  max: number;
  /** Shown after the maximum: "points", "rounds", "uses per day". */
  unit: string;
  onSet: (used: number) => void;
  onAdjust: (delta: number) => void;
}) {
  const remaining = max - used;
  return (
    <>
      {max <= 10 ? (
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
          {Array.from({ length: max }).map((_, i) => {
            const spent = i < used;
            return (
              <button key={i} title={spent ? 'restore' : 'spend'} onClick={() => onSet(spent ? i : i + 1)}
                style={{ width: 22, height: 22, borderRadius: 6, cursor: 'pointer', border: '1px solid var(--color-divider)', background: spent ? 'transparent' : 'var(--color-accent)', opacity: spent ? 0.5 : 1 }} />
            );
          })}
        </div>
      ) : (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <button className="stepper" style={{ width: 26, height: 26 }} disabled={remaining <= 0} onClick={() => onAdjust(1)}>−</button>
          <button className="stepper" style={{ width: 26, height: 26 }} disabled={used <= 0} onClick={() => onAdjust(-1)}>+</button>
        </div>
      )}
      <span className="num" style={{ fontSize: 14, fontWeight: 600, color: remaining <= 0 ? 'var(--warn-fg)' : undefined }}>{remaining}</span>
      <span className="text-muted" style={{ fontSize: 12 }}>/ {max} {unit}</span>
    </>
  );
}

/** The cast-time choice a buff needs: which energy, which weapon. A weapon that would gain nothing is
 *  listed but disabled, so it is clear why it is not on offer. */
function CastChoiceSelect({ choice, value, onChange }: { choice: CastChoice; value: string; onChange: (id: string) => void }) {
  return (
    <select className="input" style={{ width: 'auto', maxWidth: '100%', fontSize: 12, padding: '4px 7px' }} aria-label={choice.label}
      value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{choice.options.length ? `${choice.label}…` : 'no weapon to cast it on'}</option>
      {choice.options.map((o) => <option key={o.id} value={o.id} disabled={o.noGain}>{o.name}{o.noGain ? ' — no gain' : ''}</option>)}
    </select>
  );
}

/** The controls for a pearl of power: which of today's spent spells to prepare again. */
function WornRecallUse({ activation, used, onUse, onSet }: {
  activation: WornRecallPower;
  used: number;
  onUse: (spellKey: string) => void;
  onSet: (used: number) => void;
}) {
  const [picked, setPicked] = useState('');
  const { spells, perDay } = activation;
  const spell = spells.find((s) => s.id === picked) ?? spells[0];
  const left = perDay - used;
  const severalClasses = new Set(spells.map((s) => s.classId)).size > 1;
  const severalLevels = new Set(spells.map((s) => s.level)).size > 1;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
      <PoolTrack used={used} max={perDay} unit="per day" onSet={onSet} onAdjust={(d) => onSet(used + d)} />
      {left > 0 && (spell ? (
        <select className="input" style={{ width: 'auto', maxWidth: '100%', fontSize: 11.5, padding: '3px 6px' }} aria-label="Spell to recall"
          value={spell.id} onChange={(e) => setPicked(e.target.value)}>
          {spells.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}{severalLevels ? ` (level ${s.level})` : ''}{s.slot === 'bonus' ? ' — bonus slot' : ''}{severalClasses ? ` — ${s.className}` : ''}
            </option>
          ))}
        </select>
      ) : <span className="text-muted" style={{ fontSize: 11.5 }}>no spell to recall yet: it works on one you prepared and have marked as cast today</span>)}
      <button className="btn btn-secondary" style={{ fontSize: 11 }} disabled={left <= 0 || !spell}
        title={left <= 0 ? 'No uses left today — Rest restores it' : spell ? `Prepare ${spell.name} again. Standard action.` : 'Nothing to recall yet'}
        onClick={() => { if (spell) onUse(spell.id); }}>recall</button>
    </div>
  );
}

/** The controls for a worn item that casts a spell. Boots of speed run on a daily allowance of
 *  rounds, so theirs is a switch; bracers of falcon's aim are used once and run out; and a scabbard
 *  of keen edges also asks which blade is in it. */
function WornSpellUse({ activation, used, onUse, onStop, onSet }: {
  activation: WornSpellPower;
  used: number;
  onUse: (weaponId?: string) => void;
  onStop: (timerId: string) => void;
  onSet: (used: number) => void;
}) {
  const [picked, setPicked] = useState('');
  const { perDay, duration, runningId, spellName, action, weapons } = activation;
  const left = perDay - used;
  const weapon = weapons?.find((w) => w.id === picked && w.gains) ?? weapons?.find((w) => w.gains);
  const stuck = weapons && !weapon;
  const lasts = duration.unit === 'uses' ? `for ${durationLabel(duration.rounds)}.`
    : 'until you stop it. Each round that ends uses one of the day’s rounds.';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
      <PoolTrack used={used} max={perDay} unit={duration.unit === 'uses' ? 'per day' : 'rounds per day'} onSet={onSet} onAdjust={(d) => onSet(used + d)} />
      {runningId ? (
        <button className="btn btn-secondary" style={{ fontSize: 11 }} title="Switch it off and keep the rounds you have left. The round you started in always counts."
          onClick={() => onStop(runningId)}>stop</button>
      ) : (
        <>
          {weapons && (weapons.length ? (
            <select className="input" style={{ width: 'auto', maxWidth: '100%', fontSize: 11.5, padding: '3px 6px' }} aria-label="Blade in the scabbard"
              value={weapon?.id ?? ''} onChange={(e) => setPicked(e.target.value)}>
              {!weapon && <option value="">no blade would gain</option>}
              {weapons.map((w) => <option key={w.id} value={w.id} disabled={!w.gains}>{w.name}{w.gains ? '' : ' — no gain'}</option>)}
            </select>
          ) : <span className="text-muted" style={{ fontSize: 11.5 }}>no knife, dagger or sword to put in it</span>)}
          <button className="btn btn-secondary" style={{ fontSize: 11 }} disabled={left <= 0 || stuck}
            title={left <= 0 ? 'Nothing left today — Rest restores it' : stuck ? 'Nothing of yours would gain from it' : `${spellName}${weapon ? ` on ${weapon.name}` : ''}, ${lasts}`}
            onClick={() => onUse(weapon?.id)}>use</button>
        </>
      )}
      <span className="text-muted" style={{ fontSize: 11.5 }}>{runningId ? `${spellName.toLowerCase()} is on` : `${action} action`}</span>
    </div>
  );
}

/** The controls for a scabbard of vigor: the weapon being drawn, the bonus to give it, and the
 *  button that spends the use. A bonus the weapon's own enhancement already matches is offered but
 *  disabled, since using it would waste the day's use. */
function WornWeaponUse({ activation, used, onUse, onSet }: {
  activation: WornWeaponPower;
  used: number;
  onUse: (weaponId: string, bonus: number) => void;
  onSet: (used: number) => void;
}) {
  const [weaponId, setWeaponId] = useState('');
  const [bonus, setBonus] = useState(0);
  // Both picks fall back to the first that works, so a weapon sold or enchanted since never leaves
  // the button pointing at something it cannot do.
  const weapon = activation.weapons.find((w) => w.id === weaponId) ?? activation.weapons[0];
  const usable = weapon?.choices.filter((c) => c.gains) ?? [];
  const choice = usable.find((c) => c.bonus === bonus) ?? usable[0];
  const left = activation.perDay - used;
  const why = left <= 0 ? 'No uses left today — Rest restores it'
    : !weapon ? 'You have no melee weapon to draw'
      : !choice ? `${weapon.name} already has a bonus at least this high`
        : `Draw ${weapon.name} with ${fmtMod(choice.bonus)} on attack and damage for ${durationLabel(choice.rounds)}. The draw itself still costs its usual action.`;
  const field = { width: 'auto', maxWidth: '100%', fontSize: 11.5, padding: '3px 6px' };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
      <PoolTrack used={used} max={activation.perDay} unit="per day" onSet={onSet} onAdjust={(d) => onSet(used + d)} />
      {weapon ? (
        <>
          <select className="input" style={field} aria-label="Weapon to draw" value={weapon.id} onChange={(e) => setWeaponId(e.target.value)}>
            {activation.weapons.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
          <select className="input" style={field} aria-label="Bonus and duration" value={choice?.bonus ?? ''} onChange={(e) => setBonus(Number(e.target.value))}>
            {!choice && <option value="">no bonus would help</option>}
            {weapon.choices.map((c) => (
              <option key={c.bonus} value={c.bonus} disabled={!c.gains}>
                {fmtMod(c.bonus)} for {c.rounds} round{c.rounds === 1 ? '' : 's'}{c.gains ? '' : ' — no gain'}
              </option>
            ))}
          </select>
        </>
      ) : <span className="text-muted" style={{ fontSize: 11.5 }}>no melee weapon to draw</span>}
      <button className="btn btn-secondary" style={{ fontSize: 11 }} disabled={left <= 0 || !choice} title={why}
        onClick={() => { if (weapon && choice) onUse(weapon.id, choice.bonus); }}>use</button>
    </div>
  );
}

/** A declared combat option (Power Attack, two-weapon fighting): a pressed-in toggle whose
 *  state is part of play, not the build. Disabled when the character can't take the option. */
/** A small die button. Rolling sits inside a row that opens a breakdown card on click, so the
 *  event has to stop there — otherwise every roll also pops a tooltip over the log. */
/** Spontaneous casters apply metamagic at cast time: pick a known spell, toggle the metamagic feats
 *  you own, and spend a slot of the raised effective level (blocked when it exceeds your max level
 *  or no such slot is free). */
function MetamagicSpontaneousTool({ block, ownedMeta, alignment, usedAt, spend, rollDamageFor, dmgModsFrom, castRunning, saveDc }: {
  block: CastingBlock;
  ownedMeta: MetamagicDef[];
  alignment: Alignment | null;
  usedAt: (level: number) => number;
  spend: (level: number) => void;
  rollDamageFor: (source: string, formula: string, meta: MetamagicDamageMods) => void;
  dmgModsFrom: (metaIds: readonly string[]) => MetamagicDamageMods;
  /** Starts the spell's running effect, with the metamagic this cast applied. */
  castRunning: (spellId: string, param?: string, metaIds?: readonly string[]) => void;
  saveDc: (sp: (typeof SPELLS)[number], dcLevel: number) => number | null;
}) {
  const [spellId, setSpellId] = useState('');
  const [applied, setApplied] = useState<string[]>([]);
  const [heightenTo, setHeightenTo] = useState<number | ''>('');
  const list = block.list;
  const slots = block.slots ?? [];
  const maxLevel = slots.reduce((m, n, l) => (n > 0 ? l : m), 0);
  const options = list
    ? SPELLS.filter((s) => castableBy(s, list, block.classId) && spellLevelOn(s, list) >= 1 && spellLevelOn(s, list) <= maxLevel)
        .slice().sort((a, b) => spellLevelOn(a, list) - spellLevelOn(b, list) || a.name.localeCompare(b.name))
    : [];
  const sp = spellId ? spellById.get(spellId) : undefined;
  const base = sp && list ? spellLevelOn(sp, list) : null;
  const heightenOn = applied.includes('heighten-spell');
  const heightenTarget = heightenOn && heightenTo !== '' ? Number(heightenTo) : undefined;
  const eff = base != null ? effectiveSpellLevel(base, applied, heightenTarget) : null;
  const overCap = eff != null && eff > maxLevel;
  const noSlot = eff != null && !overCap && usedAt(eff) >= (slots[eff] ?? 0);
  const canCast = eff != null && eff >= 1 && !overCap && !noSlot && !block.opposedSpells?.[spellId];
  const toggle = (mid: string) => setApplied((a) => (a.includes(mid) ? a.filter((x) => x !== mid) : [...a, mid]));
  // The metamagic payoff for this cast: Empower/Maximize on the damage roll, and the save DC that
  // Heighten (and only Heighten) raises.
  const dmgMods = dmgModsFrom(applied);
  const dmg = sp ? spellDamageAt(sp, block.casterLevel) : null;
  const dc = sp && base != null ? saveDc(sp, dcSpellLevel(base, applied, heightenTarget)) : null;
  return (
    <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--color-divider)' }}>
      <div className="micro" style={{ marginBottom: 6 }}>Cast with metamagic</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <select className="input" style={{ padding: '4px 6px', fontSize: 12, minWidth: 160 }} value={spellId} onChange={(e) => setSpellId(e.target.value)}>
          <option value="">— pick a spell —</option>
          {options.map((s) => <option key={s.id} value={s.id} disabled={!!block.opposedSpells?.[s.id]}>{s.name} (L{spellLevelOn(s, list!)}){opposedTag(block, s.id)}</option>)}
        </select>
        {ownedMeta.map((m) => {
          const on = applied.includes(m.id);
          return (
            <button key={m.id} title={`${m.name} Spell — ${m.desc}${m.levelAdj ? ` (+${m.levelAdj})` : ''}`} onClick={() => toggle(m.id)}
              style={{ fontSize: 10.5, padding: '2px 8px', borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
                border: `1px solid ${on ? 'var(--color-accent)' : 'var(--color-divider)'}`,
                background: on ? 'var(--color-accent)' : 'transparent', color: on ? '#fff' : 'var(--color-neutral-400)' }}>
              {m.name}
            </button>
          );
        })}
        {heightenOn && (
          <label style={{ fontSize: 11, color: 'var(--color-neutral-400)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            to L<input type="number" className="input" min={base ?? 1} max={maxLevel} value={heightenTo}
              onChange={(e) => setHeightenTo(e.target.value === '' ? '' : Number(e.target.value))} style={{ width: 44, padding: '2px 4px', fontSize: 11 }} />
          </label>
        )}
        {eff != null && (
          <span style={{ fontSize: 11.5, color: overCap || noSlot ? 'var(--warn)' : 'var(--color-neutral-400)' }}>
            → {overCap ? `L${eff} exceeds your max (L${maxLevel})` : `spends a level-${eff} slot${noSlot ? ' (none left)' : ''}`}
          </span>
        )}
        {dc != null && (
          <span style={{ fontSize: 11.5, color: 'var(--color-neutral-400)' }} title="10 + casting ability + effective spell level (Heighten only) + Spell Focus">
            save DC {dc}
          </span>
        )}
        {dmg && (
          <RollButton label={`${dmg.formula}${dmgMods.maximize ? ' ✦' : dmgMods.empower ? ' ½+' : ''}`}
            title={`Roll ${dmg.formula} ${dmg.label}${dmg.note ? ` — ${dmg.note}` : ''}${dmgMods.maximize ? ' — maximized' : ''}${dmgMods.empower ? ' — empowered (+half)' : ''}`}
            onRoll={() => rollDamageFor(`${sp!.name} ${dmg.label}${dmg.note ? ` (${dmg.note})` : ''}`, dmg.formula, dmgMods)} />
        )}
        <button className="btn btn-secondary" style={{ fontSize: 11.5 }} disabled={!canCast}
          onClick={() => {
            if (eff == null) return;
            spend(eff);
            // A buff cast here is still a buff: start its running effect, with this cast's
            // metamagic, rather than spending the slot and leaving nothing on the clock.
            if (sp && (sp.buff || sp.attacker)) castRunning(sp.id, undefined, applied);
          }}>
          Spend slot
        </button>
      </div>
      {sp && <SpellBlurb sp={sp} kicker="Spell" level={base} />}
      {sp && <AlignmentAtCast sp={sp} block={block} alignment={alignment} indent={2} />}
    </div>
  );
}

/** What follows an opposed spell's name in a dropdown, where it is listed but cannot be picked: left
 *  out, it would look like a spell the app does not have. */
const opposedTag = (block: CastingBlock, spellId: string): string => {
  const o = block.opposedSpells?.[spellId];
  return o ? ` (${o.alignment}: opposed)` : '';
};

/** For one that is in a slot already, prepared before the alignment or the deity changed. */
function OpposedNote({ opposed, indent = 2 }: { opposed: OpposedSpell; indent?: number }) {
  return <div style={{ paddingLeft: indent, marginTop: 3 }}><span className="warn-tag">⚠ You can’t cast this: {opposed.why}</span></div>;
}

/** The description that follows a spell wherever it is chosen from a dropdown: its one-line
 *  summary and stat line, with the full rules text a hover (or tap) away. */
function SpellBlurb({ sp, kicker, level, indent = 2 }: {
  sp: SpellDef;
  kicker: string;
  level?: number | null;
  indent?: number;
}) {
  const tip = useTip();
  const open = tip.card(spellCard(sp, kicker, level != null ? spellLevelLabel(level) : undefined));
  return (
    <div onMouseEnter={open} onMouseLeave={tip.leave} onClick={open}
      style={{ fontSize: 11, lineHeight: 1.45, color: 'var(--color-neutral-400)', paddingLeft: indent, marginTop: 3, cursor: 'pointer' }}>
      {sp.summary}
      <span className="text-muted"> · {spellStatLine(sp)} · </span>
      <span className="term">full text</span>
    </div>
  );
}

/** The encounter bar's initiative number, made inspectable — the one place initiative is read
 *  during play, and until now the one place it could not say where it came from. `aside` carries
 *  the arithmetic inline once there is a roll behind the total. */
function InitReadout({ open, text, aside }: { open: (e: React.MouseEvent) => void; text: string; aside: string | null }) {
  const tip = useTip();
  return (
    <button className="inspect" style={{ fontSize: 12 }} onMouseEnter={open} onMouseLeave={tip.leave} onClick={open}>
      {text}
      {aside && <span className="text-muted" style={{ marginLeft: 6 }}>({aside})</span>}
    </button>
  );
}

function RollButton({ label, title, onRoll }: { label: string; title: string; onRoll: () => void }) {
  return (
    <button className="btn btn-ghost" title={title}
      onClick={(e) => { e.stopPropagation(); onRoll(); }}
      onMouseEnter={(e) => e.stopPropagation()}
      style={{
        fontSize: 11, padding: '2px 8px', borderRadius: 999, flex: 'none',
        border: '1px solid rgba(233,233,237,.14)', color: 'var(--color-neutral-400)',
      }}>
      🎲 {label}
    </button>
  );
}

function OptionToggle({ label, on, disabled, title, onClick }: {
  label: string; on: boolean; disabled: boolean; title: string; onClick: () => void;
}) {
  return (
    <button className="btn btn-ghost" title={title} disabled={disabled} onClick={onClick}
      style={{
        fontSize: 11, padding: '3px 9px', borderRadius: 999,
        opacity: disabled ? 0.4 : 1,
        cursor: disabled ? 'not-allowed' : 'pointer',
        background: on ? 'var(--color-accent-300)' : 'transparent',
        color: on ? 'var(--color-bg)' : 'var(--color-neutral-500)',
        border: `1px solid ${on ? 'var(--color-accent-300)' : 'rgba(233,233,237,.14)'}`,
      }}>
      {on ? '● ' : ''}{label}
    </button>
  );
}
