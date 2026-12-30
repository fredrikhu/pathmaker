# Pathmaker — Project Status & Backlog

Snapshot of where the project stands, what was deliberately deferred (and why), and the
phase roadmap. Written so context isn't lost across sessions/compaction. Companion to
[DESIGN.md](DESIGN.md) (architecture) and the HANDOVER docs (UI).

## ▶ Resume here (last session end)

**Current state** — branch `main`, **1,454 tests** passing; run
`npx tsc --noEmit && npx vitest run && npm run build` to confirm.

**Latest — spells opposed to your alignment.** A cleric, druid, hunter, inquisitor or warpriest cannot
cast spells of an alignment opposed to their own or their deity's. Those are the only five classes whose
pages print the rule (`ClassDef.noOpposedSpells`); an oracle, shaman, paladin, ranger or witch is not bound.
- **Data:** `spell-alignments.ts` has the 57 spells that print a chaotic, evil, good or lawful descriptor,
  read off the page of every spell in the catalogue. A new spell with one has to be added there.
- **Rule:** `opposedSpell` in `engine/spell-alignment.ts`. `CastingBlock.opposedSpells` carries the result
  to the play mat, and the builder's spell options come back `legal: false` with the reason.
- **Shown, not hidden:** an opposed spell stays in the lists as "(evil: opposed)" and cannot be picked,
  because a spell left out looks like one the app does not have. One prepared before the alignment or
  deity changed keeps its slot with a warning and cannot be cast; a known one raises an issue. Domain
  slots follow the same rule. A spell an ally casts on you does not.
- **Summon spells** take the alignment of what they bring, so they can be cast but not for an opposed
  creature. `summons.ts` has the printed Summon Monster table (95 creatures); `alignmentAtCast` marks the
  ones this caster cannot bring, and `AlignmentAtCast` shows them under the spell on the play mat and in the
  builder. The starred animals take the caster's alignment, so they are never barred. Planar ally and
  gate can call anything, so they show the limit without a list. Nature's ally always has its caster's
  alignment, and only a deity can be opposed to it. The Adventure Path additions to the table are
  optional and left out.
- **Align weapon** has the alignment the caster gives the weapon, so it states the ones they cannot give.
- **Alignment domains** hold align weapon "(good only)" and summon monster IX "(good spell only)" in
  their own slot, which is applied too (`bonusSlot.onlyAligned`).

**Prior — the rest of *Ultimate Magic*'s cleric spells.** 75 spells, 1st to 9th, which with remove
sickness and interplanetary teleport is every spell the book puts on the cleric list. Each was read off
its own d20pfsrd page and tagged for every class we model that gets it, not only the cleric.
- **Checked from two directions.** The rows come from each spell's own "Level" line; the table in
  `content.test.ts` comes from the 13 class list pages. The two agree on all 77. Spells of the book that no
  cleric gets are still missing.
- **Rolled:** arrow of law, dread bolt, shard of chaos, spear of purity, sands of time, symbol of healing,
  holy and unholy ice, cold ice strike, polar midnight, serenity, terrible remorse, fleshworm infestation.
- **Running effects:** blessing of the mole, ride the waves, circle of clarity, protective penumbra. The
  last two only matter in some circumstances, so they are offered on the roll and never in a total.
- **Only described, though they have numbers:** badger's ferocity (lasts as long as you concentrate, which
  no timer length describes) and bestow grace of the champion (adds the target's own Charisma to saves,
  which `SpellBuffDef.at` is not told).
- **Oracle's vessel** is an oracle spell and not a cleric one, but the three classes share the `divine`
  list. `SpellDef.onlyClass` and `castableBy` keep it out of the cleric's and warpriest's pickers. Filter
  a class's spells with `castableBy`, not with `lists.includes`.
- **Interplanetary teleport** was wrong: it said "same solar system" and V, S. It has no range limit and
  is verbal only.

**Prior — remove sickness, scabbard of keen edges, pearls of power.** Rules and prices read off each
page on d20pfsrd.
- **Remove sickness** was reported as impossible to pick on a warpriest. It was simply not in the
  catalogue: it is from *Ultimate Magic*, and beyond the Core Rulebook only 20 spells had been authored.
  Now on cleric (so warpriest and oracle), druid, hunter and witch at 1st. It runs as a buff: +4 morale on
  saves against disease, nausea and sickened effects. Suppressing a condition you already have is a
  caveat: the chip is switched off by hand.
- **Keen edge** is calculated. `Timer.keenWeapon` doubles one weapon's threat range, once however many
  effects would (keen, Improved Critical, two castings). `AttackLine.keenEdge` says what the spell would
  do for a weapon, and is absent where it cannot be cast (bludgeoning, natural). A two-headed ×3/×4 weapon
  now widens too; `doubleThreatRange` used to leave it alone.
- **Scabbard of keen edges** (16,000 gp, slotless): casts it three times a day for 50 minutes (caster
  level 5th). It offers only the blades it can hold, `SCABBARD_BLADES`: the page says "any knife, dagger,
  sword, or similar weapon up to and including a greatsword".
- **Pearls of power** (1,000 gp × spell level², 1st to 9th, and the 70,000 gp two-spell one): **recall**
  offers the spells marked cast today that the pearl works for, and frees the slot, domain or school bonus
  slot included. With metamagic a spell counts as the level of the slot it needs, per the FAQ. Not offered
  to the arcanist, whose preparation is not used up by casting (only the count of castings is tracked), nor
  to alchemists and investigators, whose extracts are not spells.
- *Still only described:* aspect of the falcon's 19–20/×3 for bows, which `keenWeapon` does not cover
  because it names every bow and crossbow and sets the multiplier too. Tests: `weapon-spells.test.ts`,
  `worn-items.test.ts`.

**Prior — more worn items, and boots of speed you can switch on.** All rules and prices read off each
item's d20pfsrd page.
- **Boots of speed** were description-only. **use** on the play mat starts haste, and it runs until
  **stop** or until the day's 10 rounds are gone. A round is counted when it ends (`Timer.drawsOn`, spent
  in `tick`), so stopping at the start of your turn does not cost that turn; a round stopped in the same
  round it began still counts as one. Stopping partway through a later round does not charge for that
  round; the pips correct it by hand (`setWornUses`, which moves the time left with them).
- **Bracers of falcon's aim** (4,000 gp, wrists): *aspect of the falcon* for 1 minute, once a day. The
  bows' 19–20/×3 is still a caveat, not a number, as it is for the spell.
- **Belt of physical perfection, headband of mental superiority** (16,000 / 64,000 / 144,000 gp) and
  **headband of mental prowess** (10,000 / 40,000 / 90,000 gp, one item per ability pair), from the
  generator the belt of physical might uses. The skill ranks an Intelligence headband grants are not
  added, as was already true of the headband of vast intelligence; the new ones say so.
- **Luckstone** (20,000 gp, slotless): +1 luck on saves, skills and initiative, which is a Dexterity
  check.
- **Two rules fixes these needed.** The same spell running twice now counts once, the stronger casting
  of each bonus ("Multiple haste effects don't stack"); two hastes used to add +2 to attack and AC. And
  haste's +30 ft is an enhancement bonus, as the spell says, so it no longer adds to longstrider or
  expeditious retreat.
- Tests: `worn-items.test.ts`, and "worn magic items" in `resolve.test.ts`.

**Prior — magic weapon and greater magic weapon are calculated.** Both were description-only. They now
run like any other buff, on one weapon: +1 for 1 minute per caster level, and +1 per four caster levels
(max +5) for 1 hour per level. They use the scabbard's `Timer.weaponEnhancement`, so the higher of the
spell, the scabbard and the weapon's own bonus applies.
- **The weapon is chosen when casting,** in both the "Cast a spell" and "Buff an ally cast on you"
  pickers. `castChoice` in `buffs.ts` now answers what a buff asks for, a fixed list (resist energy) or
  the character's weapons, and marks the ones that would not gain.
- **The cast buttons on prepared slots do not ask.** They take the first weapon that would gain, main
  hand first, and start nothing if none would. The running effect has a weapon list to correct the
  target (`moveWeaponBuff`); a scabbard's bonus cannot be moved, being on the weapon that was drawn.
- **Unarmed strikes:** a monk's or brawler's counts as a weapon (checked on both class pages), nobody
  else's does. `AttackLine.ownEnhancement` is present on exactly the lines that count.
- *Left out:* *magic fang* and *greater magic fang* are still description-only. Greater magic weapon on
  50 projectiles is cast by picking the weapon that fires them; the arrows are not counted. *Weapon of
  Awe* still adds to every weapon, as its caveat says. Tests: `weapon-spells.test.ts`.

**Prior — the scabbard of vigor's use button.** The scabbard (1,800 gp, slotless) has controls on the
play mat's Worn magic items panel: pick the weapon being drawn and the bonus (+4 for 1 round, +3 for 3,
+2 for 5, +1 for 10), and **use** spends the day's use and starts the timer (`activateWornItem` in
`worn-items.ts`). While it runs the bonus is on every line of that weapon, thrown and flurry included,
and on no other weapon.
- **The content is data:** `WondrousItemDef.activation` holds the uses per day and the bonus/duration
  table. The engine turns it into `sheet.worn[].activation` (`wornBlock` in `resolve.ts`).
- **A bonus on one weapon** is a new timer field, `Timer.weaponEnhancement`. It is an enhancement
  bonus, so it competes with the weapon's own enhancement or masterwork bonus and the higher applies,
  judged for attack and damage apart: +1 on a masterwork sword improves only the damage. A bonus the
  weapon already matches is disabled, so the day's use cannot be wasted on it.
- **Uses** are kept in `play.usedPools` per scabbard (`worn:scabbard-of-vigor:0`), like a spell-like
  ability's, so Rest restores them and two scabbards are tracked apart.
- *Left out:* it does not spend an action, since the rules make it part of the draw (the Draw / sheathe
  button covers that). Every melee weapon is offered, because the rules do not say what fits a
  scabbard. Tests: `worn-items.test.ts`.

**Prior — warpriest blessings on the play mat.** A warpriest's chosen blessings now have their own
panel on the play mat, after Resources. It shows each blessing's minor and major power, each with a
**use** button that spends from one shared daily pool. The engine builds a `sheet.blessings` block
(`gatherBlessings` in `resolve.ts`, `BlessingsBlock` in `types.ts`):
- **Uses per day:** 3 + ½ warpriest level, shared by every blessing and both of its powers (13 at
  20th). **Save DC:** 10 + ½ warpriest level + Wis. **Major powers** open at 10th; before that they
  show dimmed with "at level 10". All three count warpriest levels only, so fighter 4 / warpriest 6
  has 6 uses, DC 15 with Wis 14, and no major powers.
- **The pool is a normal `sheet.pools` entry** (`blessings`), so Rest restores it and the playstyle
  brief mentions it (a new `POOL_TEXT.blessings` line). The Resources panel leaves it out because the
  Blessings panel draws it. The pip/stepper track is now one `PoolTrack` component used by both.
- **Read off the effective class's blessing pick:** a Divine Commander has no block even with a stale
  pick, and a Forgepriest's one-blessing pick caps a stale second one. A blessing the deity does not
  grant still shows; the builder already warns about it. No block, and no pool, until a blessing is
  picked.
- *Left out:* action types and durations per power (the catalogue has neither), so **use** spends a
  use but does not spend an action or start a timer. Tests: `warpriest-blessings.test.ts`.
- **Checked against d20pfsrd** (the warpriest page, read directly): the uses per day, the save DC,
  the minor power at 1st and major at 10th, warpriest levels only, the Forgepriest's single blessing
  and the Divine Commander's Mount replacing blessings all hold as built. The base class stops at 13
  uses; only the alternative capstone Hammer of God (PPC, not carried here) and the dwarf/elf
  warpriest favored-class bonuses go past it, and Aspect of War's free minute at 20th is not
  modelled.
- **The blessing catalogue was audited power by power at the same visit**, since the panel now puts
  that text in front of a player at the table. 17 of the 37 entries were rewritten in `deities.ts`:
  Destruction's Heart of Carnage gave the *foe* the crit bonus that belongs to an ally; the aligned
  Battle Companion summons read as any chaotic/evil/good/lawful creature, not an outsider of that
  alignment or an animal with the matching template; Curse, Darkness, Repose and Scalykind dropped
  the save that makes them conditional; and Animal, Artifice, Community, Godfist, Liberation,
  Madness, Nobility, Scalykind and Trickery misstated a target, reach, die size or duration. The
  audited facts are asserted in `content.test.ts`, not left to prose.
- **A second pass over the same page caught what the lines dropped rather than misstated**, and four
  more outright errors with it: Battle Lust (War) buffs a touched ally, not your own attacks;
  Strength of Will ignores only the *movement* penalties of medium/heavy armor and loads; Hand of the
  Acolyte (Magic) uses Wis *in place of* Dex on a thrown-weapon attack; and Fight as One (Community)
  runs for a minute, with only its +4 crit bonus expiring at your next turn — that last one a line the
  first pass had introduced. Every line now carries its level scaling (Protection +1/+2/+3, its aura
  10→20 at 15th, Earth DR to 5/— at 18th, the five summon powers climbing a spell level per 2 levels
  past 10th), its action where that is not the standard action a blessing defaults to, the options
  that spend extra blessing uses (Sun for both weapon properties, Travel for distance and
  passengers), and the minimums and save types that were left to guesswork. `BlessingDef` in
  `model.ts` now records the standard-action default so a future line does not have to repeat it.
  A follow-up added the page’s non-stacking notes, since a power that duplicates what its target
  already has grants nothing and the use is still gone: the alignment and energy strikes on a weapon
  that already carries the matching property, Powerful Healer on an empowered cure, Armor of Earth
  against other DR, and the illusory double on a real *mirror image*. With them came the two limits
  that waste a use the same way — one retributive curse per creature, and Animal Fury replacing an
  ally’s own claws and bite. Only flavour (glow colours, bonus-type labels) is left out now.

**Prior — thrown-only weapons add Strength to damage.** The dart, javelin, shuriken and bola
(`hands: 'ranged'`, no melee mode) were getting the projectile rule of no Str to damage. In PF1 a
thrown weapon adds Str to damage; bows and crossbows do not, composite bows and slings excepted. They
now carry a new `WeaponDef.thrown` flag (`src/content/model.ts`), which the attack builder treats as
it does a melee weapon's thrown line: full Str (a Str penalty in full), ½× from the off hand, never
1½×, and the five-increment range cap (javelin: 150 ft). The flurry line with a shuriken adds full
Str, so the open bug noted in the entry below is fixed. A Str 14 character's javelin reads `1d6+2` and
dart `1d4+2`; the crossbow and longbow still add nothing. The catalogue has no net or other thrown-only
weapon. Tests: the "thrown weapons" block in `resolve.test.ts`, the shuriken flurry test in
`unarmed-strike.test.ts`, and a catalogue check in `content.test.ts`.

**Prior — flurry with monk weapons.** Every weapon line for a weapon with the monk quality
(`WeaponDef.monk`: kama, nunchaku, quarterstaff, sai, shuriken, siangham) gets a flurry line beside
it, as the unarmed strike does. The flurry now belongs to the class, not the unarmed line
(`classFlurry`). That way an Exemplar brawler, who has no unarmed strike, still flurries with a
quarterstaff. The flurry line is built by the same builder in an `asFlurry` mode:
- **Full Str to every hit,** whichever hand holds it. A two-handed quarterstaff gets ×1, not 1½×,
  and an off-hand kama ×1, not ½× ("whether the attacks are made with an off-hand or with a weapon
  wielded in both hands"). Power Attack uses its one-handed rate in a flurry.
- **No two-weapon penalties:** a flurry is its own full attack, so the two-weapon toggle leaves the
  flurry lines alone.
- **Shuriken** flurries off the ranged bonus. At the time it added no Str, because thrown-only
  weapons got no Str to damage anywhere on the sheet; fixed in the Latest entry above.
- *Left out:* close-group weapons for the brawler's flurry (the catalogue has no fighter weapon
  groups), and flurrying with a mix of weapons in one sequence (each weapon's line shows the whole
  flurry with that weapon). Tests: the "monk weapons" block in `unarmed-strike.test.ts`.

**Prior — flurry of blows on the unarmed strike.** A monk or brawler who can flurry gets a second
unarmed line, `mode: 'flurry'`, named "Unarmed strike (flurry of blows)" or "(brawler's flurry)".
It has the same damage, since both flurries add full Str to every hit. Its bonuses come from
`flurryBonuses`: the iteratives from the flurry's BAB, with the first one doubled (the first two at
8th, three at 15th), and −2 on all of them. The breakdown shows "Monk level as BAB" and the −2.
- **Monk** (Core Rulebook, as errata'd): his monk levels count in full as BAB for the flurry, and
  other classes' BAB adds on. Fighter 2 / monk 4 flurries from +6, not +5. Checked against the
  printed table at levels 1–4, 6, 7, 8, 11, 15, 16 and 20. **Lost in armor, with a shield, or under a
  medium or heavy load** (`monkFlurryBar`): the line is dropped and the plain line says why.
  Master of Many Styles, Zen Archer and Sensei replace flurry, so they get no flurry line.
  The Martial Artist keeps it.
- **Brawler** (Advanced Class Guide): from 2nd, the same extra attacks and −2 at her normal (full)
  BAB, as Two-Weapon Fighting, then Improved at 8th and Greater at 15th. No armor limit.
- **Both:** the one giving more attacks counts, then the higher bonus. They never combine.
- *Left out:* flurrying with close weapons (see above for monk weapons), Zen Archer's bow flurry, ki's extra attack, and maneuvers in place of flurry attacks. Tests: the flurry block
  in `unarmed-strike.test.ts`.

**Prior — an unarmed strike line on the sheet.** `unarmedStrike` in `resolve.ts` builds a stand-in
weapon (`UNARMED_STRIKE_ID`: light, simple, ×2, bludgeoning). It goes through the same per-weapon
builder as a longsword, so Weapon Focus / Specialization / Improved Critical *(unarmed strike)*,
Power Attack, Weapon Finesse and weapon-damage buffs all apply. It always counts as proficient. The
line, `slot: 'unarmed'`, shows only when there is a reason for it: a class unarmed strike (monk,
brawler), Improved Unarmed Strike, or a weapon feat that names unarmed strike. A wizard's sheet stays
free of a 1d3 nonlethal line.
- **Damage:** 1d3 (Small 1d2) for anyone. A monk or brawler uses the class table: Medium 1d6 / 1d8 /
  1d10 / 2d6 / 2d8 / 2d10 at 1 / 4 / 8 / 12 / 16 / 20, and the printed Small column 1d4 … 2d8, not a
  generic step-down. A monk/brawler multiclass uses the higher class level, not the sum (unsettled).
- **Lethal or not:** with the class feature or Improved Unarmed Strike, the line notes lethal damage
  and no attack of opportunity. Without them it notes nonlethal (−4 for lethal) and provoking.
- **Brawler fix:** the brawler's Unarmed Strike feature said it grants Improved Unarmed Strike, but
  nothing granted it. It now rides the feature (`grantsFeat`), so the Exemplar, whose Call to Arms
  replaces that feature, correctly has neither the feat nor the line.
- *Left out:* the amulet of mighty fists and other enhancement of unarmed strikes, two-weapon fighting with unarmed strikes, and the brawler's
  Close Weapon Mastery. Tests: `unarmed-strike.test.ts`.

**Prior — brawler, magus, kensai and Martial Artist levels count as fighter (and monk) levels
for feats, in every slot.** The class-feature version of the warpriest change below. A feature
carrying `countsAsClassLevels` (content, `ClassFeatureDef`) substitutes levels while the character
has it, so an archetype that replaces it takes it away (Staff Magus). The rules, checked against the
book text (AoN and d20pfsrd are blocked from the build sessions, so through search snippets of them):

| Feature | Counts as | Amount | Real fighter levels | Limit |
|---|---|---|---|---|
| Brawler, Martial Training (1st) | fighter **and** monk | brawler level | higher, not sum (text is silent) | none |
| Magus, Fighter Training (10th) | fighter | ½ magus level, rounded down | **stack** ("these levels stack") | none |
| Kensai, Fighter Training (7th) | fighter | magus level − 3 | **stack** | feats with the chosen weapon |
| Martial Artist, Martial Arts Master (4th) | fighter | monk level | higher, not sum (text is silent) | feats applied to unarmed strikes or monk weapons |

The magus description was right ("half"), and now says the levels stack. The − 3 belongs to the
kensai. A kensai keeps the base Fighter Training at 10th, since his replaces knowledge pool, so from
10th he has both: ½ level for any weapon, level − 3 for the chosen one. Two substitutions for the
same class never add to each other, since neither is a real fighter level, so the best one counts.

*Where:* `qualifyingLevels` / `classLevelsForFeats` in `resolve.ts` feed `predCtxAt` and the main
`predCtx`, so every slot's options and prerequisite issues see them. The warpriest slot variant
applies on top of that. `featQualifyingClassLevels(doc)` exposes the result for tests.

*The weapon limits are checked where they can be.* Weapon-limited substitutions stay out of the base
context. A feat they alone open is offered with a caution ("Qualifies only through Martial Arts
Master, which counts only for feats applied to unarmed strikes and monk weapons"). Once chosen:
- a feat that names its weapon (`feat-params`, the Weapon Focus chain) is checked outright. A
  covered weapon raises nothing, any other is an **error**, and no weapon picked yet is a warning.
- a feat that names no weapon (Disruptive, Penetrating Strike, Greater Shield Focus) is **allowed
  with a warning** to check it with the GM, not passed silently and not refused. The rules don't say
  how these apply, and the forums split on it.

To make that work: **Weapon Specialization and Greater Weapon Specialization now take a weapon
param.** They had none, so the UI never offered a picker and their +2 damage reached no attack line.
The engine already read a param from `feat-params` if one was there. **Weapon Focus and its chain
can name "Unarmed strike"** (`UNARMED_STRIKE_ID`, no catalogue weapon). Its bonuses land on the
unarmed strike line (see above). **The kensai's Weapon Focus is
a real granted feat** (`grantsFeat`, param key `granted-source:kensai-weapon-focus`). Its weapon is
the chosen weapon. **`WeaponDef.monk`** marks the monk-quality weapons in the catalogue: kama,
nunchaku, quarterstaff, sai, shuriken and siangham. Tests: `class-levels-for-feats.test.ts`.

*Deliberately left out:*
- the brawler counting as a monk for feats and items that work differently by class (Stunning Fist
  uses, monk's robe). The catalogue has no feat with a monk-level prerequisite, so the monk half of
  Martial Training changes nothing yet, though the context carries it.
- the kensai's "forfeits the benefit of such feats with other weapons". That is enforced at
  qualification only. A feat that names no weapon still applies everywhere on the sheet.
- the kensai's chosen weapon is any Weapon Focus weapon, not limited to martial or exotic melee.
- Weapon Specialization does not check that you have Weapon Focus *in the same weapon*. That was
  already true for all of the chain.

**Prior — warpriest bonus feats count warpriest levels as fighter levels, and are combat-only.**
The rule: for the bonus combat feats a warpriest gains at 3rd level and every 3 levels after,
warpriest levels count as fighter levels when qualifying. That is how a warpriest reaches Weapon
Specialization (fighter 4) in the 6th-level slot. The engine had nothing for it, because every feat
slot shared one prerequisite context, so fighter-only feats were closed to a warpriest everywhere.
The slots were also missing `combatOnly`, so Iron Will and the like were wrongly on offer in them.

`BonusFeatsDef.levelsCountAs` (content) names the class whose levels this class's levels stand in
for, *in its own bonus slots only*. `featSlots` carries it onto each slot, and the feat options and
the prerequisite issues judge that slot against a variant of its level's context
(`withLevelsCountingAs`). General feat slots and other classes' slots are untouched. **Higher, not
sum:** a fighter 2 / warpriest 3 is fighter level 3 in the warpriest slot, not 5. Whether real
fighter levels add on is not settled by the rules (forum readings split, no FAQ), and the higher
is the reading no table objects to; the comment on `levelsCountAs` says so. Tests:
`warpriest-feats.test.ts`.

The every-slot versions (brawler, magus, kensai, Martial Artist) are now modelled; see above.

**Prior — exported characters are checked on import, and exported clean.** An imported file is
validated before it is saved (`storage/transfer.ts`). A non-character used to be stored as-is and
break the roster on every load, since the roster resolves each doc to draw its card. Exports leave
out `play`, so the receiver gets the build at full health and fully rested, not mid-session.

**Prior — a magic shield's enhancement bonus was being swallowed by the armour's.** Reported from
play ("a +1 shield gives no AC"), and true: both enhancements were pushed as `'enhancement'`-typed
contributions to `ac`, so they were **highest-wins against each other** and only the larger one ever
landed. A +1 shield over +1 armour added nothing; a +3 shield over +1 armour added 3 instead of 4.
In the rules they are bonuses to two different things — an enhancement bonus on armour improves its
*armour* bonus, a shield's improves its *shield* bonus — so both apply.

The fix folds each item's enhancement **into that item's own AC line** (`+1 Full plate (armor)` is
one contribution worth 10), which is what the Shield Focus note beside it had been doing for years
and for the same stated reason. That also keeps mage armor and bracers of armor correctly
*non*-stacking with worn armour, all three being `'armor'`-typed — pinned by a test that first
checks mage armor is worth its full +4 on an unarmoured character, so it cannot pass by applying
nothing. Masterwork is deliberately not named on an AC line: it changes the check penalty, never
the AC.

Folding fixed the **printed sheet** at the same time. Its AC-items table filters for
`armor`/`shield`/`natural-armor`/`deflection` lines, so the separate `enhancement` lines had been
dropped from it entirely and its TOTALS column undercounted (+12 where the sheet's own AC box said
26). The enhancement now rides inside a row the table already keeps. Two follow-ons there: the
row-to-item match became `includes` rather than `startsWith`, since a magic item's line no longer
*begins* with the item's name, and the CHECK PENALTY column now prints the penalty the character
actually takes (a +1 full plate checks at −5, not −6) instead of the catalogue's base figure.

Two other things the same report raised turned out not to be bugs, recorded so they are not
re-investigated: **a shield's check penalty does reach the sheet** — Climb on a fighter in full
plate with a heavy steel shield reads "Armor check penalty (Full plate, Heavy steel shield) −6",
naming both — and **a ring of protection and Dodge do belong in CMD**, which they already were:
"a creature can also add any circumstance, deflection, dodge, insight, luck, morale, profane, and
sacred bonuses to AC to its CMD". CMD correctly takes the deflection and dodge bonuses while
leaving the armour and shield bonuses out, and uses the *uncapped* Dex modifier (an armour's max
Dex limits the Dex bonus to AC, and CMD is not AC).

**Prior — armour you are not proficient with now costs you on the attack roll, and the tower shield
is its own proficiency.** `ClassDef.proficiencies.armor` had been dead data since it was authored:
`proficiencyCtx` read only the weapon side, and the armour check penalty reached skills but never an
attack roll, so neither a class's grant nor the four Armor/Shield Proficiency feats changed any
number. (The question that surfaced it: "Shield Proficiency doesn't seem to be applied for
warpriest" — the content was right all along, the engine simply never looked.)

*The rule*: "a character who is wearing armor with which he is not proficient applies its armor check
penalty to attack rolls". Body armour and shield are judged separately and **both** apply — a wizard
in full plate with a heavy steel shield takes −6 and −2, on top of the −4 for a weapon they are not
proficient with either. Three details the implementation is careful about: the figure is the armour's
**own** penalty after any masterwork/magic reduction, not the worse-of figure the skills use; a
**load's** check penalty is not armour and never reaches an attack roll; and a zero-penalty suit
(padded, leather) costs a non-proficient wearer nothing here, which is correct.

*Where it lands*: `armorAttackPenalties` feeds contributions into `stats['attack:melee']` and
`stats['attack:ranged']`, and every weapon and natural-attack line is built from those two — so one
insertion carries the penalty, and its breakdown line, onto every attack the sheet prints.
`proficiencyCtx` gained an `armor: Set<ArmorCategory>` filled from each class's list (unioned across a
multiclass, archetype-effective, so Sacred Fist's lost proficiency bites) and from the proficiency
feats. No cascade is needed: Heavy requires Medium requires Light, so the prerequisite chain already
puts the lighter categories in the set.

*Tower shields* are now their own category rather than plain `'shield'`, because they need their own
proficiency. `ArmorCategory` is one vocabulary shared by `ArmorDef.category` and the class
proficiency tokens, so the two cannot drift. The **fighter alone** carries `'tower-shield'` ("shields
*including* tower shields"); everyone else reaches one through the new **Tower Shield Proficiency**
feat (prerequisite: Shield Proficiency). The feat's "fighters have it as a bonus feat" Special is
modelled as the fighter's class list, not as a granted feat, so the rule lives in one place. The
tower shield's **own** −2 attack penalty for encumbrance also lands now, proficient or not — without
it the split would have had no consequence for the one class it exists for.

*Guards*: the armour lists had drifted unchecked for the same reason the weapon lists once had —
nothing read them, so nothing validated them. A new `armour proficiency data` block pins that every
class and archetype token is a real category, that the catalogue and the proficiency vocabulary are
**the same set** in both directions, that each category has a feat granting it, and that the fighter
is the only class with tower shields. 13 engine tests in a new `armor-proficiency.test.ts`.
Browser-verified: the armoured wizard reads −9 with "Not proficient with Full plate −6 / Not
proficient with Heavy steel shield −2" in the breakdown, the tower-shield fighter +3 with only
"Tower shield (encumbrance) −2", and the full-plate-and-shield warpriest +4 with no penalty at all.

**Prior — a companion is a creature in play: it tracks its own hit points and its own conditions.**
The one thing the companion audit found missing rather than wrong is now built.
`PlayState.companions[slotId]` holds the creature's `{hpDamage, tempHp, nonlethal, conditions}`, and
the card on the play sheet drives both.

*Hit points* run through the same `vitals` rules as the character's — temporary hit points first,
healing that also clears nonlethal damage, and a death threshold at the **companion's** Constitution
score (a wolf with Con 19 dies at −19 whatever its master's Constitution). Rest heals it on **its own
hit dice**: a 10-HD companion recovers 10 hit points a night while its 12th-level druid recovers 12.

*Conditions* are its own — a wolf can be entangled while its druid is not — and
`resolveCompanion` folds them into the block from the same catalogue the character uses: ability
penalties land before any modifier is derived (so a fatigued companion's −2 Strength reaches attack,
damage, CMB and CMD once), then AC/touch/flat-footed/CMD take the AC penalties and the lost Dexterity
bonus, and saves, attack and damage take theirs. The two penalties a stat block cannot show — on skill
checks and on initiative, neither of which it prints — are **named on the card** instead of dropped.
`abilitiesWithEffects` is now shared with the character and carries a rule neither had: "penalties
cannot decrease your ability score to less than 1".

*Durations* work too: a condition on a companion can carry a timer in rounds, minutes or hours.
There is still one clock for the table — the timer joins the character's running effects, labelled
"Entangled (Wolf)" — but `Timer.companionSlot` scopes it, so when it expires the condition clears on
that creature and nowhere else, and a live timer on one creature never holds another's condition
open. (A test caught `rest` quietly dropping a companion's conditions while healing it; a night heals
a companion, it does not clear what someone set by hand.)

*Its turn* is its own as well: `CompanionPlayState.actionsUsed` is spent through the same
`spendAction` the character's mat uses (a move can be paid for by downgrading the standard action; a
full-round action needs both), and `freshBudgets` hands every creature a new turn together — next
round, either end of an encounter, and a rest. The quick buttons are a companion's own short list,
because a wolf casts nothing and draws nothing: attack, full attack, charge, move, withdraw, run,
three of which cost the whole turn. The row appears only in combat, and a staggered or unconscious
creature is *told* it has fewer actions rather than being stopped — the mat tracks, the table decides.

*You can roll for it*, which was the last thing the card could not do: its attacks, their damage, its
saves and its initiative all roll from the card, through the mat's own dice and into the one roll log
— so a wolf's bite lands beside its druid's scimitar, and the target-concealment toggle covers it for
free. The block now prints an `init`, and the creature records the count it is acting on ("acts on 8
(d20 5 +3)"), cleared at both ends of a fight. That initiative also gave **Deafened's −4 somewhere to
land**: the only penalty left unshowable is the −2 on skill checks.

The golden that came with it is the general one: **a condition may not change nothing and say
nothing.** It sweeps every condition in the catalogue over a resolved companion and requires each to
either move a printed number or be named in the note — the guard that would have caught the missing
skill and initiative penalties from first principles.

A fused (Synthesist) eidolon deliberately gets the static card — it *is* the character, whose own
block carries all of this — and so does the builder's Advancement step, where the creature is a
preview rather than in play (verified: no buttons on it at all).

**Prior — the content, the generated text, the view and the engine's own arithmetic have all
been audited against the published rules.** Twenty-four passes, `6729349`..`3cd1e6c`, covering every
catalogue, every rules table, every piece of authored or generated text, the strings the UI
assembles, the formulas the engine computes, the state the play sheet keeps, and the companion stat
block. Twenty-one turned up something to fix and three were already clean; the full table and the
lessons are in the
**Content audit** section below, with a
detailed paragraph per catalogue further down under *Content breadth*. The worst find was the
**magus marked full BAB instead of three-quarters**, which inflated every magus attack, CMB, CMD and
BAB-gated prerequisite — and which survived because **a test asserted it**. Each pass left a golden
behind, so the numbers are now pinned rather than merely checked once.

**Prior — Primalist bloodrager shipped; Wildblooded assessed as a poor fit.** The Primalist (its per-level either/or: keep the bloodline power OR take two rage powers at 4/8/12/16/20) is now expressible via two small reusable engine additions — `ArchetypeDef.conditionalSuppress` (drop a source power at a level only when a per-level choice takes the swap) and `ClassChoiceDef.requiresPerLevel` (a recurring choice's slot appears only at the levels the gate choice selected). 124 archetypes; 836 tests; browser-verified.

**Wildblooded (sorcerer): the one variant with mechanical payoff — Sage — is now shipped; the rest stays deferred as a poor fit.** Sage (wildblooded arcane) casts on Intelligence rather than Charisma, which is expressible via `spellcastingMod.ability` plus fixing the bloodline pick to Arcane (no new mechanism — removing and re-adding the `bloodline` choice re-fires the source injection off the Arcane value). It keeps the Arcane bloodline's powers, spells, class skill, and bonus feats; a level-20 Sage's spell DC comes off Int. The remaining wildbloods stay deferred: Its defining feature is the bloodline *arcana*, which our engine deliberately does not mechanize (base-bloodline arcana is already descriptive). A general mutated-bloodline framework would need mutated→base resolution across three places (powers, spells, class skill) plus per-variant content, for a mechanically near-invisible result. The one variant with real mechanical payoff is **Sage** (Int-based casting, expressible via `spellcastingMod.ability`), but Sage is specifically the *arcane* wildblood and our bloodline is a free player choice, so a faithful Sage needs a small 'archetype fixes a source choice' mechanism first. Left as a targeted future option rather than a low-value framework.

**Prior — Paladin and ranger spell lists authored; the caster gap batch 2 exposed is closed.** Widening SpellList to include 'paladin'/'ranger' had left both classes resolving to almost no spells because nothing carried those lists. Both are now applied like the witch list — PALADIN_LEVELS and RANGER_LEVELS maps parsed from each class's own d20pfsrd page, overlaid to add the list tag and a per-list level override where it differs from the spell's flat level (the overlay loop that was witch-only is now generalised over the three). Nearly every spell already existed; only Heal Mount was new (paladin 3), and Bless Weapon's flat level was corrected 2 → 1. The two lists disagree on shared spells and the overlay gets it right (Cure Light Wounds paladin 1 / ranger 2; Neutralize Poison paladin 4 / ranger 3); the paladin gets only the chaos/evil alignment spells. A content test audits both lists (45 paladin, 51 ranger, levels 1–4, the alignment split). 831 tests; browser-verified a paladin 12 and ranger 12 preparing their level-correct spells.

**Prior — Spell catalogue: the Core Rulebook set is COMPLETE (batch 4, levels 7–9), 566 → 620.** 609 of the 610 distinct CRB spells across the four class lists are now carried; the only omission is Blot, which d20pfsrd's bard table sources to PZO1110 but whose own page credits Goblins of Golarion. 54 spells this batch — the arcane 7–9 capstones, the divine mass/symbol/summon lines, the druid's own, and the tops of the numbered polymorph/summon ladders. The whole-catalogue audit surfaced `elemental-body-ii`, which had fallen between batches 2 (i) and 3 (iii). A content test now asserts coverage is complete but for Blot, so a future gap in the Core set fails the suite. 827 tests; browser-verified a level-20 wizard's 8th and 9th bands.

**Prior — Spell catalogue: CRB completion batch 3 (levels 5–6), 494 → 566 (555 of 610 CRB spells covered; 55 remain at 7–9).** 73 spells, every field verified on the spell's own d20pfsrd page. The whole-catalogue audit test paid off again: the mass stat-buffs inherit their single-target lists, and it caught two transpositions before commit — cat's grace mass is druid not divine, eagle's splendor mass is divine not druid. Eight spells needed `levelByList` (the bard reaches greater scrying/shout, mass charm monster, irresistible dance and project image ahead of the wizard). 824 tests; browser-verified a level-12 wizard's 6th band and a level-12 druid's 5th/6th bands, with the wizard-8 and druid-7 spells correctly absent from the lower bands.

**Prior — Spell catalogue: CRB completion batch 2 (levels 3–4), 438 → 494, and a full list audit.**
57 spells authored at levels 3–4, every field read off the spell's own d20pfsrd page and the per-list
levels off its Level line (eight needed `levelByList`). **Blot was excluded**: d20pfsrd's bard table
lists it as PZO1110 but its own page credits *Goblins of Golarion*, so the Source column can lie — check
the spell's own page before trusting it.

**The batch's real result was the audit, not the 57 spells.** Browser-verifying the bard's 3rd-level
picker showed Prayer and Nondetection, neither of which is a bard spell. Auditing *every* list
membership in the catalogue against the four CRB class lists then found:
- **on a list that does not carry them** — Prayer (bard), Nondetection (bard), Incendiary Cloud (druid),
  Lesser Confusion (arcane), and **Holy Sword**, which sat on `divine` and so appeared on the cleric's
  4th-level list.
- **right list, wrong level** — Flame Strike, Death Ward, Control Water, Major Creation, Magic Mouth,
  Legend Lore.
- **missing a list they belong to** — 15, including Tongues (cleric 4), Animate Dead and Remove Curse
  (wizard 4), Dominate Person (bard 4), True Seeing (wizard 6), and the whole mass-cure line on the druid.

Each was confirmed on the spell's own page before changing. **Two tests had pinned the bugs rather than
the rules** and were corrected — one asserted the druid gets *no* mass cures, when it gets the whole line
one to two levels later. Same lesson as the Continual Flame SLA test: when a test asserts an absence,
check it is asserting a rule and not a gap.

**`SpellList` now includes `'paladin'` and `'ranger'`**, making it a superset of the list a class can
cast from, and the `as C.SpellList` cast in `resolve.ts` that hid the mismatch is gone. This **exposes**
a gap rather than closing it: those two lists are unauthored, so **paladin and ranger casters resolve to
almost no spells** (Bless Weapon and Holy Sword are the only entries). Worth its own batch.

**The audit is now a test** — `src/content/spell-lists.test.ts` over `src/content/crb-spell-lists.ts`, a
committed scrape of the four class list pages (610 spells, `id=<code><level>`). The whole catalogue is
re-checked on every run instead of only the spells a batch happens to touch, so a future authoring
mistake fails the suite rather than waiting to be spotted in a picker.

**821 tests**, tsc + build clean. Browser-verified against the SRD: bard 3rd = 30 spells (exact match),
cleric 3rd = 34 and 4th = 27, druid 3rd = 22 and 4th = 17 — all exact, counting the alignment omnibus
spells as our four split entries.

**127 CRB spells still missing** (we cover 483 of 610). Next batches work up by level: 5–6, then 7–9.

**Prior — The fourth-per-class archetype pass is COMPLETE: 93 → 121 archetypes, every class at four.**
Six batches, 28 archetypes, all d20pfsrd-verified feature by feature. Batch 1 (Core): Fighter Polearm Master,
Rogue Knife Master, Barbarian Armored Hulk, Monk Martial Artist, Bard Magician, Druid Storm Druid. Batch 2:
Wizard Exploiter Wizard, Ranger Freebooter, Sorcerer Seeker. Batch 3 (base): Alchemist Mindchemist, Witch
White-Haired Witch, Cavalier Daring Champion, Magus Staff Magus, Gunslinger Bolt Ace. Batch 4 (hybrid):
Brawler Wild Child, Bloodrager Bloodrider, Slayer Vanguard, Swashbuckler Picaroon. Batch 5: Cleric Divine
Strategist, Oracle Spirit Guide, Investigator Profiler, Inquisitor Abolisher, Hunter Forester. Batch 6:
Paladin Divine Defender, Shifter Rageshaper, Skald Herald of the Horn, Warpriest Forgepriest, Shaman Unsworn
Shaman. **Vampire-hunter stays at 0 by design**; a golden test now asserts the whole invariant.

**Four engine mechanisms were added, all in batches 1–2, and they carried the remaining four batches with no
further engine work** — which is the useful signal about where the model now stands:
- **`ArchetypeDef.alignment`** — `null` lifts the class restriction, an array replaces it (Martial Artist may
  be any alignment; Rageshaper any nonlawful). The merge tests for the key's **presence**, because
  `?? klass.alignment` would silently ignore an intentional `null`. The Class step's conflict tag reads the
  effective restriction too.
- **`POOL_FEATURE`** — a resource pool disappears with its granting feature. Pools are keyed by class id, so a
  Martial Artist would otherwise still show a Ki pool, and a Divine Strategist a channel pool.
- **`GRANTED_POOLS`** — the mirror: an archetype can *add* a pool to a class that has none (Exploiter Wizard's
  arcane reservoir, Daring Champion's panache).
- **`ArchetypeDef.companions`** — an archetype can grant a companion to a class with no companion model at all
  (Wild Child, Bloodrider). With this, all four directions exist: a class grants one, an archetype removes one
  (Storm Druid, Freebooter, Daring Champion, Forester), an archetype grants one, an archetype fuses one
  (Synthesist).

**811 tests** (31 new across the pass), tsc + build clean throughout. Browser-verified one archetype per batch:
chaotic-good Martial Artist (no alignment issue, no Ki pool), Exploiter Wizard (reservoir 8/8, no specialist
slot), Daring Champion (Challenge 4/4 + Panache 3/3, no mount), Wild Child brawler (Large big cat, bite +10),
Rageshaper (chaotic-evil, no aspect), Divine Strategist (domain slot, no channel, no Resources panel).

**Selection rule that held up across all six batches:** read the class's published list, pick one that is both
well-known and expressible, verify before authoring — and never assume a class is blocked because its *famous*
archetype is. The published pool is enormous (rogue 70, fighter 63, monk 50, barbarian 40, cleric 32
first-party on d20pfsrd), so a fifth-per-class pass needs no invention either; expressibility is the only real
filter.

**Prior — Archetype breadth: the fourth-per-class pass, batches 1–2 (93 → 102).** Fighter **Polearm
Master**, Rogue **Knife Master**, Barbarian **Armored Hulk**, Monk **Martial Artist**, Bard **Magician**,
Druid **Storm Druid**, Wizard **Exploiter Wizard**, Ranger **Freebooter**, Sorcerer **Seeker** — all
d20pfsrd-verified feature by feature. **Nine of eleven Core classes are now at four**; 19 classes remain at
three (alchemist, bloodrager, brawler, cavalier, cleric, gunslinger, hunter, inquisitor, investigator, magus,
oracle, paladin, shaman, shifter, skald, slayer, swashbuckler, warpriest, witch), and vampire-hunter stays at
0 by design. Three engine gaps surfaced and were closed generically rather than worked around:
**`ArchetypeDef.alignment`** (the Martial Artist may be any alignment; `null` lifts the class restriction —
note the check is for the key's *presence*, since `?? klass.alignment` would silently ignore `null`, and the
Class step's conflict tag now reads the effective restriction too); **`POOL_FEATURE`**, so a pool disappears
with its feature (a Martial Artist would otherwise still show a Ki pool); and **`GRANTED_POOLS`**, its
mirror, so an archetype can *add* a pool to a class that has none (the Exploiter Wizard's arcane reservoir —
pools are keyed by class id, so this was impossible before). Exploiter Wizard is the best exercise yet of the
accumulated machinery: it drops arcane bond (taking the familiar branch), drops the arcane school (taking
opposition schools *and* the specialist's restricted bonus slot), and adds a recurring exploit line at
1/5/9/13/17. Two archetypes needed **no** engine work in areas that would have blocked them a week ago:
Freebooter removes the ranger's companion outright through the companion-arc `requires` gating, and Seeker
suppresses exactly the 3rd- and 15th-level bloodline powers through `suppressSourcePowers`. 12 golden tests;
**791 pass**; tsc + build clean. Browser-verified a chaotic-good Martial Artist 12 (no alignment issue,
Stunning Fist pool present, Ki pool absent) and an Exploiter Wizard 10 (Arcane reservoir 8/8, no specialist
slot). **Selection rule for the remaining 19:** read the class's published list, pick one that is both
well-known and expressible, verify before authoring — and never assume a class is blocked because its
*famous* archetype is. Testing note: assert on feature *names*, not counts — an archetype usually grants
something at the same level it takes something away, so counts stay equal (this bit the Seeker test).

**Prior — Companion breadth: the catalogue goes 31 → 72 creatures, and a regression is fixed.** With both
engine projects closed, breadth means content, and the thinnest catalogue was the one that had just shipped.
Added **25 animal companions** (Bestiary favourites plus the five common vermin), **3 eidolon base forms**
(aquatic, avian, tauric), **4 plant base forms** for the Wild Caller, and **9 familiars** — all d20pfsrd-verified.
Also found and fixed the one **APG evolution missing entirely: Flight**, which is exactly what the avian form
needs for free; the content test pinning the evolution count at 48 had been asserting the gap rather than
catching it (now 49, with a comment saying why). **A real regression, caught by doing the breadth:** making
`eidolon-form` a companion pick in the A1–A4 commit left the Wild Caller's plant forms pointing at nothing, so
that archetype silently resolved **no companion at all**. Fixed by authoring the four plant forms as real
`CompanionDef`s and adding `ClassChoiceDef.companionIds` to restrict a picker to a named set. The test that
should have caught it was reading the choice *definition*'s inline options; it now asserts the **resolved
slot**, which is what a player actually sees. Two supporting engine changes: eidolon attack size-stepping is
counted in **size categories** rather than as a Large/not-Large boolean (the avian and tauric forms start Small,
so growing to Large steps twice), and `EvolutionApply.speed.fly` accepts `'base'`. Retired
`SUMMONER_EIDOLON_FORMS`, which had become dead content that could only drift from the real catalogue — the
form-validation test now checks against `EIDOLON_FORMS`. 8 golden tests; **779 pass**; tsc + build clean.
Browser-verified a Wild Caller 8 with a Tree eidolon and Flight: AC 22, 2 slams +10 for 1d8+4, fly 20 ft
matching its base speed. One authoring convention worth knowing: a mindless creature prints "—" for
Intelligence and the stat block has no way to say "no score", so mindless vermin are authored at Int 1 and
carry a `mindless vermin` tag (nothing reads a companion's Intelligence, and a familiar's is set by its table).

**Prior — Project A done: companion creatures, and the Synthesist on top of them.** Companions were the
last thing in the game with no model at all; they now resolve to real stat blocks. `CompanionDef` +
`CompanionSourceDef` on `ClassDef` (which slot names the creature, how its effective level derives from the
class level), a new `ClassChoiceDef.requires` that gates a slot on another slot's value (the druid's Nature
Bond, the wizard's Arcane Bond), and `src/content/companions.ts` — three advancement tables and 31 creatures
(17 Core animal companions, 3 eidolon base forms, 11 Core familiars), every number read off d20pfsrd.
`src/engine/companion.ts` derives each kind on its own terms: an **animal** off its own hit dice and saves
with its printed 4th/7th-level advancement; an **eidolon** off good/poor saves named by its base form, d10
outsider hit dice, and its bought evolutions; a **familiar** off its master's hit points, base attack and
base saves. Reuses the natural-attack helpers in `combat.ts` rather than restating them. `Sheet.companions`,
wired for druid, ranger (level − 3, from 4th), hunter, cavalier, paladin (bonded mount from 5th), summoner,
wizard, witch and shaman; one `CompanionCard` shared by the builder's Advancement step and the play sheet.
**Evolutions are mechanical** — `EvolutionDef.apply` carries attacks, ability changes, natural armour, size,
movement, senses and special qualities, and growing to Large steps every natural attack up a die (the base
form's included, since every eidolon attack comes from an evolution). The ones needing a choice we don't
model (Improved Damage, Ability Increase, Resistance, Grab…) are marked `manual` and **named on the card as
not folded in**, rather than silently ignored. **Synthesist** ships on top: `ArchetypeDef.fusedCompanion`
makes the eidolon's Strength/Dexterity/Constitution the summoner's own (mental scores kept), its natural
armour his, its hit points his temporary hit points, with Shielded Meld / Greater Shielded Meld as real
effects. 53 golden tests; **771 pass**; tsc + build clean. Two real bugs found and fixed on the way: a stale
companion decision on an *untaken* branch still produced a creature (the same leak shape as the batch-6
source fix), and the displayed ability score diverged from the modifier the rest of the sheet used under
fusion. Browser-verified all four shapes against hand-computed numbers — druid 7 wolf (Large, 51 hp, AC 19,
bite +9 for 1d8+9 at 1½× Str), summoner 8 serpentine eidolon (AC 22, bite +8 / tail slap +3 secondary),
wizard 9 owl familiar (32 hp = half the master's, Will +8 off the master's base), and a Large-evolution
Synthesist (Str 27 / Con 17 on the character, AC 23, Fort +7). Two content errors caught by verifying rather
than recalling: the sting and wing-buffet evolutions are 1d4, not 1d6, and the owl familiar grants Perception
in darkness, not Stealth. **Both scoped engine projects are now closed; no archetype-model or companion gaps
remain.** Not modelled, deliberately: the eidolon's base attack and natural attacks are shown on its card but
not folded into the fused synthesist's own attack lines, and the fused character keeps its own size.

**Prior — Project B done: source lines are no longer class-bound (Blood Arcanist + School Savant).** The
`dec.classId === 'sorcerer'` chain in `sourceFeatures` is replaced by two tables — `SOURCE_TABLES` (named
source-power table → `{ map, prefix }`) and `CLASS_SOURCE_LINES` (which class draws which line off which choice
id) — and `ArchetypeDef.sourceLines` lets an archetype grant a source line to a class that lacks it. Two
couplings went with it: the bloodline's **class skill** is now gated on a class *natively* offering the
bloodline pick (new `nativelyOffersChoice`), and the **specialist bonus slot** no longer checks for the wizard,
only for an effective `school` choice. Content: **Blood Arcanist** (bloodline powers + arcana at arcanist level,
but no bonus spells — our content bundles the arcana into the spells table, so it takes both tables and
suppresses exactly the bonus-spell levels — replacing the exploits at 1/3/9/15 and magical supremacy) and
**School Savant** (wizard school powers, school + opposition picks, and the extra restricted prepared spell per
level; replaces the exploits at 1/3/7). Both verified vs d20pfsrd. 4 golden tests; **718 pass**; tsc + build
clean, with all 714 pre-existing tests green through the refactor. Browser-verified: the School Savant's play
tracker shows a **"+ EVOCATION"** restricted slot at every spell level on an *arcanist*, and the Blood Arcanist's
Advancement shows Claws / Breath Weapon / Bloodline Arcana with **no** Bonus Spell rows and no Magical Supremacy.
**Only Project A (companion creatures) remains.**

**Earlier — Every class now has ≥3 archetypes.** Arcanist **Brown-Fur Transmuter** (powerful change / share
transmutation take the 3rd and 9th exploits; transmutation supremacy takes magical supremacy — the same
exploit-line remove-and-re-add the shipped Eldritch Font uses) and Summoner **Wild Caller** (plant eidolon with
its own four verified base forms replacing biped/quadruped/serpentine, summon nature's ally, fey friend for
aspect — which returns at 18th in place of greater aspect). Both verified vs d20pfsrd; **neither needed any
engine work**, correcting an earlier note that called these two classes blocked (see
[SCOPE-remaining-engine-work.md](SCOPE-remaining-engine-work.md)). One consequence worth knowing: the five
form-gated evolutions (mount, pounce, constrict, rake, trample) are unavailable to a plant eidolon, since none
lists a plant form as a prerequisite. 2 golden tests; **714 pass**; tsc + build clean; browser-verified Wild
Caller (picker offers Cactus/Conifer/Mushroom/Tree and no longer Biped/Quadruped; Greater Aspect gone, Aspect
present at 18th). **What remains is only the two scoped engine projects** — companion creatures (unblocks
Synthesist) and a source subsystem on a second class (unblocks Blood Arcanist / School Savant).

**Prior — Archetypes: batch 6 (Spell Sage, Divine Hunter, Spirit Warden, Fiendflesh Shifter) + a source-leak
fix.** Engine: an archetype that removes the *choice* selecting a source (Spell Sage loses its arcane school)
was still injecting that source's powers — and the specialist bonus slot — off the stale, now-orphaned decision,
because `sourceFeatures` and `isSpecialist` read `dec.classChoices` directly. Both now check that the **effective**
class still offers the pick; removing-and-re-adding the same id (Crossblooded's two bloodlines, the one-domain
clerics) still counts as keeping it. Content: Wizard **Spell Sage** (focused spells + spell study for arcane bond
and the whole school apparatus), Hunter **Divine Hunter** (a domain for **all six** teamwork feats, plus a
Knowledge religion↔dungeoneering skill swap), Shaman **Spirit Warden** (loses the 2nd and 10th hexes and three
class skills), Shifter **Fiendflesh Shifter** (fiendish line for wild shape, both aspect picks, defensive
instinct and chimeric aspect). 5 golden tests (one pins the leak fix); **712 pass**; tsc + build clean.
Browser-verified the fix as a true A/B on one character with a stale evocation pick: plain wizard shows Intense
Spells / Arcane School / Arcane Bond, Spell Sage shows none of them and gains Focused Spells + Spell Study.
Classes still at two: summoner, arcanist.

**Prior — Archetypes: third-per-class breadth batch 5.** Druid **Cave Druid** (underground line + a
Knowledge geography→dungeoneering class-skill swap; wild shape moves from 4th to 6th), Bloodrager **Metamagic
Rager** (Meta-Rage for improved uncanny dodge), Skald **Battle Scion** (courtly/quest line for dirge of doom +
master skald; its "alters" abilities are granted alongside what they modify, and RAW's *song of the fallen* isn't
a modelled feature), Slayer **Stygian Slayer** (light armor only; the 4th talent and 10th advanced talent are
removed by re-adding each line without that level). All verified vs d20pfsrd. 4 golden tests; **707 pass**; tsc +
build clean; browser-verified Stygian Slayer (exactly 4 talent slots at 12 vs a standard slayer's 6, no Level-4
slot, and the three grants render). Classes still at two: wizard, summoner, shifter, shaman, hunter, arcanist.

**Prior — Archetypes: batch 4 (Court Bard, Spellbreaker, Beast Rider) + bard performance split.** Inspire courage
was folded into the `bard-performance` rounds/day feature, so no bard archetype could swap it — split into its own
`bard-inspire-courage` feature (mirroring the gunslinger/swashbuckler deed splits), unblocking the whole bard
family; also added the missing `bard-jack-of-all-trades` (10th). Court Bard, Inquisitor Spellbreaker (drops **all
six** teamwork bonus feats), Cavalier Beast Rider. 4 golden tests; 703 pass.

**Prior — Archetypes: third-per-class breadth batch 3.** Four more classes brought to a third, all verified vs
d20pfsrd (browser pane): Swashbuckler **Mouser** (four deed-for-deed swaps — underfoot/steal/hamstring/cat's
charge), Oracle **Dual-Cursed** (two curses + bonus revelation picks at 5th/13th via a second `oracle-revelation`
choice line, mirroring the witch's dual-`hex` pattern), Alchemist **Chirurgeon** (trades the poison line —
modelled as one feature — for Infused Curative/Anaesthetic/Power Over Death), Cleric **Merciful Healer** (one
Healing domain via the Cloistered/Crusader count-1 pattern + Combat Medic/Merciful Healing/True Healer). 4 golden
tests; **699 pass**; tsc + build clean; browser-verified Dual-Cursed selects/resolves (Oracle now shows 3
archetypes). Classes still at two: wizard, summoner, slayer, skald, shifter, shaman, inquisitor, hunter, druid,
cavalier, bloodrager, bard, arcanist.

**Prior — Engine deferrals closed: Crossblooded + Divine Commander.** The two remaining archetype-model gaps
are both gone. (1) **Diminished spells *known*** — a new `spellsKnownPerLevel(table, level, diminished)` variant
drops one spell known of *every* level **including cantrips** (distinct from diminished *slots*, which spare
cantrips), wired through `SpellcastingDef.diminishedKnown` + `spellcastingMod.diminishedKnown` + a
`CastingBlock.diminishedKnown` sheet note ("−1 known/level"). Shipped **Crossblooded** (Sorcerer): two bloodlines
(bloodline choice `count: 2` → both class skills + arcana; powers stay one-per-level, so the engine's single
injected line is one legal set), −1 known/level, and a −2 Will penalty routed through a granted feature's
`effects` (so it hits the actual save total). (2) **Divine Commander** (Warpriest) needed no engine work after
all — `bonusFeatSlots.remove` already existed; it trades blessings + the 3rd/6th/12th/15th bonus feats (keeping
9th/18th) for Mount, Battle Tactician, Blessed Mount, Greater Battle Tactician, Bless Army. Both verified vs
d20pfsrd (browser pane). 6 new tests (2 progression unit, 4 golden); **695 pass**; browser-verified Crossblooded's
−1-known note + applied −2 Will, and Divine Commander resolves/plays clean at 15. **No known archetype-model gaps
remain.**

**Prior — Archetypes: third-per-class breadth batch 2 (Base/Hybrid classes).** Gunslinger **Mysterious Stranger**
(Cha-grit; swaps two deeds + nimble + gun training 1), Brawler **Exemplar** (inspiring performance), Witch
**Gravewalker** (undead mastery; swaps the 1st/4th/8th hexes), Investigator **Mastermind** (swaps trapfinding/
swift alchemy + the 9th talent). All verified vs d20pfsrd; choice-slot swaps for the hex/talent lines. **Deferred:
Warpriest Divine Commander** — it replaces individual bonus-feat slots at 3/6/12/15, which the model can't remove
piecemeal. 4 golden tests; **689 pass**; browser-verified Gravewalker. (Caught mid-batch: Archaeologist/
Vivisectionist/Gendarme/Aquatic Druid already existed as those classes' *second* — reverted the dupes.)

**Prior — Archetypes: third-per-class breadth batch (5 popular Core classes).** With every class at ≥2, brought
the most-played Core classes to a third (matching monk/magus): Fighter **Archer**, Rogue **Scout**, Barbarian
**Titan Mauler**, Ranger **Guide**, Paladin **Undead Scourge**. All verified vs d20pfsrd; clean feature swaps
(Archer keeps weapon mastery; the fighter's intermediate weapon/armor-training ranks aren't modelled as separate
features, so Safe Shot/Evasive/Volley grant at their levels without a removal target). **vampire-hunter stays at
0 by design** — no standard published archetypes. 5 golden tests; **685 pass**; browser-verified Archer.

**Prior — Slayer Bounty Hunter (its second archetype).** The capture-focused slayer: swaps the slayer talents
at 2nd and 6th and the advanced talent at 10th for Dirty Trick, Submission Hold, and Incapacitate, plus a
Manhunter’s Training proficiency grant. Verified vs d20pfsrd. 1 golden test; **680 pass**; browser-verified the
features render (needed a hard reload — stale HMR). **Slayer now has 2**, so every class with any archetype has
≥2 except vampire-hunter (no standard published archetypes).

**Prior — Spell-list-swap + Unlettered Arcanist (every class with an archetype now has ≥2).** Added a `witch`
`SpellList` and tagged the 144 curated spells that sit on the witch list — parsed authoritatively from the
d20pfsrd witch spell list (loaded via the browser pane to dodge WebFetch truncation, then intersected with our
inventory by name), including 19 per-list level overrides (`levelByList.witch`: cures +1, Cone of Cold 6, Plane
Shift 7…). Fireball et al. are correctly excluded. Applied in one post-processing loop in `spells.ts` via a
`WITCH_LEVELS` id→level map, so all existing list-filtering code keeps working. The `spellcastingMod.list`
mechanism already existed; **Unlettered Arcanist** (Arcanist) now uses `list: 'witch'` + a Familiar grant.
Fixed two places that read the *base* class list instead of the archetype-effective one: `Spells.tsx` (builder
picker) and the play-sheet — added `list` to the resolved `CastingBlock` and taught `Spells.tsx` to use
`effectiveClass` + `spellLevelOn`. 2 new tests; **679 pass**; browser-verified the Unlettered Arcanist draws the
witch list (Cure/Inflict Light Wounds shown, Magic Missile/Fireball/Scorching Ray hidden, per-list levels gated
right). **The "2 archetypes per class" goal is complete** for every class that has any (Slayer has 1;
vampire-hunter has none published).

**Prior — Archetypes: second-per-base/hybrid class, batch C (Swashbuckler deed-split + 7 archetypes).** Split the
swashbuckler **deeds** into one feature per deed (`swb-deed-<name>`, as done for the gunslinger) so archetypes can
swap individual deeds — and fixed **Inspired Blade** to actually replace the bleeding-wound deed. Added second
archetypes: Swashbuckler **Flying Blade** (thrown-blade deed swaps), Summoner **Broodmaster**, Brawler **Mutagenic
Mauler**, Bloodrager **Blood Conduit**, Shaman **Witch Doctor** (channel/counter magic for the 4/8/10/12 hexes),
Witch **Hedge Witch** (healing for the 4th/8th hexes), Shifter **Verdant Shifter** (plant body). Verified vs
d20pfsrd. 8 golden tests; 677 pass; browser-verified Flying Blade (2 swashbuckler archetypes now, deed swaps) and
Witch Doctor. **Remaining to hit "2 per class": Arcanist only** — its second (Unlettered/Blood Arcanist/School
Savant) needs modelling the engine doesn't have (witch spell-list swap, or adding a bloodline/arcane-school
subsystem to the arcanist); deferred. **vampire-hunter** has no standard published archetypes.

**Prior — Archetypes: second-per-base/hybrid class, batches A+B (10 archetypes).** Corrected an earlier
miscount — there are **31 classes**, and Slayer + vampire-hunter had been missed (zero archetypes). Added second
archetypes for: Alchemist **Grenadier**, Cavalier **Standard Bearer**, Gunslinger **Pistolero** (uses the split
deed model), Inquisitor **Sacred Huntsmaster**, Oracle **Seeker**, Investigator **Sleuth**, Warpriest **Champion
of the Faith**, Skald **Totemic Skald**, Hunter **Packmaster** — plus **Sniper**, the Slayer's *first* archetype.
All verified vs d20pfsrd. 11 golden tests; 669 pass; browser-verified batch A (Cleric picker etc.). **Still one
archetype each** (to finish the "2 per class" goal): Summoner, Arcanist, Bloodrager, Brawler, Shaman, Shifter,
Witch, Swashbuckler (+ a 2nd for Slayer). **Swashbuckler** needs its deeds split into individual features first
(grouped 3-per-level, as the gunslinger's were) so a deed-swapping archetype can be authored; **vampire-hunter**
has no standard published archetypes. Several d20pfsrd pages 404 / return partial extracts, so each remaining one
needs a careful re-verify.

**Prior — Archetypes: a second one for every core class.** Each of the 11 Core Rulebook classes now has ≥2
archetypes (Fighter/Rogue/Monk already did). Added: Barbarian **Mounted Fury**, Paladin **Divine Hunter**, Bard
**Arcane Duelist**, Cleric **Crusader** (diminished + martial + one domain + bonus feats — the martial foil to
Cloistered), Druid **Blight Druid**, Sorcerer **Razmiran Priest** (suppresses the 3rd/5th bloodline *bonus spells*
via `sorc-bl-sp` + the 9th bloodline power via `sorc-bl`), Ranger **Trapper** (spells → ranger traps), Wizard
**Spellbinder** (arcane bond → bonded spells). All verified vs d20pfsrd. 8 golden tests; 659 pass; browser-verified
the Cleric picker (Cloistered + Crusader), Crusader's bonus-feat slots, Razmiran's bloodline-spell/power
suppression, and Blight Druid's swaps. **34 total → 44 archetypes across all 29 classes.**

**Prior — Archetypes: deed/exploit granularity → Gunslinger + Arcanist (all 29 classes done).** Split the
gunslinger **deeds** from six grouped features (three deeds bundled per level) into **one feature per deed**
(`gun-deed-<name>`), so an archetype can swap an individual deed — and the progression now lists each deed by
name. The arcanist **exploit** was already a discrete choice (the 1st-level pick is its own `exploit` slot,
recurring picks are `exploit` at [3,5,…], the witch-`hex` double-choice pattern), so no refactor was needed
there. Shipped **Musket Master** (Gunslinger — Steady Aim and Fast Musket replace the gunslinger's-dodge and
utility-shot *deeds*, Musket Training replaces gun training, plus Rapid Reload) and **Eldritch Font** (Arcanist —
Eldritch/Improved/Greater Surge replace the exploits gained at 3rd/7th/13th via `choices`, Bottomless Well
replaces magical supremacy). 3 golden tests (deeds are now individual; Musket Master deed swaps; Eldritch Font
exploit-slot removal at 3/7/13 + surge features + still casts); 651 pass; browser-verified both pickers/Advancement
(Musket Master: dodge/utility/gun-training gone, Deadeye kept; Eldritch Font: exploit picks at 5/9/11/15/17/19 only).
**Every one of the 29 classes now has at least one archetype — 36 total.** The archetype system is complete:
model (feature swaps, proficiency, spellcasting replace/remove/diminish + stat/list, choice slots, class skills,
bonus-feat slots, source-power suppression, DR override) + verified content across all classes.

**Prior — Archetypes: final classes (Hunter, Summoner, Skald, Shaman, Shifter).** First archetypes for five
more classes, all verified vs d20pfsrd: **Feral Hunter** (drops the animal companion + its teamwork feats at
6/9/12/15/18 for Feral Focus / Wild Shape / Summon Pack), **Master Summoner** (lesser eidolon + Summoning Mastery
+ Augment Summoning in place of eidolon/summon/shield/bond-senses), **Spell Warrior** (Skald — counterspell
abilities in place of raging song, spell kenning, dirge of doom, master skald), **Speaker for the Past** (Shaman —
adds lore class skills via `classSkills.add`, swaps the familiar + wandering spirit/hex for ancestral
revelations), and **Weretouched** (Shifter — lycanthrope aspect/empathy/wild-shape). 5 golden tests; 648 pass;
browser-verified all five pickers + Advancement (and Speaker's Knowledge-history class-skill marker). Archetypes
now span **27 of 29 classes, 34 total**.

**Two classes deferred (subsystem granularity):** **Gunslinger** — its deeds are modelled as grouped features
(gun-deeds-1 bundles three deeds each), but archetypes (Musket Master, Pistolero, Mysterious Stranger…) swap
*individual* deeds within those groups, which `replaces` can't reach. **Arcanist** — its archetypes hinge on the
exploit subsystem (e.g. altering "the exploit gained at 1st level", which isn't a discrete choice slot in our
model — the exploit choice starts at 3rd) and spell-prep restrictions. Both would need finer-grained
deed/exploit modelling to author faithfully; noted rather than shipped inaccurately.

**Prior — Archetypes: breadth batch (Oracle, Bloodrager, Swashbuckler) + DR-override hook.** Added a
`ArchetypeDef.damageReduction?: { levels; bypass } | null` hook: the barbarian/bloodrager DR is a numeric class
progression (not a feature `replaces` can reach), so an archetype that trades it away sets `null` — `gatherDefenses`
now consults the active archetype before applying the class DR. First archetypes for three more classes, all
verified vs d20pfsrd. **Warsighted** (Oracle) swaps the revelations gained at 1st/7th/11th/15th (keeping 3rd/19th)
for **Martial Flexibility**. **Steelblood** (Bloodrager) gains heavy armor, swaps fast movement / uncanny dodge /
improved uncanny dodge / DR for Indomitable Stance, Armored Swiftness, Armor Training, and **Blood Deflection**
(`damageReduction: null`, so the numeric DR is gone too). **Inspired Blade** (Swashbuckler) rebuilds panache and
weapon features around the rapier (Inspired Panache/Finesse, Rapier Training, Inspired Strike, Rapier Weapon
Mastery). 3 golden tests (Warsighted revelation-slot removal + still casts; Steelblood feature swaps + heavy armor
+ `defenses.dr` empty; Inspired Blade rapier swaps) + a DR-override integrity guard; 643 pass; browser-verified all
three pickers/Advancement and that the Steelblood sheet shows no DR line. Archetypes now span **22 classes, 29
total**. Remaining with none: Summoner, Gunslinger, Arcanist, Hunter, Shaman, Skald, Shifter. (Note: the numeric-DR
gap also affected the earlier Invulnerable Rager, whose Invulnerability isn't cleanly expressible as a fixed table
— left as-is for now.)

**Prior — Archetypes: breadth batch (Warpriest, Brawler, Investigator).** First archetypes for three more
classes, all verified vs d20pfsrd. **Sacred Fist** (Warpriest) drops all armor and swaps Sacred Weapon / Focus
Weapon / Sacred Armor for monk-style **Flurry of Blows**, **Unarmed Strike**, **AC Bonus**, and a **Ki Pool** at
7th — keeping full casting. **Snakebite Striker** (Brawler) trades Martial Flexibility and Maneuver Training for
**Sneak Attack**, **Snake Feint**, and **Opportunist**. **Empiricist** (Investigator) swaps Poison Lore, Swift
Alchemy, and True Inspiration for **Ceaseless Observation**, **Unfailing Logic**, and **Master Intellect**. 3
golden tests (Sacred Fist unarmed swaps + no armor + still casts; Snakebite sneak-attack swaps; Empiricist
observation swaps); 640 pass; browser-verified all three pickers and Advancement tables. Archetypes now span
**19 classes, 26 total**. Remaining with none: Oracle, Summoner, Gunslinger, Arcanist, Bloodrager, Swashbuckler,
Hunter, Shaman, Skald, Shifter.

**Prior — Archetypes: source-power suppression + Tattooed Sorcerer.** Closed the sorcerer blocker with a small
hook: `ArchetypeDef.suppressSourcePowers?: { prefix; levels }[]` drops specific *source-granted* powers (those
injected by `sourceFeatures` from a chosen bloodline/order/school/etc. — ids like `sorc-bl-<bloodline>-<level>`),
which `replaces` can't reach because they aren't the class's own features. `sourceFeatures` now looks up the
active archetype and skips matching prefix+level entries. Demonstrated with **Tattooed Sorcerer**: suppresses the
1st- and 9th-level bloodline powers (`{ prefix: 'sorc-bl', levels: [1, 9] }`) for Familiar Tattoo and Enhanced
Magical Tattoo, replaces Eschew Materials with Mage's Tattoo and the 7th-level bloodline feat with Create Spell
Tattoo. The rest of the chosen bloodline (3rd/15th/20th powers, arcana, bonus spells) is untouched. Verified vs
d20pfsrd. 2 golden tests (standard draconic sorcerer keeps Claws/Breath Weapon; Tattooed suppresses both, keeps
Dragon Resistances, swaps in the tattoo abilities, still casts) + a content-integrity guard; 637 pass;
browser-verified the picker + Advancement (Claws/Breath Weapon gone, Dragon Resistances kept, tattoo features
present). Archetypes now span **16 classes, 23 total**. **Crossblooded** still needs a *diminished spells-known*
variant (today's `diminished` = slots/day only) — the last narrow casting gap.

**Prior — Archetypes: core casters (Wizard, Witch) + Sorcerer blocker noted.** **Scrollmaster** (Wizard) swaps
Arcane Bond for **Scroll Blade** and **Scroll Shield** (wielding scrolls as weapon/shield), drops the arcane-bond
pick (`choices.remove`), and replaces the 10th-level bonus feat with Improved Scroll Casting (`bonusFeatSlots`).
**Beast-Bonded** (Witch) trades the hexes gained at 4th/8th/10th for Enhanced Familiar, Familiar Form, and Twin
Soul, plus Transfer Feats — modelled by re-adding the witch's two `hex` choices (the 1st-level hex kept, the
recurring line minus levels 4/8/10). Note: the witch carries **two choices sharing id `hex`** (1st-level + the
recurring line), so `remove: ['hex']` drops both — the archetype re-adds both, keeping the 1st-level pick.
Verified vs d20pfsrd. 2 golden tests (Scrollmaster arcane-bond→scroll features + arcane-bond pick gone + 10th
feat gone + still casts; Beast-Bonded hex-slot removal at 4/8/10 + familiar features + still casts); 635 pass;
browser-verified both pickers and Advancement tables. Archetypes now span 15 classes, 22 total.

**Sorcerer is deferred** — nearly every sorcerer archetype (Tattooed, Crossblooded, the Wildblooded family,
Razmiran Priest…) swaps specific **bloodline powers/arcana**, which the engine grants monolithically from the
bloodline subsystem via `sourceFeatures` (ids like `sorc-bl-<bloodline>-<level>`), not as discrete class features
an archetype can `replace`. Cleanly supporting them needs a small new hook — "suppress a source-granted power at
given level(s)" on `ArchetypeDef` — plus `Crossblooded` additionally needs a *diminished spells-known* variant
(the current `diminished` only touches slots/day). Both are modest additions; deferred rather than ship an
archetype that double-shows the powers it's supposed to remove.

**Prior — Archetypes: breadth batch (Cavalier, Inquisitor, Druid).** With the model feature-complete, added
first archetypes for three more classes — all verified vs d20pfsrd. **Gendarme** (Cavalier) moves its bonus feats
to 1st/5th/8th/… (`bonusFeatSlots` add [1,5,8,11,14,17,20] / remove [6,12,18]), trades the tactician line for a
cavalry-feat list, and gains Transfixing Charge at 20th. **Sanctified Slayer** (Inquisitor) swaps the whole
judgment progression for **Studied Target** (1st), **Sneak Attack** (4th), and slayer talents at 8/16/17/20 —
keeping full casting. **Aquatic Druid** trades the woodland line (wild empathy, woodland stride, trackless step,
resist nature's lure, venom immunity, a thousand faces) for aquatic features (Aquatic Adaptation, Natural Swimmer,
Resist Ocean's Fury, Seaborn, Deep Diver). 3 golden tests (Gendarme feat-slot relocation + Transfixing Charge;
Sanctified Slayer judgment→studied-target/sneak/talents + still casts; Aquatic Druid woodland→aquatic swaps +
still casts); 633 pass; browser-verified all three (Gendarme shows 7 bonus-feat slots not 3; the Inquisitor and
Druid Advancement tables show the swaps). Archetypes now span Fighter, Ranger, Rogue, Barbarian, Paladin, Bard,
Alchemist, Magus, Monk, Cleric, **Cavalier, Inquisitor, Druid** (20 total across 13 classes). Remaining classes
with no archetype yet: Wizard, Sorcerer, Witch, Oracle, Summoner, Gunslinger, and the base/hybrid classes.

**Prior — Archetypes: class-skill + bonus-feat-slot model (Sensei, Cloistered Cleric).** Closed the last two
archetype-model gaps. `ArchetypeDef` gained `classSkills?: { add?; remove? }` and `bonusFeatSlots?: { add?;
remove? }` (class levels). `effectiveClass` applies both onto the effective class; since every consumer already
reads class skills and bonus-feat slots off `classBreakdown` (which runs `effectiveClass`), no downstream wiring
was needed — the class-skill set and the feat-slot emission just follow. Demonstrated with two previously-blocked
archetypes: **Sensei** (Monk) trades its 2nd/6th/10th/14th bonus feats (`bonusFeatSlots.remove`) for Advice
(bardic-performance-style inspiration), Insightful Strike (Wis-to-hit), and Mystic Wisdom, keeping only the 1st-
and 18th-level bonus feats; **Cloistered Cleric** adds Knowledge (all) to class skills (`classSkills.add`),
diminishes non-domain casting (`spellcastingMod.diminished` — the domain slot is a separate, unreduced bonus slot,
so this is exactly RAW), drops to one domain (`choices`), and loses medium/heavy armor and shields
(`proficiencies`). Verified vs d20pfsrd. 4 golden tests (Sensei slot removal + features; Cloistered class-skill
add, one-domain/diminished/armor via `effectiveClass`, and −1 non-domain slots at level 9) + content-integrity
guards (class-skill/bonus-feat-slot refs valid); 630 pass; browser-verified the Sensei shows 2 bonus-feat slots
(not 6), the Cloistered sheet shows "diminished" casting, and Knowledge (nature) carries the class-skill marker.
Archetypes now span Fighter, Ranger, Rogue, Barbarian, Paladin, Bard, Alchemist, Magus, Monk, **Cleric** (17
total). **The archetype model is now feature-complete**: feature swaps, proficiency, spellcasting
(replace/remove/diminish + stat/list), choice slots, class skills, and bonus-feat slots.

**Prior — Archetypes: Monk batch (Master of Many Styles, Zen Archer).** Gave the Monk its first archetypes,
both pure feature swaps (no casting, no new model work). **Master of Many Styles** trades flurry of blows for
**Fuse Style** (two stances at once; monk bonus feats become style feats) — improving at 8/15 — and perfect
self for **Perfect Style** (five stances). **Zen Archer** rebuilds the monk around the bow: **Flurry of Blows
(bows)** and **Perfect Strike** at 1st (replacing flurry and Stunning Fist), then Way of the Bow, **Zen Archery**
(Wis-to-hit), Point Blank Master, Ki Arrows, Reflexive Shot, Trick Shot, and Ki Focus Bow — replacing evasion,
maneuver training, still mind, purity of body, improved evasion, diamond body, and tongue of the sun and moon.
Both keep the monk's bonus-feat slots at their normal levels (the archetypes only narrow *which* feats qualify —
a list restriction the engine doesn't enforce). Verified vs d20pfsrd. 2 golden tests (MoMS flurry→Fuse Style /
perfect self→Perfect Style; Zen Archer's bow-feature swaps in and monk defensive line out); 626 pass;
browser-verified the Monk picker shows both and the Advancement table reflects the Zen Archer swaps. Archetypes
now span Fighter, Ranger, Rogue, Barbarian, Paladin, Bard, Alchemist, Magus, **Monk** (15 total). **Sensei was
excluded** — it removes bonus-feat *slots* at 2/6/10/14, a dimension the archetype model doesn't cover yet (a
bonus-feat-slot change, cousin to the class-skill gap); shipping it would show phantom feat slots.

**Prior — Archetypes: partial-casting model (Diminished Spellcasting) + Kensai.** Closed the partial-casting
gap so an archetype can keep a class's spellcasting but *adjust* it rather than replace/remove wholesale.
`SpellcastingDef` gained `diminished?: boolean`; `ArchetypeDef` gained `spellcastingMod?: { diminished?;
ability?; list? }`, which `effectiveClass` merges onto whatever casting survives (a no-op if casting was
removed). `spellSlotsPerDay(table, level, mod, diminished?)` now subtracts 1 from each spell level's base
slots (min 0) before adding ability-bonus slots, so a high casting stat can still backfill a level whose base
fell to 0 — matching RAW ("if this reduces the number to 0, you may cast only if your ability allows bonus
spells of that level"). Cantrips are never reduced. `CastingBlock.diminished` surfaces it; the sheet's Spells
line shows a **diminished** tag. Demonstrated by shipping **Kensai** (the previously-deferred Magus archetype):
`spellcastingMod: { diminished: true }`, loses light-armor proficiency, and swaps 7 magus features for
Canny Defense / Weapon Focus / Perfect Strike / Fighter Training / Iaijutsu (+Focus/Master) / Critical
Perfection / Superior Reflexes / Weapon Mastery, with Critical Perfection dropping the 9th-level arcana pick.
Verified vs d20pfsrd (Diminished text quoted). 4 progression unit tests (−1/level, floor-at-0, high-stat
backfill, default off) + 3 Kensai golden tests (diminished slots one below standard at every level with
cantrips intact + still casts; Perfect Strike swaps spell recall + no 9th arcana; `effectiveClass` merges the
flag + strips armor) + a content-integrity guard (spellcastingMod requires surviving casting); 624 pass.
Browser-verified a Kensai 20 shows "diminished" and slots one below a standard Magus 20 at each spell level.
Archetypes now span Fighter, Ranger, Rogue, Barbarian, Paladin, Bard, Alchemist, Magus (13 total). The
`ability`/`list` mod fields round out "casting-stat/list tweaks"; the last remaining archetype gap is
**class-skill-list changes** (e.g. Cloistered Cleric) — not a spellcasting concern.

**Prior — Archetypes: subsystem casters (Magus).** With the choice-slot model in place, authored the two
Magus archetypes that reshape the magus-arcana subsystem. **Bladebound** replaces the 3rd-level arcana with
the **Black Blade** (a sentient bonded weapon) and swaps Arcane Pool for the black-blade pool (1/3 level + Int):
`replaces: ['magus-arcane-pool']`, grants the black-blade pool at 1 + Black Blade at 3, and re-adds the arcana
choice at levels 6/9/12/15/18 only (dropping the 3rd-level pick). **Hexcrafter** lets witch hexes stand in for
magus arcana and adds a dedicated **Hex Magus** hex pick at 4th (replacing `magus-spell-recall`), plus **Accursed
Strike**: `choices` re-add the arcana slot with `[...MAGUS_ARCANA, ...WITCH_HEXES]` options and a
`hexcrafter-hex-magus` pick at level 4. Both keep full magus spellcasting. Verified vs d20pfsrd. 3 golden tests
(standard magus arcana at 3rd + casts; Bladebound → black-blade pool at 1, Black Blade at 3, arcana starts at 6,
still casts; Hexcrafter → hexes in the arcana list, Hex Magus slot at 4, Accursed Strike, still casts); 617 pass;
browser-verified the Magus picker shows both archetypes and the Advancement table shows the black-blade pool at
1 and Black Blade at 3. Archetypes now span Fighter, Ranger, Rogue, Barbarian, Paladin, Bard, Alchemist, Magus
(12 total at the time; Kensai was deferred here for its Diminished Spellcasting, then shipped in the Latest
entry above once that math was modelled). Also fixed the **Class step "level 1 features" preview**
to run through `effectiveClass` when an archetype is selected, so swapped level-1 features (e.g. Bladebound's
black-blade Arcane Pool) show there too — previously it read the base `features1` list and ignored the
archetype. The standard (no-archetype) preview is unchanged.

**Prior — Archetypes: model extended for subsystem/choice changes.** Archetypes can now add and remove
class **choice slots** — the whole `ClassChoiceDef` family, which turns out to cover both subsystem picks
(rage powers, rogue talents, discoveries, arcana, hexes, exploits…) *and* the structural picks (domains,
school, bloodline, mystery, patron, nature bond), since they're all `ClassDef.choices`. `ArchetypeDef` gained
`choices?: { remove?: string[]; add?: ClassChoiceDef[] }` (to *change* a choice — e.g. two domains → one —
remove its id and add a replacement). `effectiveClass` filters removed ids and appends added ones; the
existing class-choice slot emission already reads `entry.klass.choices` from `classBreakdown`, so slots,
options, and the Class-step UI all follow with no further wiring. Demonstrated by upgrading **Archaeologist**
to grant its Rogue Talents as a real choice (levels 4/8 basic, 12/16/20 advanced-eligible, reusing the
existing `ROGUE_TALENTS` lists) instead of a flat feature. 2 tests (Archaeologist emits talent slots a
standard bard lacks; `effectiveClass` add/remove) — 614 pass; browser-verified the two "Choose rogue talent"
picks appear. **The archetype model now covers**: feature swaps, weapon/armor proficiency, spellcasting
(replace/remove), and choice-slot add/remove. Still unmodeled: partial spellcasting math (diminished slots,
casting-stat/list tweaks short of a full replace) and class-skill lists — the last gaps for a few archetypes.

**Prior — Archetypes: caster classes (Bard, Alchemist).** Added verified archetypes for the two caster
classes whose archetypes are clean *feature* swaps: Bard **Archaeologist** (drops the entire bardic-performance
suite + versatile performance + well-versed for Archaeologist's Luck, Clever Explorer, Uncanny Dodge, Trap
Sense, Rogue Talent, Evasion — keeps spellcasting) and Alchemist **Vivisectionist** (Bomb → rogue Sneak
Attack, plus Torturer's Eye / Cruel Anatomist / Torturous Transformation). Verified vs d20pfsrd. 2 golden
tests (Archaeologist swap + still-casts; Vivisectionist bomb→sneak) + content-integrity; 612 pass;
browser-verified the bard picker, the swap, and that the Archaeologist still shows spell slots. **Scope note:**
the remaining casters can't be modeled accurately yet — the 9-level casters (Wizard/Cleric/Druid/Sorcerer) and
subsystem-driven ones (Oracle mysteries, Witch hexes, Summoner eidolon, Magus arcana, Arcanist exploits,
Sorcerer bloodlines, Wizard schools, Cleric/Druid domains & nature bond, Inquisitor judgment swaps) hinge on
subsystem/choice changes the archetype model doesn't cover (only feature swaps + proficiency + spellcasting
override). Archetypes now span Fighter, Ranger, Rogue, Barbarian, Paladin, Bard, Alchemist (10 total).

**Prior — Archetypes: content batch (three more classes).** Added verified archetypes for Rogue
(**Thug**: Trapfinding→Frightening, Trap Sense→Brutal Beating; **Acrobat**: Trapfinding→Expert Acrobat,
Trap Sense→Second Chance), Barbarian (**Invulnerable Rager**: Uncanny/Improved Uncanny Dodge + DR →
Invulnerability, Trap Sense → Extreme Endurance), and Paladin (**Warrior of the Holy Light**: removes
spellcasting via `spellcasting: null`, replaces the `paladin-spells` feature with Power of Faith). All
verified against d20pfsrd. Archetypes now cover Fighter, Ranger, Rogue, Barbarian, Paladin (8 total). 3
golden tests (Thug swap, Invulnerable Rager DR swap, Warrior-of-the-Holy-Light casting removal) + the
content-integrity check; 610 pass. Browser-verified the barbarian picker and the Invulnerability swap.

**Prior — Archetypes: model extended for proficiency + spellcasting.** The archetype model now covers
weapon/armor proficiency and spellcasting changes, not just feature swaps. `ArchetypeDef` gained
`proficiencies?: { weapons?:{add?,remove?}, armor?:{add?,remove?} }` and `spellcasting?: SpellcastingDef |
null` (omit = keep, `null` = remove casting, a def = replace). Engine: a new `effectiveClass(klass, dec)`
applies the whole archetype (features + proficiencies + spellcasting) **once**, at `classBreakdown` time and
to the primary class, so every consumer (proficiency ctx, the per-class spellcasting/caster-level reads, the
progression) sees the effective class; `classFeaturesUpTo` no longer re-applies it. Content: **Skirmisher
(Ranger)** — removes spellcasting, grants Hunter's Tricks (verified vs d20pfsrd). Tests: golden (Skirmisher
casts nothing vs a standard ranger; gains Hunter's Tricks at 5) + a unit test on `effectiveClass` for
weapon/armor add-remove and a spellcasting override; 607 pass. Browser-verified the ranger archetype picker
and no caster level. **Note (since superseded):** armor proficiency was recorded but not consumed by
the engine when this was written — it is now (see the Resume-here note); arcane spell failure is
still display-only, and class-skill changes remain unmodeled — so archetypes that also alter
domains/slots/skills (e.g. Cloistered Cleric) aren't shippable accurately yet. **⚠ resolve.test.ts is being
edited by a parallel session (reorder churn); this commit deliberately excludes it — the new archetype tests
sit there uncommitted, to be committed once the other session lands.**

**Prior — Archetypes proof-of-concept (friend feedback #2).** The mechanism is in, scoped to Fighter as
a proof-of-concept per the user's choice. New `ArchetypeDef { classId, name, desc, replaces:[featureId],
grants:[LeveledFeatureDef] }` on `ClassDef.archetypes`; content in `src/content/archetypes.ts` — **Two-Handed
Fighter** and **Weapon Master**, verified against d20pfsrd (each swaps Bravery/Armor Training/Weapon Training/
Armor Mastery for its own abilities; our fighter model treats Armor/Weapon Training as single features, so
"replaces Armor Training 1–4" maps to the one id). Decision key `archetype`; `readDecisions` reads it;
`classFeaturesUpTo` drops replaced ids and folds in the grants (only the archetype attached to *that* class
matches, so multiclass/stale is a no-op). Class-step picker (Standard / archetypes) that clears on class
change; the swapped features flow through the Advancement preview + tooltips built in #3. 5 tests (golden
swap/restore for both archetypes + content integrity: replaces reference real feature ids, grant levels 1–20,
unique grant ids); 604 pass. Browser-verified the picker + swaps (L2 Shattering Strike, L3 Overhand Chop, L20
Weapon Mastery kept) and reversibility. **Scope/next:** other alterations (proficiencies, class skills,
spellcasting) are out of the current model; expanding to more classes/archetypes is content batching (verify
each vs d20pfsrd) — awaiting the user's review of the mechanism. This closes the friend-feedback batch (#5,
#1, #3, #4, #2 all addressed).

**Prior — Advancement preview + feature tooltips (friend feedback #3); larger text (#1).** The
Advancement table now shows the **full 1–20 progression**: rows above your current level render greyed and
read-only under a "Preview — what later levels bring" divider (a level-20 `resolve({...doc, level:20})`
memoised on the doc; a planning view, not a lock), and each **class feature is a hover/click tooltip** with
its rules text (name→desc map built from each class's `features1`+`features`). #1 (larger text): base 16px +
`font-size-adjust: 0.52` on the body so IM Fell English's small x-height reads ~18% larger everywhere,
Cinzel/MedievalSharp opting out. Both browser-verified (fighter-3: 20 rows, greyed future, Weapon Training
tooltip; no overflow). #4 reset buttons: added conditional "↺" resets — Basics scores→10, Skills clear
ranks, Advancement reset HP overrides, Feats clear all — each shown only when there's something to reset
(browser-verified all four). Remaining friend feedback: #2 archetypes (its own project — content+engine).

**Prior — Per-level feat prerequisites (Swedish-friend feedback #5).** Feat prerequisites are now judged
at the character level the feat is *gained*, not the final level. Before, options and the already-selected
checks used one `predCtx` at the target level, so a feat in your 3rd-level slot that needs BAB +4 counted as
legal if you'd reach +4 later — RAW requires prereqs met when the feat is taken. New `predCtxAt(dec, L)` in
resolve.ts rebuilds the context (abilities/BAB/caster level/feat set) at level L; the FEATS section now
memoises a context + option list per level and validates each slot's options and each placed feat against
its own `charLevel` (already on `FeatSlotKey`). UI (Feats.tsx): the picker's legality follows the slot being
filled (targeted slot, else the broadest slot at the highest level) with a caption "Prerequisites checked at
level N"; also fixed a stray pre-reskin blurple on the type-filter pill. 4 golden tests (illegal in L1 slot /
legal in L3 slot on a half-BAB wizard, the warn Issue, the no-warn case, level-1 no-regression); 599 pass.
Browser-verified: a wizard-3 with Weapon Focus in the level-1 slot shows "Requires BAB +1 — you have +0".
Remaining friend feedback, in order: #1 larger text, #3 advancement preview + tooltips, #4 reset buttons,
#2 archetypes (own project).

**Prior — Builder step order: Class → Race → Basics.** Reordered the creation steps so class and
race come before Basics (was Basics-first), so by the time you reach Basics the ability rows already show
racial modifiers and the alignment grid already knows any class constraint. The order is pure data —
`deriveSteps` in resolve.ts sets the array (also used only for issue-panel grouping); `resolve()` itself is
order-independent (a pure function of `doc.decisions`), navigation is direct tab-clicks (no Next/Prev
walker), tests assert step *membership* not sequence, and nothing is persisted — so this is a ~4-line change:
the array + `Builder.tsx` now opens on `steps[0]` (was hardcoded `'basics'`). The race-owned floating +2
ability bonus stays rendered in Basics (per decision). 595 tests + tsc + build green; browser-verified the
tab order and that a character opens on Class.

**Prior — Candlelight dark variant + Light/Dark/System switch.** Parchment now has a full dark
counterpart and a theme switch. **Theme mechanism:** the rendered theme is `data-theme` on `<html>`
(`:root[data-theme="dark"]` in nocturne.css/app.css); a controller `src/ui/theme.ts` holds the preference
(`system|light|dark` in `localStorage['pathmaker:theme']`) and resolves `system` from
`prefers-color-scheme` in JS (with a matchMedia listener to follow the OS live), so the CSS has no
media branch. A tiny inline script in `index.html` applies the same resolution before first paint (no
flash). `ThemeToggle.tsx` (a segmented Light/Dark/System control, `useSyncExternalStore`) sits in every
screen header (Roster, Builder, Play, Sheet — all `.no-print`); `main.tsx` calls `initTheme()`. **Candlelight palette:** tanned-leather ground `#2c2216`,
warm parchment ink `#e7d7b4`, ember accent `#cf5f47`, brighter gilt. The light theme *inverted* the tonal
ramps (100 deepest); the dark block returns them to **conventional order** (100 palest → 900 deepest) so
low-step-as-text / high-step-as-fill reads on a dark ground. The filled button uses its own
`--btn-fill/-2/-text/-edge` tokens per theme (deep ember on dark). **Texture fixes (both themes):** dropped
the coarse mottle layer (its non-integer `baseFrequency × 700` tile + mismatched filter region read as
*tiled* with a seam) and pinned the fiber's filter region with an integer `baseFrequency × 320 = 192` for
seamless `stitchTiles`; added a warm top **bloom** to the body ground; the dark theme uses a **subtler
grain** (gentle feComponentTransfer curve) so `overlay` doesn't muddy the leather. **Verified** all switch
paths (light/dark/system × OS light/dark, reload persistence, no-flash head script) and hand-checked dark
contrast (the browser scanner can't resolve `color-mix()`/`oklch()` — it false-flags `.text-muted`/warn/err;
hand-computed text-muted-on-panel = 4.29, ember button = 4.85, panel border = 2.01). Only genuinely-dim text
is the muted "Requires" line on *disabled* feat cards (intentional de-emphasis). 567 tests + tsc + build green.

**Prior — Parchment skin, "lean-in" pass (richer components + medium grain).** Building on the skin
below: the grain preset moved **subtle → medium** (`--tex-fiber` feComponentTransfer slope 0.7→1.15).
`.btn-primary` is now a **filled oxblood letterpress** button (gradient fill, pale text, hard bottom edge
in the deepest oxblood, uppercase Cinzel) and `.btn-secondary` a bordered vellum button — both pure CSS,
so all 65 button sites upgraded at once. New **`.pick`** card class (in nocturne.css) gives every
selectable option an always-on border + paper grain, with a rich chosen state (oxblood border + wash +
3px inset rule); variants `.is-clickable`, `.is-warn`, `.is-empty` (dashed cue for empty feat slots),
`.is-marked` (chosen-but-not-previewed), `.is-disabled`. Converted the ~13 inline "invisible-ring" cards
to it across `bits.tsx` (OptionCard), Race (list rows + heritages), Class (list rows + EvolutionStepperRow),
Feats (slots/options/traits/granted), Spells (slot counts + list), Equipment. Fixed two placeholder texts
that used now-light dark-index neutrals (`neutral-600/700` → `500`: Feats "Empty", Basics float button).
**Play mat:** its ~11 section panels were a bare `surface` tint indistinguishable from the ground on a
light theme — replaced the repeated inline `surface/radius/padding` with a **`.mat-panel`** class (warm
26%-ink rule + gilt inner hairline + drop shadow + grain) so each reads as a framed card laid on the page.
**Verified:** 567 tests + tsc + build green; browser contrast-swept Race/Class/Feats/Skills/Spells/Basics
— zero real low-contrast text (filled-button text measured 6.75 against its own gradient; the scanner's
1.06 "hits" on buttons are a known blind spot — it can't read `background-image` fills). Still no theme
toggle / page-turn / dark variant (unchanged scope).

**Prior — Parchment skin (visual reskin, replaces Nocturne; skin-only).** The whole app moved from
the dark "Nocturne" look to an aged-book **Parchment** identity — retuned tokens + fonts + procedural
texture, no layout/JSX/interaction changes. In `src/styles/nocturne.css`: base tokens are now daylight
vellum (bg `#ece0c8`, ink `#3a2c1a`, **oxblood** accent `#8a2f24`, gilt second accent); three
self-hosted OFL faces via `@font-face` (Cinzel headings, IM Fell English body, MedievalSharp labels →
`--font-label`, files in `src/styles/fonts/`, Vite-bundled — the Inter CDN `@import` is gone); a
**procedural SVG-feTurbulence** paper grain ("subtle" preset) baked into `body`, `.card`, `.dialog`
backgrounds via `background-blend-mode`. **Key move:** the three tonal ramps are **inverted** (100 =
deepest … 900 = palest) because the app was built on a dark theme that uses low ramp steps as
*foreground text* and high steps as *fills* — inverting flips every foreground/fill pairing together so
the light theme stays legible without touching ~70 component sites. Fixed alongside: dialog-backdrop
scrim kept dark (ramp-independent), scrollbar thumb + `.micro` re-pointed for the inverted ramp,
warn/err semantic colours darkened for paper, ~16 hardcoded UI colours routed through tokens
(near-white hairlines → `--color-divider`, blurple fills → accent tint), SheetPreview's dead `Inter`
ref → `--font-body`. **Verified:** 567 tests + tsc + build green; browser contrast-swept Basics/Race/
Class/Skills/Advancement/PlaySheet/SheetPreview/Roster — **zero elements below 3.0** (e.g. point-buy
readout 1.55→7.03 after inversion); warn tag 12.8, err 15.8. Two OFL/CC-BY credit line added (footer
copy pending). **Not done (by the skin-only scope decision):** no theme toggle (parchment is the only
look, Nocturne replaced), no page-turn transitions, no dark "candlelight" variant — all easy follow-ups.
Screenshots wedge in the preview pane, so verification was DOM/contrast-measurement based.

**Prior — favored-class alternative bonuses (selectable + tracked).** The per-level favored-class
reward, previously just +1 HP / +1 skill rank, now offers each core race's **alternative** as a third
option. `FavoredClassBonusDef { desc, fraction? }` on `RaceDef.favoredClassBonuses` (keyed by class id);
authored for all **7 core races × 11 CRB classes** (77 entries, verified against raw d20pfsrd — the
`FCB_ALT` table in `races.ts`). The `fcb` decision value gained `'alt'`; `resolve.ts` counts the
alternative picks on favored-class levels (excluded from the HP/skill counts, so taking it gives up that
level's HP/skill) and exposes `Sheet.favoredClassAlt { className, desc, count, fraction?, whole }` — the
tracker does the fractional math (`whole` = count ÷ fraction, floored, for +1/N bonuses). The Advancement
step adds a "Racial alt" option to the per-level FCB select (only when the race×favored-class has one) and
a readout: e.g. "+1/6 of a new rogue talent … Taken ×6 — 1 complete (0/6 toward the next)". 5 tests
(golden: +1/6 accumulation, whole-per-pick, HP given up, none-taken/no-table; content: all 7×11 well-formed).
Browser-verified a human rogue 6 (×6 → 1 complete talent). **Scope:** these are *tracked*, not folded into
stats — most FCB alternatives are fractional accumulators, content ("one extra spell known"), or narrowly
situational, so the sheet counts them and shows the accrued whole rather than computing each into a stat.
Non-core races have no table yet (pure data to extend).

**Prior — spell-like abilities computed.** Each racial/heritage SLA on the play mat now carries its
**caster level** (= the creature's HD / character level) and, when the named spell allows a save, its
**save DC** (10 + spell level + Charisma, the ability racial SLAs use), and links to the catalog spell.
`SpellLikeAbility` gained `casterLevel`, `spellId?`, `saveDc?`; a `slaExtras()` helper in `resolve.ts`
slugifies the SLA name (stripping apostrophes so "Bear's Endurance" finds `bears-endurance`), looks it
up in `spellById`, and fills those fields — `gatherInnate(dec, level, chaMod)` now takes the level and
Cha. The play mat shows "CL N · save DC X" and makes the name open the spell's card when we have it;
SLAs whose spell isn't in the catalog (continual flame, misdirection) stay caster-levelled but unlinked.
4 golden tests (link + CL, CL scales with level, DC = 10 + level + Cha, graceful no-catalog case);
browser-verified a Musetouched aasimar 5 (Glitterdust → **CL 5 · save DC 15**). This closes the
"spell-like abilities (not computed)" bucket item — their *effects* are still the named spell's (utility
spells with nothing further to compute), but the numbers a player needs at the table are now derived.

**Prior — movement modes computed.** A swim or
climb speed now grants its **+8 racial bonus on Swim/Climb** automatically, derived from `race.speeds`
in `collectEffects` — this *fixed real gaps*: undine, gillman, grippli, merfolk, and vanara all had the
speed but never authored the bonus (only lizardfolk did, whose now-redundant trait effect was removed
so it stays +8 rather than doubling). And **medium/heavy armour or load now slows every movement mode**,
not just the land speed (`reduceMode` applies the same one-third step: fly 60 → 40, swim 30 → 20). 5
golden tests; browser-verified an Undine (Swim **+7** = −1 Str + 8 racial) and the Strix fly-reduction.

**Remaining "descriptive-by-nature" items stay descriptive by design** (not gaps — poor fits for
computation): **racial favored-class alternative bonuses** are mostly fractional accumulators (+1/6 of a
discovery), spellbook/known-list additions, or narrowly situational — the two universal options (+1 HP /
+1 skill rank) are already the FCB choice, and the alternates are surfaced in prose; **spell-like
abilities** are already pool-tracked (uses/day, reset on Rest) and their effects are utility spells
(daylight, alter self) with no stat to compute; **fly maneuverability** yields +0 for the only playable
flyer (strix, average). These are documented rather than half-modelled.

**Prior — variant heritages (Aasimar + Tiefling).** Both races now carry their full ARG heritage
tables — a race-level "pick one" that swaps the default ability spread, the 1/day spell-like ability,
and the two skill bonuses. New `HeritageDef` on `RaceDef.heritages`, plus `RaceDef.heritageReplaces`
(the default Skilled + SLA trait ids a heritage supersedes). Decision key `heritage`. In `resolve.ts`:
`chosenHeritage()` helper; `finalAbilities` uses the heritage spread over the race default;
`activeRacialTraits` suppresses the replaced traits; `collectEffects` adds the heritage skill bonuses;
`gatherInnate` swaps in the heritage SLA (`sla:heritage:<slug>`); the ability breakdown attributes the
bonus to the heritage; a `heritage` choice slot appears in the race step. Content authored + verified
against raw d20pfsrd: **6 Aasimar** (Idyllkin/Angelkin/Lawbringer/Musetouched/Plumekith/Emberkin) and
**10 Tiefling** (Faultspawn/Grimspawn/Foulspawn/Pitborn/Hellspawn/Spitespawn/Shackleborn/Hungerseed/
Motherless/Beastbrood) — each with its exact ability mods, alt skills, and alt SLA. Race builder step
renders a heritage picker (ability-spread + SLA badges, single-select, clear-to-default). 16 tests
(golden: Angelkin swap, default fallback, Pitborn, slot presence; content: well-formed + counts).
Browser-verified an Angelkin aasimar (play sheet SLA → Alter Self; picker shows "+2 STR, +2 CHA") and
switching to Musetouched live-bumped Initiative +0 → +1. **Scope note:** Perform maps to Perform
(oratory) since the app splits Perform; the heritages' custom flavor traits (physical features) stay
descriptive — the mechanical spread + SLA + skills are what's computed.

**Prior — racial natural attacks (first of the "descriptive-by-nature" bucket).** The four playable
races with natural attacks now get computed attack lines instead of prose: **Lizardfolk** (bite 1d3 +
two claws 1d4), **Tengu** (bite 1d3), **Changeling** (two claws 1d4), **Kitsune** (bite 1d4, true form
only). New `NaturalAttackDef` on `RacialTraitDef.naturalAttacks` (so an alt-trait that replaces the
trait takes the attack with it); `AttackLine.slot` gains `'natural'`; `PlayState.naturalWithWeapon`
declares "also swinging a weapon this round". Engine helpers in `combat.ts` — `naturalAttackDamageDie`
(size-steps the die for Small), `naturalStrMultiplier` (1½× a *sole* natural attack, 1× primary, ½×
secondary/with-weapon), `naturalAttackPenalty` (−5, or −2 with Multiattack), `naturalPowerAttackScale`
— feed a `naturalAttacks()` builder in `resolve.ts` that appends lines to `sheet.attacks` (full melee
bonus, no iteratives; Power Attack folds in). Play sheet renders them with a `natural` tag and a
`+ weapon` toggle (shown only for characters that have natural attacks) that flips them all to
secondary. 11 tests (5 combat unit, 5 resolve golden, 1 content); verified against raw d20pfsrd
(lizardfolk bite is 1d3 = "two size categories lower"); browser-verified a Lizardfolk 3 (bite +6 1d3+3,
claws ×2 1d4+3; `+ weapon` → +1 / ½ Str) and a Tengu 3 (sole bite +5 1d3+3, 1½× Str). **Scope:** this is
the character's *own* racial natural attacks — the eidolon's attack evolutions and full monster-race
statblocks (a companion/monster sheet) remain descriptive.

**Prior — metamagic damage/DC payoff.** The slot-cost model (below) now also computes the numbers
metamagic changes. In `engine/dice.ts`, `rollDamage(formula, rng, meta)` takes `MetamagicDamageMods
{ empower?, maximize? }`: **Maximize** sets every die to its max face, **Empower** adds half the
normally rolled dice (both together = "maximum result plus half a normal roll", per the feats); flat
modifiers are untouched — the documented simplification. `DamageRoll` gained `empowerBonus`/`maximized`
so the roll log reads e.g. `9d6 → 6+6+6+6+6+6+6+6+6 · maximized` = 54. In `content/metamagic.ts`,
new `dcSpellLevel(base, metaIds, heightenTo?)` returns the level used for the **save DC** — only
Heighten raises it (Empower/Maximize/etc. raise the *slot*, never the DC). `PlaySheet.tsx` wires both:
`rollDamageFor` takes the mods and tags the log; the damage roll button shows `✦` (maximized) / `½+`
(empowered); every prepared spell and the spontaneous tool now show a concrete **save DC** =
`10 + casting ability + dcSpellLevel + matching Spell Focus`, which rises when you toggle Heighten.
Also **fixed** `effectiveSpellLevel`: Heighten's delta now stacks on top of flat metamagic (Heighten-to-5
on a 3rd-level spell + Maximize = an 8th-level slot, was mis-counted as 6). Unit tests in
`dice.test.ts` + `content.test.ts`; browser-verified both modes (sorcerer 9 Fireball: Maximize → 54,
Empower → dice+half, DC held at 18; Heighten→L4 raised DC to 19 / spent a level-4 slot. wizard 9
prepared Fireball in a level-5 slot: Heighten raised DC 18→20, Heighten+Maximize warned "needs a
level-8 slot").

**Prior — metamagic slot-cost computed** (commit `a3244e1`). `content/metamagic.ts` holds the nine
Core metamagic feats with their slot-level adjustments + `effectiveSpellLevel`; `Sheet.feats` exposes
the active feat set; `PlayState.preparedMeta` records metamagic applied to a prepared spell (optional —
no migration). **Spontaneous** casters get a "Cast with metamagic" tool (pick a known spell, toggle
owned feats, Heighten takes a target level; **Spend** expends a slot of the raised effective level,
blocked over-cap or when no such slot is free); **prepared** casters get, per slot, an opened-up pool of
lower-level spells (tagged with their base level) plus metamagic chips, showing effective level and
warning when it won't fit.

**Remaining metamagic simplifications (deliberate):** Empower/Maximize apply to the spell's *dice*, not
to flat per-level modifiers (e.g. Magic Missile's +1s, Cure's +CL bonus stay as printed); non-numeric
metamagic (Enlarge/Extend/Widen/Silent/Still/Quicken) still only change the slot, with their prose
effect left to the player.

**Every computed-feat gap the effect model can express is now closed** — including the two that needed
special gating (Intimidating Prowess, metamagic). No descriptive-only feats remain in scope.

**Prior — Intimidating Prowess computed** (commit `aab12a8`). Adds the Strength modifier to Intimidate
on top of Charisma — an ability-*modifier*-as-bonus gated in the skill loop (`resolve.ts`) where `mods`
are known (like Fleet/Shield Focus). One `untyped` contribution on `skill:intimidate`, shown as
"Intimidating Prowess (Str)" in the breakdown. Golden test; browser-verified a Str 16 Fighter 1 at
Intimidate +7.

**Prior — eidolon evolution pool** (commits `4327f73`, `e9c4e3a`). The last of the four different-in-kind fill-ins,
and the only one that added a new engine capability rather than content. A **point-buy** subsystem: a
new `eidolon-evolutions` `ClassChoiceKind`; the summoner spends a per-level pool on evolutions costing
1–4 points each. `EIDOLON_EVOLUTIONS` (all 48 APG evolutions with cost, min summoner level, and
base-form gate) + `EIDOLON_EVOLUTION_POOL` (Table 2-9) in `subsystems.ts`; `EvolutionDef` in
`model.ts`; `pointBudget`/`pointsSpent` on the `ChoiceSlot`. In `resolve.ts`, `evolutionPool(level)`
sizes the pool, `classChoiceOptions` (now level-aware) marks each evolution legal/illegal by level +
chosen base form, and the class-choice slot loop special-cases the point-buy: it sums selected costs
and raises info (points unspent) / warning (over pool, or illegal picks) issues instead of the generic
"choose (x/count)". The Class step shows a live **spent / budget points** counter (warn-colored when
over) and per-option `◆ N pts` badges. 3 content + 2 golden tests; browser-verified a quadruped
Summoner 8 (counter read 7/11, correct level/form gating). **Verify-don't-guess earned its keep twice:**
the pool table I remembered (3,4,5,6,6,7…) was wrong — two sources agreed on the real
**3,4,5,7,8,9,10,11,13,14,15,16,17,19,20,21,22,23,25,26**; and I read the AoN evolutions page in-browser
to pull all 48 evolutions when the WebFetch summarizer kept dropping the structured data. **Multi-take
now fully supported** (commit `e9c4e3a`): repeatable evolutions (Ability Increase, Skilled, Claws…)
store one array entry per purchase and render with a stepper (`− n +`); one-shot evolutions keep the
take/remove toggle. Options carry `meta.multi` so the UI picks the control; the point-buy sums cost per
occurrence. Browser-verified the stepper (Ability Increase 2→3 moved the counter 5/11→7/11, persisted as
a duplicate id). No simplifications remain in the eidolon subsystem.

**All four different-in-kind subsystem fill-ins are now done** (witch patron spells, alchemist grand
discoveries, bloodline arcana/bonus spells, eidolon evolution pool). No known descriptive or
subsystem-data gaps remain in the class content.

**Prior — bloodline arcana & bonus spells** (commit `e6a1845`). `SORCERER_BLOODLINE_SPELLS`
(`source-features.ts`) gives all 6 CRB bloodlines their arcana (level 1) + 9 bonus spells at
**3/5/7/9/11/13/15/17/19**; `BLOODRAGER_BLOODLINE_SPELLS` gives all 10 ACG bloodlines 4 bonus spells at
**7/10/13/16**. **Bloodragers have no bloodline arcana** (only sorcerers do) — confirmed by reading the
raw class page in-browser. Injected off the existing `bloodline` choice alongside the bloodline
*powers*. All 94 bonus spells cross-checked; 2 coverage + 2 golden tests; browser-verified.

**Prior — alchemist grand discoveries** (commit `fff6b94`). `GRAND_DISCOVERIES` (`subsystems.ts`) is the
six-option 20th-level capstone (Awakened Intellect +2 Int, Eternal Youth, Fast Healing 5, Philosopher's
Stone, Poison Touch, True Mutagen +8 natural armor & +8 Str/Dex/Con / −2 Int/Wis/Cha), wired as a
level-20 `grand-discovery` choice — a flat `Opt[]` + `ClassChoiceDef`, so the engine emits a
`grand-discovery-L20` slot. Coverage + golden test; browser-verified in the Class step.

**Prior — witch patron bonus spells** (commit `ed4446c`). `WITCH_PATRON_SPELLS` (`source-features.ts`)
gives all 10 patrons (agility, animals, deception, elements, endurance, healing, plague, shadow,
strength, winter) their bonus spell added to the witch's list at **2/4/6/8/10/12/14/16/18** (spell
levels 1st–9th), via a compact `patron(...)` helper injected in `resolve.ts` off the level-1 `patron`
choice. Cross-checked two sources including off-Core picks (elements→vortex, endurance→miracle,
winter→polar midnight) — descriptive spell references, so no catalogue entry needed. Coverage +
Winter golden test; browser-verified in the Advancement table.

**Prior — shifter aspect abilities** (commit `a709375`). `SHIFTER_ASPECT_ABILITIES` gives all 10
aspects (bear, bull, eagle/Falcon, frog, lion, monkey, snake, stag, tiger, wolf) their Minor/Major
forms and 8th/15th-level improvements at **1/4/8/15**, injected off the level-1 `aspect` choice.
**No subsystem selector is descriptive-only anymore** — every remaining gap is spell-list or pool
data, not flavor text.

**Prior session — play-mat UX, trait validation, and a subsystem-content pass**
(commits `77bb2ab` → `3d0329a`). The subsystem-content pass closed out the "descriptive" gaps we
found by walking the subsystem lists:
- **Every class now has its own subsystem list — no cross-class reuse.** Authored `SLAYER_TALENTS` +
  `SLAYER_ADVANCED_TALENTS` (keyed off studied target), `INVESTIGATOR_TALENTS` (inspiration / studied
  combat), and `SHAMAN_HEXES` (Wisdom-keyed general hexes + a Witch Hex option) — replacing the old
  rogue-list / witch-list reuse. All in `subsystems.ts`, verified against d20pfsrd, core-scope subsets.
- **Every source-feature progression is authored and coverage-tested now.** `BLOODRAGER_BLOODLINE_POWERS`
  (10 bloodlines, 1/4/8/12/16/20), `SHAMAN_SPIRIT_ABILITIES` (10 spirits, 1/8/16/20 — spirit / greater /
  true / manifestation), and the two missing cavalier orders (Flame + Star, so `CAVALIER_ORDER_ABILITIES`
  now covers all 7 at 2/8/15) join the sorcerer-bloodline list in `source-features.ts`, injected into the
  advancement progression by chosen source via `sourceFeatures` (resolve.ts). The two **oracle**
  source-features are authored too — `ORACLE_FINAL_REVELATIONS` (all 10 mysteries' fixed 20th-level
  capstone) and `ORACLE_CURSE_ABILITIES` (all 6 curses deepening at 1/5/10/15) — as are **wizard
  arcane school powers** (`SCHOOL_POWERS` — two at 1st + one at 6th/8th, all 8 schools + universalist),
  all replacing their generic placeholders. Domain granted powers were already authored
  (`DomainDef.powers`). No source-feature list is descriptive-only. Each has a **coverage test** (every
  option id maps to abilities, so a new source can't silently fall back to the generic feature) + a
  golden progression test.
- Also corrected stale Phase 2 notes (arcanist/vampire-hunter caster tables are verified and filled;
  vampire-hunter has a full feature progression).
- **Play sheet space savings** (`PlaySheet.tsx`): the Running-effects add form folds behind an
  Add/Close toggle (its selects size to content instead of each stretching to its own row); the HP
  card moved Temp HP / Nonlethal up beside the HP number; Saving throws folded into the At-a-glance
  panel as a vertical stack, dropping the standalone panel plus the vs-DC field and the natural-20 note
  (the `saveDc` plumbing in `rollSavingThrow` was removed with it).
- **Play sheet section reorder** (`PlaySheet.tsx`): section order is now Attacks → Spells → Resources
  → Conditions → Skills → Senses (Spells pulled up right below Attacks; Resources/Conditions moved
  above Skills).
- **Builder trait validation** (`resolve.ts`): an `info` issue fires when fewer traits are selected
  than the budget (2, or 3 with a drawback) — "Choose N more trait(s)"; five golden tests cover the
  counts, the drawback bump, and that over-budget still errors.
- **Just before that**, a full multi-list spell-level audit + list-membership cleanup closed the
  spell-correctness backlog (per-list levels via `levelByList`; mass cures dropped from druid; Wail of
  the Banshee off the base cleric list but still Death/Repose-domain-reachable; Blindness cleric-3).

**Earlier — the "just more data" breadth pass is COMPLETE.** The content catalogues were worked to
core-scope coverage in order, each verified and test-gated:
- **① Feats** — the whole CRB list (~173 feats). Simple/Martial Weapon Proficiency were wired into
  `proficiencyCtx` so they actually clear the −4 non-proficiency penalty.
- **② Spells** — common-spell breadth (~130 → ~270). Per the user's scope choice this is the common
  spells players reach for at each level/list, **not** the exhaustive ~500. The five ability-boost
  buffs, Longstrider, the Heroism line and Good Hope are computed; Shocking Grasp / inflict-wounds /
  Sound Burst / etc. carry damage hooks.
- **③ Subsystem option lists** — flagship pick-lists rounded out to solid core coverage (descriptive,
  no engine numbers).
- **④ Traits & equipment** — common core/APG traits + the full Core armor table and a fuller
  adventuring-gear list.

Scope boundary was the Core Rulebook plus the named expansions already in (UC firearms, APG classes);
splatbook-wide breadth stays out. **A note for next time:** the WebFetch summarizer corrupts details
(it mis-stated Stunning Fist's BAB and invented prerequisites), so verified metadata was authored from
knowledge and fetches used only as a completeness cross-check.

**All five roadmap phases are done and committed.** Pathmaker covers the full arc: build a character
1–20, play it at the table (HP, spells, pools, conditions), run the clock (rounds, timed effects,
rest), and track consumables/charges/encumbrance live. Since the phases closed: magic items and
per-weapon combat — **feat parameters** (Weapon/Skill/Spell Focus store their chosen weapon/skill/
school), **masterwork & magic enhancement**, **named weapon and armour special abilities**, the
**worn-item catalogue** with body slots enforced, **Power Attack and two-weapon fighting** as
play-sheet toggles, and **multiclass**.

**What's left is not "just data."** The blocked-on-verification list is empty — every item held for an
untrustworthy source has been resolved. The open backlog is deliberately out-of-scope classes and
races (Vigilante/Omdura, Occult/Alternate/NPC/Unchained, monster/advanced races) and the fidelity
gaps that need engine work — now being worked in priority order. **Done: Improved Critical** (threat
range doubles on the attack line, reusing the keen hook, no stacking) and **Shield Focus / Greater
Shield Focus / Fleet** (the conditional feats, gated in `resolve` where equipped shield and armour
weight are known — Shield Focus folds into the shield's bonus, Fleet adds +5 ft in light/no armour). **Bonus domain /
specialist-school spells are now a distinct, restricted slot** (not the old +1-to-the-count): the
`CastingBlock.bonusSlot` carries a domain slot (allowed spell ids per level, unioned across the
chosen domains) or a specialist-school slot (spellbook filtered by the specialty school), and the
play tracker renders that extra slot with its filtered picker. Domain lists are authored for all 33
domains (`DOMAIN_SPELLS`) and **complete** — all 33 domains × 9 levels are filled (a content test
pins it), after two batches added ~130 spells (the alignment lines, the elemental high-level line,
the creation/hand/word/shadow lines, the aligned dispels, the rune spells, and the domain utility
spells), taking the catalogue to **~400 spells**. **Per-list spell levels are now modelled** — `SpellDef.
levelByList` overrides the flat level where a spell differs by list (Hold Person is cleric/bard 2 but
sorc-wiz 3; Dispel Magic is druid 4; Fear/Hold Monster/Mislead/Break Enchantment/Suggestion/Hideous
Laughter are a level lower on the bard list). Both consumers — the builder's spell step and the play
sheet's prepared pool — file a spell at its per-list level via `spellLevelOn`. The nine clearest
divergences are corrected; a broader audit of every multi-list spell is the remaining tail.

**The engine-fidelity queue is clear and the descriptive-by-nature bucket is essentially done** —
Improved Critical, Shield Focus/Fleet, bonus domain/school slots, per-list spell levels, the metamagic
damage/DC payoff, racial natural attacks, the Aasimar/Tiefling variant heritages, the swim/climb +8 /
armour-slows-all-modes movement rules, spell-like-ability caster level + save DC, and the core-race
favored-class alternative bonuses (selectable + tracked) are all in. What deliberately stays descriptive:
spell-like-ability *effects* (the named utility spell — the numbers are derived), FCB alternatives for
*non-core* races (pure data to extend when wanted) and the fold-into-stats step for the clean FCB ones,
fly maneuverability (+0 for the only playable flyer), darkvision, and the heritages' flavor traits.
What's left as opt-in scope is the deliberately out-of-scope classes/races (Vigilante, Omdura, Occult/
Alternate/NPC/Unchained; Kasatha, monster-tier races) and the content long tail (spells, splatbook feats).
Eidolon attack evolutions and full monster-race statblocks await a companion/monster sheet.

Everything below is the durable detail. When resuming, read this file, then `docs/DESIGN.md`.

## ▶ Content audit (2026-09-21 → 2026-09-22)

Every content catalogue and every rules table the engine computes from was checked against the
published source (d20pfsrd, and Archives of Nethys where d20pfsrd is incomplete). Twenty-four
passes, commits `6729349`..`3cd1e6c`. **Twenty-one turned up something to fix; three were already
correct** (races, equipment, magic item pricing). Nothing in `src/content/` is unaudited, and neither
is the text the engine generates, the strings the UI assembles, the arithmetic behind either, or the
play state the mat keeps between rolls.

| Pass | Result |
| --- | --- |
| Traits | **1 fabricated entry** (`Frail` is not a published drawback) + 4 wrong texts; drawbacks rewritten |
| Feats | **8 unenforced prerequisites** — 7 fighter-level gates and Leadership; 4 wrong requirement texts |
| Spells | **32 wrong save lines**; school and buff durations clean across all 642 |
| Archetypes | **1 unenforced race restriction** (Spellbinder is elf only); internally clean across 125 |
| Races | clean — all 40 ability spreads, sizes and speeds |
| Equipment | clean — all 163 items (81 weapons, 18 armours, 64 gear) |
| Subsystems | **2 wrong options** (arcanist Energy Shield, slayer Swift Poison); no inventions |
| Deities | values all correct, but **2 core gods missing** from the roster (Asmodeus, Cayden Cailean) |
| Class chassis | **magus BAB wrong**, plus a spurious good Will on cavalier and bloodrager |
| Magic item pricing | clean — 19 weapon abilities, 15 armour abilities, 50 wondrous items, engine formula |
| Spell slot tables | **1 wrong cell in 240** (bard's 20th-level 6th-level spells known) |
| Skills / conditions / metamagic | skills and metamagic clean; **`panicked` wrong in both directions** |
| Companions | all 60 table rows clean; **3 animal companions wrong** (octopus, saber-toothed cat, giant scorpion) |
| Class features | 25 of 31 classes clean; **hunter missing 5 features**, skald 3, shifter 2, plus an invented deed |
| Archetype swaps | **17 wrong or missing trades** across 125 archetypes, including one that doubled a barbarian's DR |
| Source features | 241 abilities + 184 bonus spells; **2 cavalier order bugs**, 1 invented aspect name, 1 dropped qualifier |
| `features1` fallback | **drifted in 26 of 31 classes and was on screen**; deleted, and the warpriest gained its orisons |
| Playstyle prose | **4 false rules claims** in authored advice, two contradicting our own data |
| Spell tactics | 223 overrides, all real and all load-bearing; **7 mis-roled**, incl. 4 death spells called blasts |
| Generated text | export numbers match the sheet; **3 plural/agreement defects** in issue messages |
| UI strings | **2 rules formulas living in the view** (lifting figures, armour speed) + 1 fabricated plural |
| Engine rules math | attack, progression and pool formulas clean; **7 defects** in AC, CMD, encumbrance, carrying capacity and two rule floors |
| Play-sheet state math | actions, pools, slots, timers and dice clean; **5 hit-point defects** (death at max hp, two states in one label, nonlethal inert, healing ignoring it, rest a full heal) + Extend Spell ignored |
| Companion stat block | hp, AC, saves, CMB/CMD, tables and the familiar's derivations clean; **Multiattack applied without its requirement and its alternative missing**, an ability listed at two strengths for 4 creatures, familiar Hit Dice off the wrong level |

### What the pattern was

**The field nobody computes is the field that rots.** Spell *school* drives Spell Focus and a
specialist's opposition schools, and was perfect across 642 spells; the *save line* is display-only
and was wrong 5% of the time. The same split held everywhere: numbers the engine consumes were
overwhelmingly right, while prose, stated-but-unenforced restrictions, and one-off display strings
drifted.

**A stated requirement with nothing enforcing it is the most dangerous shape.** It reads as correct
in the data and silently does nothing in the engine. That covers the feat prerequisites, the elf-only
Spellbinder, and the drawback whose missing id still granted its third trait slot.

**A golden is only as trustworthy as the source it was written from.** The magus BAB bug survived
because a test named *"Magus: full BAB (+1 at 1st)"* asserted it. When a value looks wrong, distrust
the test too.

**A catalogue can be entirely accurate and still be wrong by omission.** The deities were the only
pass where checking the roster mattered more than checking the rows.

**My own scope claim was the last thing to verify.** After twelve passes I told the user everything
auditable had been audited; the companions had not been, and neither had the class features. Treat
"what is left?" as a question to answer from the file list, not from memory of what was done.

**A rule with a condition on it is two rules.** Multiattack appears in the companion tables as a
single word, and the engine treated it as one: apply the feat. The published entry is a conditional —
the feat *if the creature has three or more natural attacks*, and **a second attack with its primary
natural weapon at −5 if it does not** — so the one word carries two different benefits, and the
common case (a wolf, a boar, a quadruped eidolon) was the one that had never been implemented. When a
table cell names an ability, read the ability's own text before believing the cell.

**State math is rules math, and it had been left in the view.** The play mat's hit-point block
computed its own thresholds, and the one it got wrong was the one nobody checks at the table until it
matters: it called a character dead at −(maximum hit points) rather than at a negative total equal to
the Constitution score, so a 10th-level fighter was reported alive at −50 when they had died at −14.
The lesson is the same one the UI-string pass taught, one layer deeper: a number the view derives is
a rule the engine does not own.

**A field nobody reads is a rule nobody implements.** Nonlethal damage had a labelled input, was
saved with the character, and drove nothing at all — no staggering, no knockout, no becoming lethal
at maximum hit points, and no removal by a cure. The tell was that the *only* thing it did was
display itself.

**A convenience that quietly replaces a rule.** Rest zeroed the damage, which is a generous bug: it
never looks wrong on screen, and it deletes the decision natural healing exists to force — whether
the party can press on tomorrow. 1 hit point per level a night is the rule, and "clear all damage"
is still one click away where it belongs.

**A rule the code knows in one place and forgets in another.** Two of the AC defects were not
ignorance of the rule — the engine applies "you lose your Dexterity *bonus*, not your penalty"
correctly for blinded and stunned, and then flat-footed AC dropped the modifier outright, so a
clumsy character's flat-footed AC came out *better* than their real AC. When the same rule is
expressed twice, check both expressions; the second one is where it is wrong.

**A whitelist of what survives is a bug waiting for new content.** Touch AC listed the two bonus
types that carry over, which silently dropped every AC *penalty*: a blinded character was exactly as
hard to touch as an alert one. The published rule is the other shape — "your AC doesn't include any
armor bonus, shield bonus, or natural armor bonus … all other modifiers apply normally" — so the code
now excludes three types and keeps whatever else exists. The same shape of find recurs through this
campaign: a warpriest lost its orisons to a whitelist, and a cavalier's orders were hidden behind
one.

**Half a rule is the easiest kind to ship.** A medium or heavy load slowed the character, which is
the visible third of Table: Encumbrance Effects; the max-Dex cap and the check penalty in the same
two rows were simply absent, as was the "use the worse figure, do not stack" clause that governs
them. Nothing looked missing, because what *was* there was right.

**The architecture rule is only as good as the sweep that checks it.** "The UI does zero rules
math" has been a stated invariant since the first design note, and two violations had been sitting in
the view: the printed sheet multiplied the maximum load for its lifting rows, and the Equipment step
kept its own copy of the armour speed reduction — making three copies of one formula, two in the
engine and one in a component. Both were *correct*, which is exactly why nobody noticed. A rule that
is never swept for is a rule that decays quietly; grepping the view for arithmetic on game numbers
took one command.

**A guard that never fires is not a guard.** The first version of the plural checks swept a set of
builds for badly-worded messages and passed — while never producing the over-full spellbook whose
message was one of the two known defects. Mutating the source proved the check was vacuous. Any test
that searches a generated corpus needs a companion test asserting the corpus contains the cases,
or it quietly becomes decoration.

**An invariant nobody tests is one refactor from being false.** The player's real name is excluded
from the AI export by a `privateToSheet` flag and two call sites passing `includePrivate: false`.
That was correct — and nothing enforced it, so a third export path would have leaked a real person's
name into text pasted into someone else's service. Privacy properties deserve a test precisely
because they are invisible when they work.

**When a correction table agrees with the thing it corrects, delete the row.** `spell-tactics.ts`
exists to override a structural classifier where school misleads it, and it promises to list only
the cases the rules get wrong. Fixing seven mis-roled spells turned every one of them into an
override that agreed with the fallback — so the fix was to remove them, not to re-role them. A
correction that corrects nothing is worse than absent: it hides the fact that the general rule
already handles that case.

**Prose with no source is still checkable.** `playstyle.ts` is authored opinion — there is no book
to diff it against, which is why it sat on the "unauditable" list for seventeen passes. But advice
about how a class plays makes *rules claims*, and a rules claim can be false: the barbarian's text
said rage leaves the Will save at its lowest when rage in fact raises it by +2, which our own rage
feature states one file away. **"No published source" means no line-by-line diff, not no audit** —
ask instead what the prose asserts, and check the assertions.

**A convention can be so well enforced that it hides the unenforced part.** The house style here is
tested hard: no numbers, noun phrases lower-case and unpunctuated, style clauses verb-led, every tag
covered by the typecheck. All of that passed while four sentences misstated the rules, because the
rule "quote no numbers" protects the prose from drifting against the engine and says nothing about
whether the words are true.

**A second copy of the truth is worse than no copy, and "the engine ignores it" is not the same as
"nobody sees it".** `ClassDef.features1` was a level-1-only duplicate of each class's features from
before the per-level progressions existed. `resolve()` had long stopped reading it — but the Class
step still showed it as the level-1 preview, and the Advancement tooltips preferred its text. It had
drifted in **26 of 31 classes**, including twelve that used different ids in the two lists, so the
copies could not even be compared mechanically. The remedy for a duplicate is deletion, not
reconciliation: when a field is "the fallback", check who actually reads it before assuming it is
dead, then remove it and let one list be the answer.

**An exemption in a golden is a place bugs live.** The class-feature golden skipped "orisons" and
"cantrips" globally as engine-owned. That exemption is what hid the warpriest having no Orisons
feature while its table prints one and it casts three of them. A whitelist entry should be as narrow
as the reason for it.

**An unexercised mechanism hides its own content.** The cavalier's order abilities were injected
into the advancement table by a code path no test touched, so a swapped pair of abilities sat there
for as long as the data existed. The fix for that is not a better catalogue — it is a test that
resolves a character and reads what the sheet shows.

**A summary is not a source.** Archives of Nethys prints a "Replaced Features" column beside every
archetype, which looks like exactly the data this pass needs. It is wrong in both directions — it
omits the Kensai's greater spell access and the Beast Rider's armour, and invents a sneak-attack
swap for the Knife Master and an aura of righteousness for the Divine Hunter. Every finding here had
to be confirmed against the archetype's own "This ability replaces X" sentence. **Where a site
offers a digest and the full text, audit against the text.**

**Fixing one catalogue can break another.** Four of the seventeen findings existed only because the
class-feature pass the day before had *added* features — the skald's song of the fallen, the
shifter's greater chimeric aspect, the hunter's companion-linked abilities. Nothing removed them, so
archetypes that should trade them away silently kept them. **After adding a class feature, grep the
archetypes for what should now be giving it up.**

**A gap is quieter than an error, and needs a different check.** Every earlier pass compared values
we held against values the book prints. The class-feature pass found almost nothing wrong with what
we held — it found eleven features we had never written down, which no value-for-value diff can
surface. Checking a catalogue means walking the *published* list, not ours.

### What was left behind

Each pass added goldens rather than one-off corrections, so these values are now pinned:

- The **class chassis** for all 31 classes (hit die, BAB, good saves, skill ranks, starting wealth).
- **Magic item pricing** end to end, including the engine formula and a check that no catalogue item
  escapes the priced list.
- **Spell slot and known tables**, plus the invariant that no spell level ever loses slots as class
  level rises — the guard that would have caught the bard cell on its own.
- **Skills, conditions and metamagic** in full, including both membership sets.
- Per-catalogue structural guards aimed at the silent-no-op shape: a misspelled id that removes
  nothing, a suppression prefix that suppresses nothing, an archetype that changes nothing.
- **All three companion advancement tables** cell by cell, plus every creature's size, natural
  armour and ability scores, and the milestone levels that distinguish the animal companion's
  progression from the eidolon's.
- **The Multiattack rule in both directions**, swept over every published animal companion — the
  feat exactly when there are three or more natural attacks and the extra attack exactly when there
  are fewer, never both — plus a no-duplicate-ability invariant over every companion at seven points
  in its advancement, and the Cat, Common attack line reproduced from the Bestiary.
- **Every hit-point threshold**, walked across the whole range from undamaged to well past dead, at
  more than one Constitution score — plus the nonlethal staggered/unconscious boundaries with and
  without temporary hit points, the overflow to lethal, and both natural healing rates.
- **Every published row of Table: Carrying Capacity** (Strength 1–29, all three columns),
  Tremendous Strength above it, Small ×¾, and the three lifting multipliers at a Strength the old
  table could not reach.
- **The AC invariants**: an AC penalty reaches touch AC; flat-footed AC never exceeds AC at any
  Dexterity, with or without a condition; armour and shield stay out of touch AC.
- **CMD's miscellaneous modifiers**: a dodge bonus adds, an armour bonus does not, an AC penalty
  does.
- **Encumbrance in both directions**: a load's cap and penalty when it is the worse figure, and the
  armour's when *it* is — which is what proves they do not stack.
- **Both floors**: 1 hit point a level at Constitution 3, and a human's extra skill rank surviving
  the 1-rank minimum.
- **The two formulas that were in the view**: the lifting figures against the published multipliers
  (over head ×1, off the ground ×2, drag ×5), and `armorSlowedSpeed` at 30→20 and 20→15, including
  that the resolved speed and the Equipment preview now come from the same helper.
- **The generated text's own properties**: the player's name never leaves the sheet in any export
  format (with a mirror test that the filter keeps the character's description), and no issue
  message writes a plural noun after a count of one, a singular after a count above one, a lazy
  "(s)", or a singular verb on a plural subject.
- **Every spell-role override**: the id must exist, the override may not agree with the structural
  rule it exists to correct, and no all-or-nothing death effect may be classed as a blast — the
  blaster advice promises half damage on a successful save, which those spells do not give.
- **The playstyle prose's rules vocabulary**: only real action types may be named, and no class may
  call a save weak that it is actually good at. Both checks would have caught a bug in this pass.
- **One list of features per class**: `features` equals its progression exactly, every class has
  level-1 features, nothing may reintroduce a level-1-only duplicate, and any class casting 0-level
  spells at 1st must name its cantrips or orisons.
- **Every source ability and bonus spell**: all 241 abilities across the eight source tables and
  all 184 bonus spells across the three spell tables, by name and level, plus a resolve-level test
  that a chosen source's abilities actually reach the advancement table.
- **Every archetype's swaps, in both directions**: a "Replaces X" claim must name something the
  archetype actually removes, and every feature in `replaces` must have a grant saying what stands
  in its place. The two directions catch different bugs — the first a feature that survives when it
  should not, the second a feature that vanishes with nothing explaining why.
- **All 31 published class tables**, as the Special column verbatim, checked so that every ability
  appears at the level it is first published at and every repeated pick falls on exactly the
  published levels. Where our data compresses a published line, a `FOLDED` map names the feature it
  folds into and a test asserts that target exists — so the compression is documented, not assumed.
- `Predicate` gained `{ level }` and `{ classLevel }`; `ArchetypeDef` gained `races`; `TraitDef`
  gained `classSkills`, `param` and `abilitySwap`; `SourceFeature` gained `effectsAt`.

### Scope note

**The audit campaign is complete — content, generated text, the view, the engine's own arithmetic,
the state the play sheet keeps, and the companion stat block.** The files that sat on this
list longest had no published source to diff against, and every one of them turned out to be
checkable anyway. Authored prose still makes rules claims (four of `playstyle.ts`'s were false). An
override table can be checked against the rule it overrides (seven of `spell-tactics.ts`'s 223 were
on the wrong side of it). Generated text can be checked for the properties it must have whatever it
says — plural agreement, no leaked ids, no private data. **"No source to check against" turned out to
mean "no line-by-line diff", never "no audit".** The last pass turned the method on the engine
itself, where the source to diff against is the rules text rather than a table, and found seven
defects in the places where a rule is expressed twice, listed as a whitelist, or implemented a third
of the way. What would extend this now is new content, not further checking of what is here. The reusable method, the per-source lookup traps and
the scraper pitfalls are recorded in the `content-audit-method` memory note.

## Phase 1 — Level-1 character creator: **complete**

Working, verified (60 tests passing, typecheck clean):
- **Roster** (create/duplicate/delete/import/export, empty state), **Builder** (all steps:
  Basics, Race, Class, Skills, Feats & traits, Spells, Equipment, Review), **Sheet preview**
  (screen + A4/Letter print).
- **Engine** (`src/engine/`): pure `resolve(doc) → { sheet, slots, issues, steps }`; typed-bonus
  stacking; predicate DSL; uniform choice slots; non-blocking validation; localStorage + migrations.
- **Content**: 31 classes (11 core + Warpriest + 12 base + 9 hybrid − see deferrals), 39 races
  (7 core + 16 featured + 14 uncommon + Android/Gnoll/Lizardfolk), ~20 core feats, level 0–1 spells, sample
  traits, core equipment, ~20 deities.

### Key conventions / decisions (don't relitigate without reason)
- **Nothing locks.** Changing an earlier choice never destroys a later one; conflicts surface as
  non-blocking `Issue`s. Exceptions we agreed: (a) hard-disable alignment cells only for
  single-alignment classes (paladin); (b) hard-illegal options (unmet prereqs, double-replaced
  traits) are disabled with `whyNot`.
- **Suspend, don't delete.** Orphaned feats and over-count picks (e.g. Dual Talent → drop) keep the
  decision but stop contributing to the sheet, and raise an error Issue. Generic slot-integrity pass
  in `resolve.ts` catches over-count / now-illegal selections across all slots.
- **UI does zero rules math** — renders `Sheet`/`ChoiceSlot[]`/`Issue[]`, dispatches decisions.
- **Verification gate**: `npm test` must be green. Two suites: golden-character (`resolve.test.ts`,
  hand-computed numbers) + content-integrity (`content.test.ts`, validates every cross-reference).
  Add a golden test for new rules math; content tests auto-cover new data.
- **New content is verified against d20pfsrd** before authoring (caught e.g. Warpriest ¾-BAB,
  Witch ½-BAB, Magus full-BAB).

## Deferred backlog — what's left out (current as of Phase 2 completion)

### Option descriptions & class-granted feats (audit, 2026-07)

Two related gaps were found and closed:
- **Warpriest blessings now show their real effect.** `BLESSINGS` in `deities.ts` holds all 33
  blessings (keyed by the matching domain id) with the **minor power (1st)** and **major power (10th)**,
  verified against d20pfsrd's blessing list; the `warpriest-blessings` choice renders both instead of
  the generic domain blurb.
- **Class-granted fixed feats are now surfaced.** New `ClassDef.grantedFeats` (`{level, feat, note}`)
  → `Sheet.grantedFeats`, rendered read-only under "Granted by your class" in the Feats step and folded
  into the prerequisite feat set. Authored: **warpriest** Weapon Focus (deity's favored weapon, 1st),
  **monk** Improved Unarmed Strike + Stunning Fist (1st), **wizard** Scribe Scroll (1st), **alchemist**
  Brew Potion + Throw Anything (1st), **ranger** Endurance (3rd). Added the missing `throw-anything` feat.

- **Cleric domain granted powers are now authored too.** `DomainDef` gained `powers: {name, level, desc}[]`;
  all 33 domains carry their **two** granted powers (the second at 4th/6th/8th depending on domain), each
  verified against that domain's own d20pfsrd page. `desc` is composed from them ("Fire Bolt (1st): … ·
  Fire Resistance (6th): …"), so the cleric domain picker explains itself. This removed the last
  generated-placeholder description in the content set.

Still open from that audit:
- ~~**Gunslinger's Gunsmithing**~~ — resolved; see *Firearms* below.
- **Bonus domain spells are now modelled per-spell** — a distinct `CastingBlock.bonusSlot` restricted
  to the chosen domains' spell at each level (see the Resume-here note). Domain lists are complete —
  all 33 domains × 9 levels filled (content-test-pinned). Granted powers were already authored.

### Session feedback fixes (2026-07)

- **Feat parameters are now selectable *and computed*.** `FeatDef.param` existed in content but was
  never rendered anywhere, so Weapon Focus (and Skill/Spell Focus, Rapid Reload) had no picker —
  including the warpriest's granted one. Params store under a `feat-params` decision, keyed by slot
  for chosen feats and `granted:<featId>:<level>` for class-granted ones; `GrantedFeat.param` carries
  the option list and current pick. Option lists derive from the catalogues (all 39 weapons, all
  skills) and carry **stable ids** — the stored value is a weapon/skill id, not a display label, so
  the pick survives a rename and is matched against the catalogue rather than string-matched.
  `normalizeParam` maps a legacy name-valued param back to its id so early docs don't lose the pick.
- **Weapon feats fold into the play sheet's attack lines.** `weaponFeatBonuses` applies Weapon Focus
  (+1 attack), Greater Weapon Focus (+1 more), Weapon Specialization (+2 damage) and Greater Weapon
  Specialization (+2 more) **to the named weapon only** — from chosen *and* class-granted feats. The
  bonus shows as its own row in the attack/damage breakdown tooltip.
- **Skill Focus and Spell Focus are computed too.** Skill Focus emits a real effect on
  `skill:<id>` (+3, rising to +6 at 10 ranks), so it flows through the normal stat pipeline and shows
  in that skill's breakdown. Spell DC became an engine stat (`spell:dc` = 10 + casting modifier);
  **Spell Focus / Greater Spell Focus are school-specific, so they are listed alongside** in
  `Sheet.spellFocus` and as stat annotations rather than inflating the flat number — the play sheet
  reads "save DC 13 + spell level (+1 Evocation)". The play sheet no longer computes the DC itself.
- **Masterwork and magic enhancement are modelled** (`src/engine/items.ts`, costs and mechanics
  verified against d20pfsrd). Quality is a property of the **owned item** (an `item-quality` decision:
  `{ masterwork?, enhancement? }` per item id) rather than 39 weapons × 5 catalogue entries — which is
  also how the rules read, since any weapon can be made masterwork or given a +1…+5 bonus.
  - **Weapons**: masterwork = +1 attack only; an enhancement = +N to attack **and** damage, and the
    masterwork bonus does **not** stack with it (a +1 weapon is +1/+1). Applies to that weapon's
    attack line only, with its own breakdown row, and the item reads "+1 Longsword".
  - **Armour/shields**: the enhancement is its own bonus type, so it stacks with the item's armour or
    shield bonus; masterwork (and therefore all magic armour) cuts the armour check penalty by 1.
  - **Cost is derived, not transacted**: masterwork 300/150 gp, weapon enhancement bonus² × 2,000,
    armour bonus² × 1,000, subtracted from gold by the engine — so lowering or clearing an upgrade
    refunds it, and quality on an item you don't own costs nothing.
- **Named weapon properties** (`src/content/weapon-properties.ts`): 20 core special abilities with
  equivalents, costs and mechanics verified against d20pfsrd's individual ability pages.
  - **Priced from the total effective bonus** (enhancement + all equivalents), so a +1 flaming sword
    costs the same as a +2 (both price at +2). The two rules constraints are enforced as Issues:
    an ability needs at least a +1 enhancement, and the combined bonus is capped at +10.
  - **Computed**: unconditional extra damage rides on the damage line (`1d8+4 + 1d6 fire`), **keen**
    doubles the threat range (19–20 → 17–20, multiplier untouched), **speed** inserts an extra attack
    at full bonus. **Conditional** abilities (bane, holy, anarchic, the burst line, wounding…) carry a
    `condition` and are surfaced as notes — never folded into the flat damage, which would overstate
    it against everything that isn't the special case.
- **Armour and shield special abilities** (`src/content/armor-properties.ts`): 15 core abilities,
  verified per-page. **These price differently from weapon abilities** — glamered, slick and shadow
  are a **flat gp surcharge** (2,700 / 3,750 / 3,750) rather than a bonus equivalent, and so do not
  count toward the +10 cap; fortification, invulnerability and spell resistance *are* equivalents.
  `qualityCost` therefore takes a lookup returning `{ equivalent, flat }` and applies both. Assuming
  symmetry with weapons here would have mispriced them.
  - **Computed**: slick (+5 competence Escape Artist) and shadow (+5 competence Stealth) emit real
    effects, composing with the masterwork ACP reduction. Conditional ones (fortification %, SR, DR,
    the shield abilities) are surfaced on the item, never totalled.
  - The ability list offered is filtered by item: weapon abilities on weapons, armour abilities on
    armour, shield abilities on shields.
- **Worn magic items** (`src/content/wondrous.ts`): the "big six" ability boosters (belts of
  strength/dexterity/constitution, headbands of intelligence/wisdom/charisma, +2/+4/+6) plus the
  defensive trio (cloak of resistance, ring of protection, amulet of natural armor, +1…+5) — slots,
  costs and bonus types verified per item page. Families are **generated from one definition each**,
  so a cost curve or bonus type can only be wrong in one place.
  - **Body slots are enforced**: one item per slot, **two rings**. An item beyond a slot's capacity
    is kept and still costs gold (you bought it) but contributes nothing and raises a warning Issue.
  - Effects are ordinary typed bonuses, so they compose with everything else — a Con belt raises HP
    retroactively across all levels, and deflection/natural-armor stack while two rings of protection
    (same type) do not.
  - Cost is derived like item quality, so removing an item refunds it.
  - **The rest of the catalogue** now fills the remaining slots, every price and bonus type read off
    the item's own page: bracers of armor +1…+8 (wrists), and flat-priced items — boots of elvenkind,
    cloak of elvenkind, eyes of the eagle, gloves of swimming and climbing, vest of escape (chest),
    circlet of persuasion (head, covering every Cha-based skill).
    - **Bracers of armor grant an *armor* bonus**, so the engine's same-type rule already stops them
      stacking with a worn suit — the higher of the two simply wins. No special case needed.
    - **Boots of striding and springing** add +10 ft. to speed as a real total; their +5 Acrobatics is
      jump-only, so it is carried as a `condition` and shown as an annotation, never in the total.
      This required a small engine change: `speed` is now an effect target (applied after any
      armour/load reduction, which is computed from base land speed).
    - **Goggles of night** are carried with an empty `effects` list: the engine does not model
      darkvision as a number, so they cost gold and claim a slot but claim no bonus anywhere. A content test requires every such item to carry a description, so an item
      with no modelled effect can never be a silent gold sink.
    - **The scabbard of vigor** (1,800 gp) is the first **`slotless`** item: that slot has no
      capacity limit, so it never suppresses or is suppressed by anything. It has no standing effect;
      its once-a-day bonus is started from the play mat, like boots of speed and bracers of falcon's
      aim (`WondrousItemDef.activation`).
    - `WondrousItemDef.tiered` distinguishes +N families (checked against the bonus² curve by a
      content test) from flat-priced items, which have no curve to check.
  - Not modelled: specific magic items (named weapons/armour) and consumable wondrous items. The
    amulet of mighty fists is deliberately absent — it buffs unarmed/natural attacks, which the
    attack-line engine does not yet model, and listing it would imply a bonus that never appears.
- **Starting gold uses Character Wealth by Level** above 1st (`startingWealth` in `progression.ts`,
  table verified against d20pfsrd): a 3rd-level character starts with 3,000 gp, not the class's
  1st-level roll. Trait gold (Rich Parents) still only replaces the 1st-level figure.
- **Hit points can be rolled in-page at every level**, 1st included. 1st still defaults to the max
  die (RAW) and later levels to the class average; 🎲 rolls 1d(hit die) per row, with a "roll levels
  2–N" bulk action and a reset to the default. The engine honours `hp-rolls[1]` as an override.
- **Layout**: the Advancement table now fills the pane (was capped at 900px); the Class/Race detail
  panels sit flush with the pane edge (a negative right margin pulls the scroll container into the
  Builder column's 26px padding, so their scrollbar lines up with the whole-page-scrolling steps).
- **Classes and races are listed alphabetically.** The definition arrays stay grouped by tier for
  authoring (core/base/hybrid, core/featured/uncommon/exotic) and are sorted at export; each entry
  still shows its tier in `sub`.

### Blocked on verification (won't ship guessed numbers — need a trusted source)
- ~~**Arcanist** spells-per-day grid~~ — **resolved.** The earlier ambiguity had a cause: the
  arcanist is the only class with **two** spell tables, "Spells per Day" and a separate, smaller
  "Spells Prepared", and the summaries being fetched were conflating them (one arrived
  column-shifted, labelling the 1st-level column "0"). Both grids were read straight from the
  page's table markup instead of a summary, and cross-checked against Archives of Nethys — which
  matched on Spells Prepared exactly and confirmed the summary was what had been garbled.
  - `ARCANIST_PER_DAY` / `ARCANIST_PREPARED` in `progression.ts`, with `spellsPreparedPerLevel()`
    exposed as `CastingBlock.preparedPerLevel` (set for no other class).
  - The distinction is now modelled, not flattened: **the arcanist prepares one number of spells
    and casts a different number of times.** The play sheet gives it a prepare list sized by the
    prepared count plus slot pips for castings — spending a casting doesn't consume a particular
    preparation, which is the class's whole point. An arcanist 5 with Int 18 prepares 4 first-level
    spells and can cast 5.
  - Intelligence bonus spells raise slots per day only, never the prepared count.
  - **Every class that casts now has a verified table** — a content test asserts the set is empty.
- ~~**Vampire Hunter** full class table~~ — **resolved; the class is now complete.** Table 1–1 was
  read from the class page's markup. Its BAB and saves matched the existing stat block exactly, and
  its **Spells per Day grid turned out to be the standard four-level progression already encoded as
  `FOUR_LEVEL`** (paladin/ranger) — so the only genuinely new data was the Spells Known table.
  - Spontaneous, **Wisdom**-based, drawing on the **inquisitor list**: no orisons, nothing above
    4th level, casting from 4th. Bonus spells per day from a high Wisdom; a `0` in the table means
    the slot exists only once the Wisdom bonus supplies it.
  - Full per-level progression authored from the Special column, with technique feats as the
    class's bonus-feat track (1st, 3rd, then every three levels). **This was the last of the 31
    classes without per-level content — Part B is now 31/31.**
  - **A gap found along the way:** the four-level *spontaneous* casters (bloodrager, vampire hunter)
    share `FOUR_LEVEL` for slots but know **different** numbers of spells, and `spellsKnownPerLevel`
    handled neither — the bloodrager had been showing no spells-known counts at all. Both known
    tables are now encoded under their own table tags, verified from each class's own page.
  - The repeated rows in both known tables are **in the source** (these tables plateau); a test
    pins them so a later "tidy-up" can't invent a progression the classes don't have.
- ~~**Lizardfolk** natural-armor value~~ — **resolved, and the race is now in.** The conflict was
  between *different stat blocks for the same name*, not a bad source: the playable race is the
  **8-RP race-builder entry** (+1 natural armour), while the +5 belongs to the Bestiary monster,
  and a third-party version quotes +2. The RP budget decides it without needing a tiebreak source:
  2 (flexible +2 Str/+2 Con) + 2 (natural armour) + 1 (swim) + 1 (bite) + 2 (claws) = **8 RP**,
  matching the entry's own title — a +5 natural armour could not fit an 8-RP race at all.
  - Authored in `races-exotic.ts` with +1 natural armour, 30-ft swim speed and the +8 racial Swim
    bonus as real effects. Its bite (1d3) and two claws (1d4) are now **computed natural attacks**
    (see the resume-here) — the amulet of mighty fists that would enhance them is still absent.
  - **Xenophobic** is modelled literally: `languagesAuto: ['draconic']` with **no Common**.

### Classes not in scope / deferred
- **Vigilante** — level-1 specialization changes BAB (Avenger full / Stalker ¾) and the Warlock
  path adds casting; needs choice-dependent progression the engine doesn't model.
- **Omdura** — obscure; ambiguous BAB in the source.
- **Never in scope** (user chose Base+Hybrid): Occult (Kineticist/Medium/Mesmerist/Occultist/
  Psychic/Spiritualist), Alternate (Antipaladin/Ninja/Samurai), NPC classes, Unchained variants.
- **Bloodrager bloodline powers are now authored** — all 10 core bloodlines (aberrant, abyssal,
  arcane, celestial, destined, draconic, elemental, fey, infernal, undead) carry their named powers
  at 1st/4th/8th/12th/16th/20th in `BLOODRAGER_BLOODLINE_POWERS` (`source-features.ts`), verified
  against d20pfsrd and injected into the advancement progression by chosen bloodline (same mechanism
  as sorcerer bloodlines / cavalier orders).

### Races
- **Kasatha** (four arms is a combat mechanic), **monster-tier** (Drider, Gargoyle, Trox, Drow
  Noble), and **advanced** (Lashunta, Skinwalker, Ghoran, Syrinx, Wyrwood, Wyvaran, Gathlain,
  Shabti, Triaxian, Monkey Goblin) are not "just data" — they carry mechanics beyond stat/skill
  bonuses, so they're deliberately not force-added.

### Content breadth (solid core coverage, not exhaustive)
- **Weapons**: 80 weapons (verified against d20pfsrd — damage/crit/type/range/cost/weight),
  feeding the equipment step and the play-sheet attack lines. **Exotic weapons are in**, along with
  the proficiency rule they exist for (see below). Not authored: the net, which deals no damage at
  all — the attack line is built around a damage string, so listing it would print a damage figure
  the weapon does not have. **Feats**: the full **Core Rulebook** catalogue (~173 feats across
  combat/general/skill/spellcasting/metamagic/item-creation) — the whole CRB list is now authored,
  verified against d20pfsrd; splatbook feats remain out of scope. **Spells**: 718 across levels 0–9 (97 of them
  from other books: 77 *Ultimate Magic*, 19 *Advanced Player's Guide*, 1 *Monster Codex*), covering 609 of the 610 distinct Core Rulebook spells on the four class lists — the CRB set is
  **complete** (the sole omission is Blot, a splatbook spell d20pfsrd mis-sources to the CRB). Every list membership and
  per-list level is checked against a committed scrape of the four class lists by `spell-lists.test.ts`.
  The five ability-boost buffs (Cat's Grace … Owl's Wisdom), Longstrider, Heroism/Greater Heroism and
  Good Hope carry computed effects; Shocking Grasp, Sound Burst, Shout, Flame Blade, the inflict-wounds
  line, Call Lightning Storm and False Life carry damage/temp-HP hooks. Still not exhaustive — the
  obscure long tail and per-list level differences remain (the single-level model). **Subsystem option lists** (rage powers, talents, hexes, discoveries, arcana, mysteries,
  revelations, etc.) are expanded core-scope sets, not exhaustive. **Traits**: the common core/APG
  traits across all categories (numeric skill/save/init ones computed; mechanic-only ones prose) plus
  four drawbacks. Social is complete for Ultimate Campaign's general social traits (2026-09-21, 38
  of them plus Student of Philosophy from Player Companion: Quests & Campaigns, verified on d20pfsrd); the class-tied ones (Destined Diplomat, Imposing Scion, Knowing the
  Enemy, Unnatural Revenge, and the monk quartet Harvester / Simple Disciple / Style Sage / Veiled
  Disciple) are left out. Combat likewise (22, same day): the general UC combat traits, leaving out
  the gunslinger firearm set, the ranger favored-enemy set and the monk style ones. Situational
  bonuses (Courageous vs fear, Vigilant Battler vs feints) are conditional effects, so they show as
  annotations and roll toggles rather than in the total. **Faith (26) and magic (35) followed the same
  day**, so all five categories are now filled from the Ultimate Campaign general lists: 125 traits
  total (combat 22, faith 26, magic 35, social 38, drawbacks 18). **Drawbacks were rewritten wholesale
  (2026-09-21):** the shipped four were unreliable — Pride and Meticulous both carried invented rules
  text, and **"Frail" is not a published drawback at all**. The category now holds the full Ultimate
  Campaign set of 17 plus Oblivious (Quests & Campaigns, corrected to cover sight-based Perception).
  A drawback id that is no longer in the catalogue, or a `drawback` decision pointing at an ordinary
  trait, now raises an error and **does not grant its third trait slot** — it used to be honoured
  silently off `dec.drawback ? 1 : 0`. `stats['init']` now carries conditional bonuses (it took only
  unconditional ones, so Lovesick's situational −2 would have vanished), and the content test's target
  validator accepts `skill:all`, which the skill loop has always read.
  **Full invention audit run 2026-09-21 after the drawback findings**, comparing all 139 entries with
  the published d20pfsrd indexes and pages: every trait exists, in the right category, so Frail was
  the only fabricated *entry*. Two wrong *texts* turned up and are fixed — Magical Lineage said
  "treat its level increase as one lower (minimum +1)", which blocked the published case of a +1
  metamagic becoming free (the rule lowers the spell's own level, floored at its base level), and
  Wanderer's Shroud did not name Diplomacy as the skill its penalty hits. Method that found them:
  scrape each trait page, diff the set of signed numbers against our `desc` + effect values, then diff
  the skills/saves named. Beware crude substring matching on the second pass — "affinity" contains
  "init", "ill will" contains "will" and "refusing" contains "ref", which produced ten false positives.

**Feat audit (2026-09-22).** Same two-pass method plus a third that traits did not need: `FeatDef` carries
both a human `reqText` and a machine `prerequisites` predicate, and **they had drifted**. Findings, all
fixed: the predicate language had no way to say "fighter level 8", so seven feats used bare
`{ classId: 'fighter' }` and a **1st-level fighter could take Greater Weapon Focus, Greater Weapon
Specialization, Greater Shield Focus, Penetrating Strike, Greater Penetrating Strike, Weapon
Specialization and Disruptive**; Leadership's "Character level 7th" was never gated at all; Greater Bull
Rush and Unseat silently dropped clauses their own `reqText` listed. `Predicate` gains `{ level }` and
`{ classLevel: { classId, gte } }`, and `PredicateCtx` gains `level` + `classLevels` (per class, so a
multiclass is judged on the right one). Also corrected against the published pages: **Spell Focus has
no prerequisite** (ours invented "Ability to cast spells"), Improved Familiar's level "varies by
familiar" rather than being caster level 3, Rapid Reload also accepts Exotic Weapon Proficiency
(firearms), and Awesome Blow reads "size Large or larger". Arcane Strike and Master Craftsman are now
gated as closely as the DSL allows (Arcane Strike can only ask for *a* caster, not an arcane one).
Four content tests now hold the line: every `Str 13`/`BAB +6`/`<Class> N`/`Character level N` in a
`reqText` must have a matching clause, and every feat named in a `reqText` must be required directly or
**through the prerequisite chain** (the chain check matters — 17 entries legitimately state the whole
chain while gating only the immediate link). A feat slot is judged at the level it opens, so tests must
read the highest slot, not the first.

**Spell audit (2026-09-22).** List membership and per-list levels were already covered by
`spell-lists.test.ts`, so this audited what was not: school, the save line, and the internal
duplication between `SpellBuffDef.at(cl).rounds` and the published `dur` string. **Clean: all 642
schools match, and every buff's duration matches its own duration text** at caster levels 1, 5 and 11.
**The save line was not clean — 32 spells corrected.** Ten named the wrong ability or invented/omitted
a save outright: Virtue claimed a Fortitude save where the spell has none, Shatter said "Will/Fort",
Resist Energy and Protection from Energy said Will where the book says Fortitude, Unholy Blight said
Fortitude partial where its three siblings correctly say Will partial, Holy Word and Blasphemy said
None instead of Will partial, and Fire Seeds, Animal Shapes and Dispel Evil were each wrong in their
own way. The other 22 said "None" (or a vague "See text") where the spell does allow a qualified save
— the `(harmless)` and `(object)` saves on the restoration line, True Seeing, Guidance, Freedom,
Foresight, Remove Curse, Magic Mouth, Mage's Disjunction, the teleport family, Word of Chaos, Dictum,
Telekinesis, Analyze Dweomer, Mislead, Screen, Word of Recall and Greater Shadow Conjuration.
Four new content tests guard the shape: every school is one the catalogue knows, a buff lasts as long
as its `dur` says, a damage formula is dice notation at CL 1/5/11/20, and a save line names a real
save. Note the sweep must parse both quote styles — 29 spell names are double-quoted for their
apostrophe (Mage's Disjunction was missed by a single-quote-only grep and nearly escaped).

**Archetype audit (2026-09-22).** The 125 archetypes are **internally clean**: every `replaces` id, every
`choices.remove`, every weapon/armour proficiency change, every `sourceLines` choice id and every
`suppressSourcePowers` prefix resolves to something real, nothing is inert, and no two choice
definitions sharing an id grant at the same level. Eight new content tests pin that down, all of them
aimed at the silent-no-op shape (a misspelled id removes nothing and passes). `SOURCE_POWER_PREFIXES`
is now exported from resolve.ts so a typo'd suppression prefix fails a test instead of suppressing
nothing. The one real finding was a **race-locked archetype with nothing enforcing it: Spellbinder is
elf only.** New `ArchetypeDef.races` records it, a mismatch raises a non-blocking Issue on the class
step (the same shape as the class alignment conflict, since nothing locks), and the picker labels the
option "Spellbinder (Elf only)". **Use Archives of Nethys, not d20pfsrd, for archetype existence** —
d20pfsrd carries no Spellbinder page at all, so a d20pfsrd-only sweep reports a false absence. Two
near-misses worth recording: Sage is real but is a *Wildblooded bloodline mutation* rather than a
listed archetype, and Wild Caller exists twice, where the Advanced Race Guide version is half-elf only
and the Heroes of the Wild version we model is not.

**Race audit (2026-09-22). Clean — the first catalogue with no corrections at all.** All 40 races were
checked against Archives of Nethys (and d20pfsrd for the two monstrous ones it does not carry):
**every ability-modifier spread, every size and every land speed matches the published values.**
Internally clean too: `heritageReplaces` resolves, heritages name real abilities and well-formed
effects, `favoredClassBonuses` keys are real class ids, and no trait id is reused between races
(a decision stores the bare id, so a collision would cross-wire two races). Six new content tests
hold that. Two values that look wrong but are correct, so don't "fix" them: **merfolk land speed is
5 ft** (they swim 50), and goblin, kobold and grippli are Small with a full 30 ft speed while the other
Small races walk 20. Lookup notes: AoN race pages are `RacesDisplay.aspx?ItemName=<Name>` with the
capitalisation exact (`Half-Elf`, not `Half-elf`), the ability line sits right after "<Race> Racial
Traits" except on Android where a monster-style preamble pushes it down the page, and gnoll and
lizardfolk are only on d20pfsrd under `other-races/more-races/standard-races-1-10-rp/` where the
modifiers read "Flexible (+2 Str, +2 Con)".

**Equipment audit (2026-09-22). No errors found.**
**COMPLETE as of 2026-09-22: all 163 equipment items verified exact against the published values** —
**81 weapons** (cost, weight, medium damage die, crit line, range increment; 61 from the weapon tables
plus 20 firearms), **18 armours and shields** (cost, weight, AC bonus, max Dex, armour check penalty,
arcane spell failure) and **all 64 gear items** (cost, weight). Nothing was wrong.
Finishing the last 36 gear items needed four different sources, worth recording: most sit on
d20pfsrd's goods-and-services sub-pages but under a **longer published name**, so match loosely
("Backpack, common", "Rations, trail", "Pouch, spell components", "Hook, grappling, common",
"Thieves' tools, common", "Manacles, common", "Oil, lamp", "Holy/Unholy Water (1 flask)"); the
firearm consumables are all on the **firearms** page; arrows, crossbow bolts and sling bullets are
bundle rows on the **weapons** page ("Bolt(s), crossbow (10)", "Bullet(s), sling (10)" at 1 sp);
caltrops and the magnifying glass come from **AoN's `EquipmentMiscDisplay.aspx?ItemName=`**, which is
server-rendered unlike AoN's category tables and is **case-sensitive** ("Magnifying glass" resolves,
"Magnifying Glass" returns an empty shell); and the potion and wand of cure light wounds are not table
rows at all but **derived prices** — the potion base-cost table gives 50 gp for a 1st-level spell, and
a wand is spell level × caster level × 750 gp.
**Every apparent difference was my scraper, not the data** — worth knowing before trusting a future run:
d20pfsrd writes the dart's cost as "5 sp" (0.5 gp), weights as "1/2 lb." and "1-1/2 lbs.", and glues
footnote digits onto values so the tower shield's "+4" reads "+43". A naive number grab reports four
false errors. Seven new content tests cover the shapes: damage and crit lines parse, ranged weapons
carry a range, firearm stats appear only on firearms, armour numbers are internally consistent and a
shield's category matches its slot, heavy armour out-protects light, no id is shared across the three
catalogues, and a gear item is not both charged and consumable. One of those taught a real lesson:
**a double weapon's damage is two dice joined by a slash** ("1d6/1d6", and the gnome hooked hammer's
"×3/×4"), which `weaponDamageForSize` splits on deliberately — so the slash form is load-bearing,
not a typo.

**Subsystem audit (2026-09-22). Internally clean; no invented options found.** The 26 option lists
(338 options) pass five new guards: every list non-empty with a real id, a name and a description
worth reading; ids unique within a list; **the rogue and slayer basic/advanced pairs share no id**
(class-features.ts concatenates them, so a collision would make one option unreachable); a
`conditionalSuppress` names an option that exists on a choice offered at that level (the Primalist's
bloodline-for-rage-powers trade, where a misspelled `swapValue` would silently never fire); and every
eidolon evolution costs 1 to 4 points with an `apply` block. The source-to-powers pairings were
already covered by existing tests, which is why nothing new was needed there.
Existence spot-checked against the published pages for **nine lists with every option present**: rage
powers (36), rogue talents basic and advanced (36), investigator talents (11), alchemist discoveries
plus grand discoveries (28), magus arcana (18), witch hexes (25), oracle mysteries (10), oracle curses
(6) and cavalier orders (7). **Both loose ends closed, and both were real errors** (2026-09-22).
The arcanist exploit **"Energy Absorption" does not exist** — the ACG exploit is **Energy Shield**
("spend one arcane reservoir point as a standard action to gain resistance to one energy type"), and
the old entry had borrowed the name *and* the effect of the wizard's Abjuration school power. Renamed
and rewritten. **Swift Poison is an Advanced Player's Guide *rogue* talent**, not a slayer advanced
talent: d20pfsrd's 99 slayer talent rows carry only Poison Use from the ACG, while the rogue list has
"Swift Poison — Apply poison to a weapon as a move action [PZO1115]". Moved to `ROGUE_TALENTS`, where
a slayer still reaches it through its own "Rogue Talent" option, exactly as it reaches Combat Trick.
A test now pins both placements. Note both changes retire an option id, so a saved character that had
picked one loses that single pick (the engine suspends an unknown option rather than erroring).

**Deity audit (2026-09-22). Every value correct; the roster had two gaps.** All 20 deities verified
against Archives of Nethys on **alignment and full domain list** — no differences. Three new content
tests cover what the data can check about itself: every deity but (None) grants **exactly five
domains**, **an alignment domain never contradicts its deity** (a Lawful Good god may offer Law and
Good, never Chaos or Evil, so a transcription slip surfaces here rather than as a legal-looking
cleric), and every deity has a portfolio and a unique name.
**Added Asmodeus (LE; Evil, Fire, Law, Magic, Trickery) and Cayden Cailean (CG; Chaos, Charm, Good,
Strength, Travel)**, both core-pantheon gods and common player picks that the roster had omitted while
carrying the far more niche Groetus and Ydersius (both of which are real and verified correct). Adding
them tripped the existing portrait test that every deity needs an authored holy symbol, so both got
one — a good example of that guard doing its job. Lookup note: AoN's `DeityDisplay.aspx?ItemName=` is
server-rendered and carries "Alignment XX", "Areas of Concern" and "Domains" inline, but its
`Deities.aspx?Pantheon=` index is client-side and returns nothing to a `fetch`. **A real observation, not a bug:** our slayer list offers Combat Trick, Terrain Mastery and
Weapon Training inline *and* offers "Rogue Talent", so those three are reachable two ways; the
published slayer reaches them only through the Rogue Talent option.
Lookup notes: d20pfsrd writes the totem line as "Beast Totem, Greater", so match word bags not word
order; the witch's hexes are not on `/witch/hexes/` but as `hex-<name>-su` slugs linked from the class
page; and the slayer-talents and arcanist-exploits tables do not put the option name in the first
column, so a first-column scrape reports every option missing. Left out everywhere: traits gated on
  a class feature (gunslinger grit/firearms, ranger favored enemy, monk styles, alchemist mutagens and
  bombs, magus arcane pool, sorcerer bloodline, summoner eidolon). Concentration-check traits (Focused
  Mind, Desperate Resolve, Arcane Temper's second half) stay prose because no concentration stat
  exists; likewise the elemental `DR 1/—` traits, since `TraitDef` carries no damage reduction.
  Three more ability swaps landed here: Planar Savant (Knowledge planes on Cha), Pragmatic Activator
  (Use Magic Device on Int) and Precise Treatment (Heal on Int). `TraitDef.classSkills` makes "X is always a class skill" real, and
  `TraitDef.param` (pick stored at `trait-params[traitId]`) covers choose-a-skill traits such as
  Criminal, Influence and Talented — the engine folds the picked skill into `classSkillIds` and lands
  the trait bonus on it, and nudges with an info issue until a pick is made. `TraitDef.abilitySwap`
  ("use Int instead of Cha") is computed too: Bruising Intellect, Student of Philosophy (with its
  gather-information/feint caveat on the breakdown) and Clever Wordplay (on the picked skill). A
  swap is a "may", so it applies only when the other modifier is better, and says so either way in
  the skill's annotations. `Sheet.skillAbility` carries the ability each skill actually keys off, so
  the Skills step and the official sheet's ability column show INT rather than the catalogue's CHA.
  **Source powers can now carry numbers** (2026-09-21): `SourceFeature.effectsAt(classLevel)` is
  evaluated when the power is injected, and the effects pass reads source powers (it used to call
  `allClassFeatures` without the decisions, so nothing a school/bloodline/order granted could ever
  reach a stat). First user: Forewarned, initiative +½ wizard level (min +1). Source powers are also
  now listed only under the class that chose the source — a second class in a multiclass no longer
  repeats them. Enchanting Smile (+2 enhancement on Bluff/Diplomacy/Intimidate, +1 per 5 levels,
  max +6) uses the same hook. **Equipment**: the full Core armor table (hide, splint/banded/half-plate, steel
  shields, tower shield) and a fuller adventuring-gear list (light sources, climbing/disguise kits,
  alchemical items, containers) atop the 80 weapons — costs/weights from the Core table.
  - **Feat fidelity**: numeric bonuses that are unconditional flow into the stat graph (Magical
    Aptitude +2 Spellcraft/UMD, the save/skill feats). **Simple/Martial Weapon Proficiency are wired
    into the proficiency engine** — they clear the −4 non-proficiency penalty (Martial names one
    weapon, Simple grants the group), so a feat can never leave a wrong penalty showing.
    **Improved Critical is now computed** — the chosen weapon's threat range doubles on its attack
    line, reusing the keen `doubleThreatRange` hook; it correctly does *not* stack with keen (the
    range doubles once when either is present). **Shield Focus / Greater Shield Focus and Fleet are
    now computed too** — the conditional feats the flat-bonus effect model can't express are gated at
    the point in `resolve` where the state is known: Shield Focus folds +1 (Greater +1 more) into the
    equipped shield's own shield bonus (only while a shield is wielded; never reaches touch AC), and
    Fleet adds +5 ft per instance only in light or no armour and no worse than a light load.
    **Intimidating Prowess is now computed too** — it adds the Strength modifier to Intimidate on top
    of Charisma, gated in the skill loop where mods are known (the ability-*modifier*-as-bonus case the
    flat-bonus effect model can't express). Class-feature-gated prereqs the DSL can't state ("channel energy", "cast arcane
    spells", "Nth-level fighter") live in `reqText`; fighter-gated feats approximate the level as
    `classId: fighter`, as Weapon Specialization already does.
- **Psychic/occult** spells not authored. **Extracts** (alchemist/investigator) are prepared from the
  full list like other prepared-list casters — slots/day shown, no creation-time selection.

**Class chassis audit (2026-09-22) — three real errors, the widest-impact bugs the whole audit found.**
All 31 classes checked against their own published tables on hit die, BAB progression, good saves,
skill ranks and average starting wealth. Hit die, skill ranks and wealth were clean across the board.
Three were wrong and are fixed:
- **magus BAB was `full`; the magus is three-quarters** (its table reaches +15 at 20th, not +20). Every
  magus attack roll, CMB, CMD and BAB-gated feat prerequisite was inflated, by up to +5 at 20th.
- **cavalier good saves were Fort+Will; the table reads Fort +12, Ref +6, Will +6 — Fortitude only.**
- **bloodrager likewise Fortitude only**, as befits the barbarian it descends from.

**The magus bug was pinned in place by a test that asserted it** ("Magus: full BAB (+1 at 1st)"), which
is exactly how it survived — a reminder that a golden is only as good as the source it was written
from. That test now asserts +0 and says why. A new golden holds the **whole verified chassis for all 31
classes** in one table so none of these five fields can drift again, plus guards that starting wealth is
always a multiple of 35 (published wealth is Nd6 × 10, so the average is N × 35), that good saves are a
non-empty set without repeats, and that every class skill is a real skill id.
Extraction notes: the class tables label the column **`BAB`** on some pages and `Base Attack Bonus` on
others, and several carry a **spells-per-day sub-header row of "1st 2nd 3rd…"** that a naive
`find('1st')` matches instead of the real 1st-level row. **Read the 20th-level row**: BAB +20/+15/+10
distinguishes the three progressions, and a good save reaches +12 where a poor one stops at +6.

**Magic item pricing audit (2026-09-22). Entirely clean — nothing was wrong.** Verified against the
published tables: **all 19 weapon special abilities** (bonus equivalents), **all 15 armour and shield
abilities** (equivalent or flat surcharge), and **all 50 wondrous items** — 41 across ten tiered
families plus 9 flat-priced. The engine's own formula checks out too: `WEAPON_ENHANCEMENT_COST` and
`ARMOR_ENHANCEMENT_COST` are bonus² × 2,000 and bonus² × 1,000, masterwork is 300 gp on a weapon and
150 on armour, the enhancement ceiling is +5 and the combined ceiling +10, and `qualityCost` prices a
named ability by **raising the total bonus** rather than adding a separate line, so a +1 flaming sword
costs the same as a +2 one. A golden now pins every one of those numbers, including the per-family
multiplier for each wondrous family and a completeness check that no catalogue item escapes the table.
Lookup note: d20pfsrd keeps the ability tables on the **parent** `/magic-items/magic-weapons/` and
`/magic-items/magic-armor/` pages, not the `.../…-special-abilities/` sub-pages, which carry no tables
at all; the weapon tables head the price column **"Base Price Modifier"** while the armour ones say
just **"Base Price"**, and ability names carry glued footnote digits ("Anarchic3").

**Spell slot / spells-known table audit (2026-09-22). One wrong cell in 240.** Every row of twelve
grids compared against the published class tables: the wizard, sorcerer, bard, magus, alchemist,
paladin, bloodrager, arcanist and inquisitor per-day grids, the sorcerer, bard, inquisitor and
bloodrager spells-known grids, and the arcanist's prepared grid. **`BARD_KNOWN` level 20 gave four
6th-level spells known where the table says five** (0th-6th reads 6 6 6 6 6 5 5). Fixed; it affected
the skald too, which shares the bard's tables. Wealth by level also verified, all 19 rows.

**Two conventions worth knowing before touching these grids**, because misreading them looks exactly
like a bug: our rows **always keep index 0 for 0-level spells**, carrying 0 for classes that cast
cantrips at will, while the published *per-day* tables for those classes omit the column - so compare
`ours[1:]` there, and `ours` as-is for the wizard and magus whose tables do print a 0th column. A
*spells known* table does include the cantrip column. My first diff pass reported 60 false
differences purely from getting that offset wrong.

A golden now pins spot rows (1st, a middle level, 20th) for every grid, the corrected bard capstone,
the wealth table, and - the guard that would have caught this - **no spell level may ever lose slots
or known spells as class level rises**. Extraction notes: on the sorcerer, inquisitor, bloodrager and
arcanist pages the spells-known table's header is a **single merged cell**, so find rows by their
level label rather than by column headers; and the sorcerer and arcanist per-day tables carry a
spell-level sub-header row that a naive `find('1st')` grabs instead of the real 1st-level row, so
filter to rows whose second cell looks like a BAB.

**Skills, conditions and metamagic audit (2026-09-22). Two clean, one wrong condition.**
**Skills: clean** - all 38 verified against the Skills table on key ability, trained-only and armour
check penalty, and the nine armour-check skills are exactly the published set (Acrobatics, Climb,
Disable Device, Escape Artist, Fly, Ride, Sleight of Hand, Stealth, Swim).
**Metamagic: clean** - all nine level adjustments match (Empower +2, Enlarge +1, Extend +1, Maximize
+3, Quicken +4, Silent +1, Still +1, Widen +3), with Heighten correctly variable rather than flat.
**Conditions: `panicked` was wrong both ways.** It carried a -2 attack penalty the rules do not give,
and omitted the -2 on skill and ability checks that they do. The published entry reads "-2 penalty on
all saving throws, skill checks, and ability checks", with no attack line because a panicked creature
drops what it holds and flees and cannot attack at all. Every other condition matched, including the
seven that deny the Dexterity bonus to AC.
A golden pins all three tables: each skill's three flags, the nine metamagic adjustments and which
entry is the variable one, every computed condition penalty by target, and both membership sets.

**Companion audit (2026-09-22). Three animal companions wrong; every table clean.**
Checked against d20pfsrd (the animal companion, eidolon and familiar grids, the companion stat
blocks, and the Wild Caller's plant base forms) and Archives of Nethys (the eidolon base forms,
whose values d20pfsrd's page has lost for the aquatic form, and the Bestiary blocks behind the
twenty familiars). **All sixty rows of the three advancement tables match exactly**, including the
detail that the animal companion's ability increases land at 4/9/14/20 with Multiattack at 9th while
the eidolon's land at 5/10/15 — the reason the two tables are kept separate. The six eidolon base
forms, the four plant forms, and all twenty familiars including their master benefits were clean.
Three animal companions were not: the **octopus's tentacles** dealt 1d2 when the printed block gives
them no damage at all (they exist only to grab, so they now carry `NO_DAMAGE` and the engine adds no
Strength to an attack without damage dice); the **saber-toothed cat's** 7th-level advancement dropped
pounce and the step up to a 2d8 saber-toothed bite; the **giant scorpion's** dropped tremorsense
60 ft. Also added the turtle familiar's shell retreat, the counterpart of the hedgehog's spiny
defense we already modelled. The five vermin companions took the longest to verify: they are on the
same d20pfsrd page as the animals, far below them, and are easy to conclude are absent.

**Class feature audit (2026-09-23). Twenty-five of 31 classes clean; eleven features were missing.**
Checked `CLASS_PROGRESSION` against the Special column of every published class table on Archives of
Nethys, with d20pfsrd for the **Vampire Hunter** (a real Paizo class, from *The World of Vampire
Hunter D*, but absent from AoN) and for the **gunslinger's deeds**, which AoN keeps off the class
page. The values we held were almost all right; what was wrong was mostly **absence**. The hunter
was missing five published features — Track (2nd), Improved Empathic Link (4th), Bonus Trick
(7th/13th/19th), Raise Animal Companion (10th), Greater Empathic Link (14th) — and two of its
descriptions had been written from the wrong class: its Master Hunter is tracking at full speed plus
a day-long animal focus, not the slayer's killing strike, and One with the Wild is animals refusing
to attack, not gaining every focus at once. The skald was missing three of its four songs (marching
3rd, strength 6th, the fallen 14th); the shifter, Greater Chimeric Aspect (14th) and Timeless Body
(18th); the cleric, its Aura, which our own warpriest already had. One entry was **invented**:
*Deed: Slinger's Reload*, which duplicated Lightning Reload and stood in the place of the two real
15th-level deeds, **Evasive** and **Slinger's Luck** (a grit-fuelled reroll). Two descriptions
stated a wrong cadence: the brawler's AC bonus rises at 9th/13th/18th, not every five levels, and
the monk's slow fall improves every two levels, not four. **Method note:** a naive per-level diff
is unusable here, because our data deliberately holds a scaling ability as one entry whose
description names the later steps. The comparison that works comes in three parts — first
appearance, repeated-pick levels, and what the description claims — and the residue after those
three is exactly the set of deliberate compressions, which the golden now names one by one.

**Archetype swap audit (2026-09-23). Seventeen wrong or missing trades across 125 archetypes.**
The earlier archetype pass checked that every `replaces` id *resolved*; this one checked that the
ids are the *right* ones, against each archetype's own published text. Most were right. The
dangerous shape was a feature an archetype should take away and did not: the **Skirmisher** kept a
Spellcasting line with no spells behind it, the **Warrior of the Holy Light** kept aura of faith
(and was missing the ability that pays for it), the **Divine Hunter** kept the standard divine bond
and its 6th-level mercy, the **Arcane Duelist** kept jack of all trades, the **Abolisher** kept
discern lies, the **Storm Druid** kept resist nature's lure, the **Gravewalker** kept the familiar
the spell poppet replaces, the **Exemplar** kept brawler's strike, the **Unsworn Shaman** kept the
wandering hex, and the **Bounty Hunter** kept medium armour. The **Forester** and **Feral Hunter**,
which have no animal companion at all, kept every feature the companion carries — and the Forester
was missing five of its nine published abilities besides. One finding was a real number: the
**Invulnerable Rager** was receiving the standard barbarian damage reduction *on top of*
Invulnerability, because only the feature line was replaced and not the DR itself; it is now half
level from 2nd, as published. One went the other way — the **Sniper** was removing a 2nd-level
slayer talent the published archetype never touches. Two existing tests asserted the Sniper and
Forester bugs and were corrected with them.

**Source feature audit (2026-09-23). Two cavalier order bugs, one invented aspect name.**
`source-features.ts` holds what a *chosen source* grants per level — bloodline powers, order
abilities, spirit abilities, school powers, curses, final revelations, shifter aspects, and the
bonus-spell series for sorcerers, bloodragers and witches. All 241 abilities and 184 spells were
checked. **Almost everything was right**: all 30 sorcerer and 60 bloodrager bloodline powers, all 40
shaman spirit abilities, all 26 wizard school powers (including the one irregular level — Abjuration's
Energy Absorption at 6th where every other school's third power is at 8th), all 24 oracle curse
steps, all 10 final revelations, all 40 shifter aspect steps, and every bonus spell. Wrong: the
**order of the lion had Lion's Call and For the King the wrong way round** (the rally is 2nd, the
attack bonus 8th), and the **order of the cockatrice's capstone was "Rages of Vanity"**, which is not
a published cavalier ability at all — it is Moment of Triumph. Also, the shifter aspect list offered
**"Eagle"** where the published aspect is **Falcon**, a name our own ability table already used; and
the winter patron's 4th-level spell is *resist energy (cold only)*, a restriction we had dropped.
**The lion bug is the instructive one**: the abilities were injected by a code path that no test
exercised, so a swapped pair could sit there indefinitely. A resolve-level test now builds a lion
cavalier and reads the advancement table, which is how this pass confirmed the fix.

**`features1` audit (2026-09-23). Drifted in 26 of 31 classes, visible on screen, now deleted.**
`ClassDef.features1` held a second, level-1-only copy of each class's features, dating from before
the per-level progressions were authored. `resolve()` stopped reading it once every class had a
progression — but **the Class step's "Level 1 features" preview was reading it**, and the Advancement
tooltips preferred its description text over the real feature's. So the drift was on screen: a
cleric's preview named **Channel Energy and Spontaneous Casting** where the character gains five
features (no Aura, no Domains, no Orisons); a wizard's omitted Arcane Bond and Arcane School; a
brawler's called its unarmed strike "Improved Unarmed Strike"; and twelve classes used entirely
different feature ids in the two lists. The field is gone from the model and from all 31 classes,
`resolve()` falls back to an empty list, and both UI sites now read the progression — the list the
Advancement and Sheet views already used. Deleting it surfaced one real gap: the **warpriest had no
Orisons feature** although it casts three at 1st level and its published table lists them. The
class-feature golden had been exempting "orisons" and "cantrips" globally, which is exactly what hid
it; that exemption is gone, so any class casting 0-level spells at 1st must now name them.

**Playstyle prose audit (2026-09-23). Four false rules claims in authored advice.**
`content/playstyle.ts` is the half of the playstyle brief that no arithmetic produces, and it has no
published source — so what this pass checked was not wording but **claims**. Four were false, two of
them contradicted by our own catalogue: the **barbarian**'s text said the Will save "is at its lowest
exactly when enemies most want to turn you around" when rage *raises* Will by +2 (our own rage feature
says so, one file away), the **bloodrager** repeated it, **lay on hands** was described as a "fast
action" — not a Pathfinder action type at all; on yourself it is a swift action — and **bombs** were
called an attack "you never run out of mid-fight" when they are a daily pool of class level + Int that
the engine computes and shows. Two softer fixes: the druid's companion line now allows for the domain
nature bond, and the blaster line no longer claims damage "never fails outright", which spell
resistance disproves. Everything else held up: all 19 pool paragraphs match a pool the engine emits,
no tag's prose is unreachable (`light`, `weak-ref` and `weak-fort` are produced by the armour category
and a template literal, so a literal-based scan flags them falsely), nothing refers to content renamed
this week, and the mechanical claims in the other 29 class entries are sound.

**Spell tactics audit (2026-09-23). 223 overrides, all real; seven spells on the wrong side of the
line.** `content/spell-tactics.ts` corrects `spellLean` where a spell's school misleads it. Two of
its three checkable properties were already perfect: **every one of the 223 override ids exists** in
the 642-spell catalogue, and **not one override is redundant** — each really does change the
classification, exactly as the file's header claims. The judgements were nearly all sound too. The
exception was a cluster of seven, and the reason is the advice attached: the brief's blaster
paragraph promises that "a successful save usually still leaves half of it". **Circle of death,
undeath to death, wail of the banshee and symbol of death** all say *negates* — a successful save
leaves nothing, so they behave like control and want the controller's advice, "aim at the save you
can guess". **Shadow conjuration, its greater version and shades** were blasts although they mimic
conjurations, which this taxonomy calls control; only the two that copy an evocation are blasts. All
seven were **deleted rather than re-roled**, because Illusion and Necromancy already fall back to
control. The ones that keep a damage floor on a save — harm, finger of death, destruction, slay
living, energy drain, the mass inflicts — stay blasts.

**Generated text audit (2026-09-23). Export numbers exact; three agreement defects in the messages.**
The last surface: the AI export in `engine/portrait.ts`, the description block, and the `Issue`
messages the engine writes. The export came out well — every number in it is read from the
resolution rather than recomputed, so the stated skill totals and ability scores match the sheet
exactly; nothing prints a raw internal id where a name lookup should have happened; the pronoun line
tells a model to use the recorded pronouns and they/them when none are recorded, rather than
guessing; and the player's real name is already dropped from all three formats. The defects were all
in the issue messages: **"Choose 2 more 1st-level spell(s)"** was the one message that punted on the
plural, and **"2 ranks exceeds the max"** and **"8 spells exceeds your 5"** disagreed with their own
plural subjects. What this pass mainly leaves behind is the enforcement: the privacy rule had nothing
testing it, and the plural checks needed a guard of their own after the first version passed without
ever producing the message it was meant to catch.

**UI string audit (2026-09-23). Two rules formulas in the view, and one invented word.**
The ~5,900 lines under `src/ui/` assemble a good deal of text, nearly all of it read off the
resolution. Three things were not. **The printed sheet computed its own lifting figures** —
`sheet.load.heavy * 2` for Lift off Ground, `* 5` for Drag or Push — and **the Equipment step kept a
private copy of the armour speed reduction**, so that one formula existed three times, twice in
`resolve.ts` and once in a component. Both were arithmetically right, which is why they survived: a
wrong number gets reported, a misplaced one does not. `sheet.load` now carries `liftOverHead`,
`liftOffGround` and `dragPush`, and `armorSlowedSpeed` lives in `types.ts` with all three callers
using it. The third finding was a fabricated word: the Basics hint pluralised a race name by
appending an *s*, so a half-elf read **"Half-elfs gain +2 to one ability"**. It now says "A Half-elf
gains…", which cannot invent a plural for any race added later.

**Engine rules-math audit (2026-09-23). Seven formula defects, and the attack maths was clean.**
The last unaudited layer was the arithmetic itself: not what the catalogues say, but what `resolve`
computes from them. Much of it held up under the published rules — iterative attacks appear at BAB
6/11/16 in −5 steps, Power Attack scales −1/+2 per four points of BAB with the two-handed 1½×, the
two-weapon penalties match all four rows of their table (and Improved/Greater add off-hand attacks at
−5 and −10), the BAB/save/bonus-spell/wealth-by-level formulas reproduce their tables, and every class
resource pool computes its published maximum. Seven things did not hold up.
**Carrying capacity stopped at Strength 25**, so every score above it silently received the
Strength-25 allowance — an ordinary place for a high-level character to be; it is now the published
ten-row cycle with the Tremendous Strength ×4, which works at any score. **Touch AC whitelisted the bonus types that carry
over**, dropping every AC penalty. **Flat-footed AC dropped the Dexterity modifier outright** rather
than only the bonus, so a clumsy character's flat-footed AC beat their real AC. **CMD ignored the AC
bonuses and penalties the rules hand it.** **A medium or heavy load only slowed the character**, with
neither the max-Dex cap (+3 / +1) nor the check penalty (−3 / −6), and so never had to implement
"use the worse figure from armour or load, do not stack". **There was no minimum 1 hit point a
level**, reachable with a rolled or manual Constitution of 3 in a d6 class. **The 1-rank-per-level
skill floor swallowed a human's extra rank** instead of the rank being added on top of it. And
**Fly** had neither its Small size modifier nor its class-skill status for a winged race, where
Stealth's +4 had been there all along. All ten fixes were mutation-tested against the new goldens

**Play-sheet state-math audit (2026-09-23). Five hit-point defects, and a rule tracked but never
applied.** The mat keeps state between rolls — damage, temporary and nonlethal hit points,
conditions, timers, pools, slots, charges, the action budget — and most of it was already in the
engine and already right: the action economy including the move-in-place-of-standard downgrade, the
pool and charge clamps, the timer clock and its condition links, the metamagic slot levels, the
natural-20 rules (attacks and saves only, never a skill check) and the concealment percentages, and
the damage-reduction pipeline. The hit-point block was not, and it was the one piece still living in
the view. **It called a character dead at −(maximum hit points)** instead of at a negative total
equal to the Constitution score — off by nearly a factor of four for a high-level fighter — and
**lumped "dying / disabled" into one label** where the rules have a conscious, acting disabled
character at exactly 0 and an unconscious dying one below it. **Nonlethal damage was inert**: no
staggering when it equalled hit points, no knockout when it exceeded them, no becoming lethal once it
reached the maximum, and no removal when a cure healed damage. **And a night's rest was a full
heal**, where the rules give 1 hit point per character level (2 for a day and night of bed rest) and
nonlethal at 1 per hour per level. All of it now lives in `src/engine/vitals.ts` with the rules text
quoted beside each threshold. One more find alongside: **Extend Spell was tracked per prepared slot
and ignored by the running-effect timer**, so an extended buff ran the base duration — the same shape
as the cavalier orders and the `features1` lists, a mechanism whose output nothing consumed.

**Companion card audit (2026-09-23). Four defects, all in the derivation rather than the card.**
`CompanionCard.tsx` turned out to be the cleanest file in the sweep: 117 lines, not one of them
arithmetic — it lays out the `CompanionBlock` the engine derives. So this audited `companion.ts`
against the three published tables and the rules text around them. Most of it was right, and one
check is worth stating: a familiar's derived block reproduces its printed stat block exactly — Cat,
Common comes out "2 claws +4 (1d2−4), bite +4 (1d3−4)" with touch AC 14 at a base attack of +0, both
attacks primary and the −4 Strength penalty applied in full to each. What was wrong was all about
one word in the tables. **Multiattack was applied as a feat to every companion that reached its
row**, though the published entry only grants the feat "if it has three or more natural attacks" —
so a two-attack creature's secondary was softened from −5 to −2 it had not earned — and **the
alternative the same sentence grants, "a second attack with its primary natural weapon at a −5
penalty", was missing entirely**, which is the case for most companions. A wolf now shows its second
bite from effective level 9, and a saber-toothed cat a third claw (one swing, singular — not another
pair). **An advancement that restates an ability was listing both strengths**: the giant scorpion's
poison as 1 Str *and* 1d2 Str, the saber-toothed cat's bite as 1d10 *and* 2d8, plus the big cat's
rake and the giant crab's constrict. And **a familiar's Hit Dice came from the class level** rather
than "the master's character level or the familiar's normal HD total, whichever is higher", so a
wizard 5 / fighter 3 had a 5-HD familiar. One thing was missing rather than wrong — **the card
tracked no play state of its own**, so a companion's hit points were a computed number with nowhere
to record damage. That was a feature rather than a defect in the arithmetic, and it shipped straight
afterwards (see *Resume here*).

### Modeling simplifications (fidelity notes)
- **Per-list spell levels — audited in full.** The per-list level map (`SpellDef.levelByList`, read via
  `spellLevelOn`) handles every spell whose level differs by list. All 172 multi-list spells were
  audited against the Core per-list levels: ~30 divergences corrected via `levelByList` (the bard
  list usually a level lower; the druid cure/utility lines a level or two above the cleric/arcane
  levels — cure moderate/serious/critical, wall of fire, stoneskin, true seeing, heal, regenerate,
  word of recall, the mass cures; plus cleric offsets like banishment 6, antimagic field 8,
  repulsion 7, locate object 3, bestow curse arcane 4). Golden tests pin a representative set.
  **List memberships were then cleaned up too:** dropped the mass-cure line from druid (druids get
  the single-target cures but no mass cures) and Wail of the Banshee from the base cleric list (it is
  a Death-domain spell — the domain still reaches it by id), and corrected Blindness/Deafness to
  cleric 3. Spell levels and memberships are now consistent across all lists.
- **Spellbook budget** is a soft nudge (free distribution across accessible levels), not a per-level cap.
- **Param feats are computed**: weapon ones (Weapon Focus / Specialization + Greater forms) into the
  per-weapon attack lines, Skill Focus into the skill total, Spell Focus into a per-school DC note.
  **Metamagic is computed** (`content/metamagic.ts` + the play sheet's cast-with-metamagic tools):
  applying a feat raises the effective spell level and spends the higher slot, **and** now recomputes the
  payoff — Empower/Maximize adjust the damage roll (`rollDamage` mods; dice only, not flat modifiers) and
  Heighten raises the displayed save DC (`dcSpellLevel`). Non-numeric metamagic (Enlarge/Extend/Widen/…)
  still only change the slot.
- Energy resistances **are** structured (they subtract on the typed-damage entry). Spell-like abilities
  and senses (darkvision/low-light) are not *computed*, but they are now **surfaced on the play mat**:
  a "Senses & innate abilities" card shows racial senses as badges and innate SLAs as rows, with each
  SLA's daily uses tracked as a pool (`sla:<trait>:<slug>` key, cleared by Rest). Structured on the
  racial traits (`senses` / `spellLikeAbilities`) across all four race tiers. Skill/save/stat bonuses
  (racial, feat, trait, class-feature) **are** real effects.
- Racial **variant heritages** (Aasimar/Tiefling sub-bloodlines) not modeled — standard heritage only.
- **Fly/swim/climb** speeds are display-only; only **land speed** is reduced by armor/encumbrance, and
  that reduction doesn't handle non-proficiency or class-feature exceptions.
- Favored-class **racial** alternative bonuses (beyond +1 HP / +1 skill) not modeled.
- **Armour non-proficiency** reaches the attack roll but not the skill side: the armour check penalty
  already applies to every check in the ACP skill set whether or not you are proficient, where RAW
  limits a *proficient* wearer's to Str/Dex-based skills and adds "all skill checks that involve
  moving" for a non-proficient one. In our catalogue those sets coincide (Ride included), so the
  totals agree; the distinction would only show once a non-Str/Dex movement skill existed.
- **Arcane spell failure** is still display-only — proficiency changes nothing about it (correctly:
  the chance applies to any arcane caster in armour), and Arcane Armor Training has nothing to reduce.

## Phase roadmap

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Level-1 character creator | **done** |
| 2 | **Level-up** — multi-level engine + per-level decisions | **done** (Part A engine/UI + Part B content, 31/31 classes; multiclass added later) |
| 3 | Interactive play sheet — HP/resource/spell tracking, conditions, prepared spells, rest | **done** |
| 4 | Time & campaign clock — buff durations, rest resets | **done** |
| 5 | Live inventory — consumables, charges, encumbrance in play | **done** |

### Phase 2 status (level-up)

**Part A — scaffolding & core numbers: done.** The engine resolves any level 1–20 with correct
BAB, saves, HP (incl. retroactive Con), skill ranks (Int mod as of each level), feats at odd
levels, class bonus feats (`ClassDef.bonusFeats`), ability increases at 4/8/12/16/20, caster
level, and spell slots/day. Model: `CharacterDoc.level` + level-suffixed decision keys
(`feat-L3`, `rogue-talent-L2`) + `hp-rolls` / `ability-increases`; schema v2 migration.
UI: header level stepper, Advancement step (progression table + per-level HP + ability picks),
feat slots grouped by level, skill cap = level. Golden tests at levels 5/7/4 + Toughness
scaling + retroactive-Con + level-down suspend. Single-class only; multiclass model-ready.

**Part B — verified per-class progression content: done (31/31 classes).** Per-level `features`,
`bonusFeats`, and per-level subsystem `ClassChoiceDef.levels` are authored for every class, verified against each class's d20pfsrd table (mechanical facts from source, prose
paraphrased). The data lives in `src/content/class-features.ts` (`CLASS_PROGRESSION`, attached to
the class defs by a loop in `classes.ts`); subsystem option lists in `subsystems.ts`. Subsystem
picks working: rage powers, rogue/slayer talents (+ advanced), alchemist discoveries, magus arcana,
paladin mercies & divine bond, oracle mystery/curse, witch/shaman hexes, arcanist exploits, shifter
aspects, and bonus-feat slots (fighter/monk/wizard/ranger/cavalier/gunslinger/inquisitor/brawler/
swashbuckler/bloodrager/warpriest/hunter). Caster slots gated to verified progressions only
(`CASTER_PROGRESSION`: cleric/druid/wizard/sorcerer/oracle/witch/shaman = full, bard/skald = six).

Remaining Part-B deferrals / fidelity notes:
- **Multi-level spell selection now works.** The Spells step offers spells up to each caster's max
  castable level: spontaneous casters get a per-level "known" slot capped by the known table;
  prepared-book casters get a per-level spellbook with a total free-distribution budget
  (3 + Int at 1st, +2/level) and an over-budget error. `spell-picks` migrated from a flat array to
  `Record<spellLevel, string[]>`. **Spell content**: a core-scope set now spans **levels 0–9**
  across the arcane/divine/druid lists (bard tagged where its level matches), ~130 spells — every
  caster can select spells at every level they can cast. Fuller (exhaustive) lists remain a breadth
  expansion; the single `level` per spell is a known model limitation for spells whose level differs
  by list (e.g. bard).
- **Caster slot tables encoded for 18 classes** (`progression.ts` + `SpellcastingDef.table`, set via
  the `CASTER` map in `classes.ts`): full-9 (cleric/druid/wizard/witch/shaman + sorcerer/oracle),
  six-level bard (bard/skald), six-level spontaneous (inquisitor/hunter/summoner, own known table),
  prepared-six (magus/warpriest), extract (alchemist/investigator), and four-level (paladin/ranger/
  bloodrager, caster level = level − 3). Each verified against d20pfsrd and anchor-golden-tested.
  Paladin/ranger/bloodrager gained minimal `spellcasting` blocks; four-level casters never get a
  creation-time spell step and show nothing before 4th level. Display filters spell levels whose total
  is 0 (hides the cantrip gap and 0-base levels). **Every casting class now has a verified table** —
  arcanist (9-level) and vampire-hunter (four-level) were the last holdouts and are now filled; a
  content test asserts the set of table-less casters is empty.
- **Fixed a latent bard/skald bug:** the six-level per-day table was indexed from 1st level while the
  engine assumes index 0 = cantrips, so bard slots displayed one level off and skipped the Cha bonus
  spell. The table is now cantrip-indexed (cantrips at-will, hidden in display).
- **Every class now has its own subsystem list** (no more cross-class reuse): **slayer and
  investigator** got their own talent lists (`SLAYER_TALENTS` + `SLAYER_ADVANCED_TALENTS`,
  `INVESTIGATOR_TALENTS`, keyed off studied target / inspiration), and the **shaman** its own general
  hex list (`SHAMAN_HEXES` — Wisdom-keyed, with a Witch Hex option in place of reusing the raw witch
  list). Every option list is still a core-scope subset. **Oracle revelations are now interactive** — a source-dependent `oracle-revelation`
  choice filters options by the chosen mystery (`ORACLE_REVELATIONS` per mystery). **All fixed
  per-source progressions now display per source** — `source-features.ts` holds them and the engine
  injects the chosen source's into the advancement progression (`sourceFeatures` in resolve.ts):
  sorcerer bloodline powers, bloodrager bloodline powers (1/4/8/12/16/20), shaman spirit abilities
  (1/8/16/20 — spirit / greater / true / manifestation, all 10 spirits), cavalier order abilities
  (2/8/15, all 7 orders), oracle final revelations (20th, all 10 mysteries), oracle curse effects
  (1/5/10/15, all 6 curses — the curse deepening at each tier), and wizard arcane school powers
  (`SCHOOL_POWERS` — two at 1st + one at 6th/8th, all 8 schools + universalist; the specialist bonus
  spell slot is separately modelled via `CastingBlock.bonusSlot`). Domain granted powers were already
  authored (`DomainDef.powers`). Each is verified against d20pfsrd, has a coverage test (every option
  id maps to abilities) + a golden progression test, and generic placeholder features were removed in
  favour of the real per-source names. **Gunslinger deeds** are named per level. No source-feature
  list remains descriptive-only.
- **vampire-hunter is now fully authored** — a per-level `features` progression (technique bonus
  feats + vampiric focus, stake, relentless line, etc.) and a verified four-level spontaneous caster
  table, so it no longer falls back to the level-1-only stub.
- **Toughness** scales correctly (`max(3, level)` HP), special-cased in the engine.
- **Favored-class bonus is now chosen per level** (`fcb-by-level` map; the overall `fcb` is the default
  for unset levels) — the Advancement table has a per-level HP/skill FCB picker.

Resolved follow-ups:
- **Class-feature effects are now computed** — `collectEffects` folds in `classFeaturesUpTo` effects
  (e.g. druid Nature Sense's +2 to Nature/Survival), alongside racial/feat/trait/armor effects.
- **Repeated subsystem picks enforce per-series uniqueness** — choosing the same rage power/talent/
  hex/exploit at two levels raises an error Issue (`-L<n>` suffix defines the series).

### Phase 2, concretely (the real work)
1. Give `CharacterDoc.decisions` a **level dimension** (per-level records; creation = levels 1..N via
   the same pipeline). Today it's a flat map — this is the main model change.
2. Generalize the engine off level 1: BAB/save curves over class levels, HP per level, skill ranks
   per level, feats at odd levels, ability bumps at 4/8/12/16/20, class features per level,
   multiclassing (stack BAB/saves), favored-class bonus per level.
3. Level-up UI reuses the existing builder steps per level; add retraining/undo of earlier levels.

Everything in phases 3–5 is additive on top of the effect engine (toggleable states with durations,
a "used" counter layer on the stat nodes that already model pools). No rearchitecting anticipated.

## Phase 3 — Interactive play sheet (in progress)

Goal: turn the read-only sheet into a play surface that tracks the mutable state of a session on
top of the resolved (immutable) build. Key idea: a separate **play state** layered over `resolve()`
output — the build (`decisions`) stays the source of truth for maxima; play state holds the current
values.

- **Play state** lives on `CharacterDoc.play` (persisted, migration-safe optional field):
  `{ hpDamage, tempHp, nonlethal, usedSlots: Record<spellLevel, number>, conditions: string[], … }`.
- **Increment 1 (first):** HP tracker (current = max − damage, temp HP, take-damage/heal, nonlethal)
  and spell-slot tracker (per level: used / remaining, tick off, restore) with a **Rest** action that
  clears damage and used slots. Reuses `sheet.stats['hp:max']` and `sheet.spellSlots`.
- **Increment 2 (done):** conditions as toggles on the play sheet feed effects into `resolve()`
  (`CONDITIONS` in `conditions.ts`; `doc.play.conditions` → `collectEffects`). Shaken/frightened/
  sickened (−2 attacks/saves), fatigued/exhausted (−Str/Dex), dazzled, prone, entangled, grappled,
  blinded, stunned. Required wiring **ability-score effects** into the engine (apply `ability:*`
  effects before deriving mods; show in the breakdown) — foundational, also enables future items.
  Non-numeric parts (can't-act, lose-Dex-to-AC, 50% miss) are noted in the description, not computed.
- **Increment 3 (done):** resource pools. The engine computes pool maxima (`classPools` → `sheet.pools`)
  for barbarian/bloodrager rage, monk ki, cleric channel, warpriest fervor, paladin lay-on-hands,
  bard/skald performance, gunslinger grit, swashbuckler panache, magus arcane pool, arcanist reservoir,
  alchemist bombs, investigator inspiration, inquisitor judgment, cavalier challenge. The play sheet
  tracks used/remaining per pool (pips for ≤10, a counter for larger), cleared by Rest. Murky/varied
  pools (oracle, sorcerer, witch, druid wild shape, ranger) omitted for now.
- **Increment 4 (done):** daily prepared-spell layer. Prepared casters (kind ≠ spontaneous) get a
  per-slot picker on the play sheet — prepare from the spellbook (prepared-book) or the class list
  (prepared-list), then tick each as cast; Rest clears cast (keeps the prep). Spontaneous casters keep
  the generic slot pips. Play state gains `prepared` / `castPrepared` (both optional).

Phase 3 is **complete**: the play sheet tracks HP (damage/temp/nonlethal), spell slots (spontaneous)
or prepared spells (prepared), resource pools, and conditions (which fold into the resolved stats),
all persisted and reset by Rest.

## Phase 4 — Time & campaign clock: **complete**

A pure clock module (`src/engine/clock.ts`) over `PlayState`, dispatched by the play sheet — the UI
still does zero rules math. **Everything is stored in combat rounds** (1 min = 10, 1 hr = 600,
1 day = 14,400) so the clock has a single unit; the UI converts at the edges.

- **Timers** (`PlayState.timers`): `{ id, label, remaining, conditionId? }`. A timer may drive a
  condition — when it expires the condition is cleared, so timed conditions flow back through
  `resolve()` with no engine changes (the existing `conditions` → `collectEffects` path does the work).
  A condition stays active while *any* live timer still drives it.
- **Encounter**: `round` (0 = not in combat) + `initiative`. "Roll initiative & start" rolls d20 +
  the sheet's init modifier and opens at round 1 (starting combat does not burn timer time);
  "Next round" ticks the counter and every timer down by one; "End encounter" resets round/initiative
  but **keeps durations running** (a buff cast before the fight is still up).
- **Advance time** (+1 min / +10 min / +1 hr) counts timers down without touching the round counter.
- **Rest** restores the daily resources (HP, slots, pools, cast-prepared) and then lets **8 hours pass**,
  so running effects expire naturally rather than being cleared by fiat. Prepared spells are kept —
  rest clears what was *cast*, not the preparation. Conditions the user set by hand are left alone:
  cancelling a countdown (✕) is deliberately **not** the same as the effect ending.
- Older saved docs predate these fields, so `normalizePlayState()` fills defaults on read (no schema bump).
- 17 unit tests in `clock.test.ts` cover unit conversion, labels, expiry, multi-timer conditions,
  encounter start/end, rest, and legacy play states.

Not modelled: initiative *order* for a whole party (this tracks one character), per-timer effects of
their own (a timer drives a condition or is just a labelled countdown — it can't add arbitrary bonuses),
and calendar dates.

## Phase 5 — Live inventory: **complete**

`src/engine/inventory.ts` (pure, mirroring `clock.ts`) plus a derived `Sheet.inventory`.

- **The build stays the source of truth for maxima.** `resolve()` builds `inventory` from
  `doc.purchases` minus `play.consumed`, so quantities are derived, never a second copy of the
  shopping list. `sheet.load` is now the sum of *carried* weight — **consuming items lightens you**,
  and the encumbrance label/speed follow automatically through the existing pipeline.
- **Play state**: `consumed` (item id → qty used) and `usedCharges` (item id → charges spent).
  Actions: `consume` / `unconsume` / `spendCharges` / `restoreCharges` / `restock`, all clamped so
  you can't spend past what's on hand or restore past what you bought.
- **Content**: `GearDef` gained `consumable?` and `charges?`. Added alchemical weapons (acid,
  alchemist's fire, holy water, thunderstone, tanglefoot bag), ammunition bundles (arrows, bolts,
  bullets), a potion and a wand of cure light wounds — all costs/weights verified against d20pfsrd.
  Torch, rations and healer's kit are marked consumable.
- **Rest deliberately does not restock.** A night's sleep restores HP/slots/pools; it does not refill
  your potion belt. **Restock** is the separate, explicit "went shopping" action.
- **Ammunition is tracked per listed bundle** ("Arrows (20)"), not per arrow — per-arrow tracking
  would need a bundle/unit split in the model and isn't worth the fidelity yet.
- 12 unit tests in `inventory.test.ts` (clamping, restock, derived quantities, load recomputation,
  over-consumption, stale entries on non-consumables).

Not modelled: buying items *during* play (the build's Equipment step is still the shop), containers,
item weight for coins, and per-arrow ammunition.

### Phase 3 breadth fill-in (ongoing)
- **Conditions** expanded 11 → 22 (added panicked, deafened, cowering, pinned, flat-footed, helpless,
  paralyzed, dazed, staggered, nauseated, confused). A `loseDexToAc` flag on conditions now drops the
  Dex bonus from AC/touch/CMD (flat-footed, blinded, stunned, cowering, pinned, paralyzed, helpless).
- **Domain / specialist-school bonus spell slot** — now a distinct, *restricted* slot (`CastingBlock.
  bonusSlot`), not the old +1-to-the-count: a cleric's domain slot offers the union of the chosen
  domains' spell at each level; a specialist wizard's slot offers the spellbook filtered to the
  specialty school. The play tracker renders it with its filtered picker; Rest clears its cast state.
- **Spell save DC** (10 + spell level + casting mod) shown on the play sheet.
- **Multiple pools per class**: paladin now has lay-on-hands **and** smite-evil; monk has ki **and**
  stunning fist. Added druid **wild shape** uses (4th–19th). A **skills panel** (trained skills + totals)
  is on the play sheet.
- **Per-weapon attack lines & breakdown tooltips: done.** The play sheet shows an attack line per
  equipped/carried weapon (main hand, off hand, then purchased weapons) with the iterative sequence
  (`+9/+4`), Str-scaled damage (one-handed +Str, two-handed +1½×, off-hand +½×; ranged adds no Str),
  crit/damage-type/range, and a click/hover breakdown card. At-a-glance stats, HP, and skills got the
  same breakdown tooltips. Not folded (noted, not computed): composite-bow Str, thrown-weapon Dex.
- **Multiclass: done** (rules confirmed against d20pfsrd's Character Advancement page: hit points,
  base attack bonus and saves from each class **add together**; class abilities key off that class's
  own level while character-level effects use the total; no XP penalty in PF1).
  - **Model:** `class-levels`, an array of the class taken at each character level, with unset
    entries falling back to the primary class. A single-class document therefore stores nothing,
    needs no migration, and resolves identically — the whole pre-existing suite passing unchanged
    was the evidence. Gaining a level needs no write either.
  - BAB and saves sum per class, each **rounded on its own level count**: Fighter 1/Rogue 1 is BAB
    +1 (not +2) but gets Fort +2 *and* Ref +2. `sumBab` / `sumSave` in `progression.ts`.
  - Each level takes its own class's hit die and skill ranks; class skills are the union.
  - General feats come from the character level; class bonus feats and subsystem picks from that
    class's level, keeping existing slot keys stable. `FeatSlotKey` gained a separate `charLevel`
    because `level` meant character level for general feats but class level for bonus feats.
  - The **favored-class bonus is earned only on levels in the favored class** — it previously
    counted every level, which would have overpaid every multiclass character.
  - **Spellcasting is per class** (`Sheet.casting: CastingBlock[]`): a wizard 5/cleric 2 casts as a
    5th-level wizard *and* a 2nd-level cleric, with separate caster levels, slot tables and save
    DCs. There is no merged progression, so these are never summed. Prerequisites ("caster level
    5th") use the best class.
  - **UI:** the Advancement table has a class column per level (1st level stays tied to the Class
    step, so there's one place to set the first class); the summary line reads "Fighter 5 / Wizard 1".
  - **The play-sheet tracker is per class too.** `PlayState.usedSlots` / `prepared` / `castPrepared`
    are keyed `classId → spellLevel → …`, and the play sheet renders one panel per casting class
    (each with that class's own save DC, since each casts off its own ability). Expending or
    preparing in one class cannot touch another. Rest clears expenditure for every class while
    keeping every class's preparations.
    - **Schema v3 migrates existing saves**: pre-v3 play state is keyed by spell level alone, and
      is filed under the character's class decision on load. Legacy entries with no class to
      belong to are dropped rather than left in a shape the new code would read as class ids.
      The migration is idempotent and covered by `character.test.ts`.
- **Exotic weapons + the weapon-proficiency rule: done.** The 21 Core exotic weapons are authored
  (kama/nunchaku/sai/siangham, bastard sword, dwarven waraxe, whip, the five double weapons, spiked
  chain, elven curve blade, totem spear, bola, hand and repeating crossbows, shuriken, halfling
  sling staff), read from the weapons table's markup and filtered to Core-Rulebook rows.
  - Exotic weapons only mean anything if **not** being proficient costs something, so the −4
    non-proficiency penalty is now modelled and folded into the attack line with its own breakdown
    row and an explanatory note. This also fixes the same gap for simple/martial weapons — a wizard
    with a longsword previously showed no penalty either.
  - Proficiency draws on three sources: the class list, **racial Weapon Familiarity**, and the new
    **Exotic Weapon Proficiency** feat (parameterised, offering only exotic weapons).
  - Familiarity distinguishes its two halves properly: `proficient` grants the weapon outright,
    while `martial` merely reclassifies an exotic weapon — which is **worthless to a class without
    martial training**. A dwarf fighter wields the waraxe cleanly; a dwarf wizard still takes −4.
    The data lives on the *trait*, so an alternate trait that replaces Weapon Familiarity takes the
    proficiency with it.
  - **Dwarf and gnome were missing their Weapon Familiarity traits entirely** — added, verified.
  - **The class proficiency lists had never been validated**, because nothing consumed them: they
    named `crossbow-light`, `crossbow-heavy` and `shortsword`, none of which are real weapon ids,
    and `sap`, which was not in the catalogue at all. All fixed, with a content test asserting every
    id in a proficiency list or a familiarity resolves — a silent mismatch is now a wrong −4.
- **Firearms: done** (Ultimate Combat). 20 guns authored from the UC firearms table's markup —
  8 early one-handed, 7 early two-handed, 5 advanced — plus the ammunition (black powder, bullets,
  pellets, the five alchemical cartridges, metal cartridges), a powder horn and a gunsmith's kit.
  - `WeaponDef.firearm` (`{era, grip, misfire, burst, capacity, scatter}`) marks a gun; presence of
    that block *is* what makes a weapon follow the firearm rules.
  - Firearms are **their own proficiency group**, not one-exotic-weapon-at-a-time: Exotic Weapon
    Proficiency (firearms) is a single pick covering every gun, so `EXOTIC_WEAPON_OPTIONS` carries a
    group option (`FIREARM_GROUP_ID`) that adds to `groups` rather than `weapons`. The gunslinger's
    class list already said `firearms`; that string is now a real group instead of a dangling id.
  - **The distinctive rules stay notes, not numbers.** Touch AC within the first range increment
    (early) or first five (advanced), the 5×/10× maximum range, misfire → broken → burst, capacity
    and reload action, the −4 for firing a two-handed gun one-handed, and scatter cones are all
    annotations on the attack line. None of them is a bonus to a total, and the engine cannot know
    the range to the target — so inventing a number would be worse than stating the rule.
  - **Gunsmithing** is authored and granted to the gunslinger at 1st, closing the last unmodelled
    granted feat. The **battered starting firearm** itself is not granted as an item.
  - Deliberately not authored, each for a stated reason: the **culverin** (its row gives no cone size
    for its grapeshot, and it carries its own unsupported-firing rules), the **breech-loader** and
    **air repeater** (their table rows carry no source at all), and the four later-supplement rows
    (dragoon pistol/musket, paddle-foot pistol, cylinder rifle) as out of scope.
  - Known upstream conflict: the **dragon pistol**'s table row prints a 20 ft. range increment while
    its own description says 10 ft. The table wins, as the printed stat block; noted in the data.
  - Several guns (axe musket, warhammer musket, dagger/sword-cane pistol, buckler gun) **double as a
    melee weapon**, and the firearm table carries no melee profile for them. Rather than invent one,
    the attack line says only the firearm mode is modelled (`WeaponDef.note`).
- **Composite bow Strength ratings: done.** A composite bow is built to a rating, and the rating is a
  property of the **owned bow** (`ItemQuality.strRating`) rather than six catalogue entries — which is
  how the rules read, even though the weapons table prints one row per rating.
  - The rating **caps** how much Strength bonus reaches damage (Str +4 with a +2 bow adds +2), a bow
    rated above your Strength costs **−2 to hit** (its own breakdown row), and a Strength **penalty**
    applies to damage in full regardless of rating — the rating is a maximum on the bonus, not a floor
    under the penalty.
  - Priced per point by the bow: **100 gp** for a composite longbow, **75 gp** for a shortbow, charged
    alongside `qualityCost` rather than through the enhancement curve. The picker's option labels show
    what the whole bow comes to, matching the printed +0…+5 rows exactly.
  - **Slings were the silent gap this uncovered.** The attack-line note had always read "no Str to
    damage (composite bows and slings excepted)" — but slings got no Strength at all, so the note
    described a rule the engine did not implement. The sling and the halfling sling staff now add the
    full Strength modifier, as their descriptions specify.
- **Thrown weapons: done.** A melee weapon with a range increment (dagger, club, shortspear, spear,
  trident) now produces a **second attack line** rather than a note the reader has to apply. The two
  modes are genuinely different attacks: thrown rolls off **Dex**, melee off Str.
  - Thrown adds Str to damage but **never the 1½× two-handed multiplier** — that rule is about a
    weapon "you are wielding two-handed", and a thrown one has left your hands. A Str 18 fighter's
    spear reads **1d8+6 melee, 1d8+4 thrown**, which is the case that makes the distinction visible.
  - Thrown range caps at **five** range increments (projectile weapons get ten), stated on the line.
  - **Power Attack does not reach the thrown line** — it is melee-only, and the existing `kind`
    gate handles that for free once throwing is a ranged attack. Off-hand throwing halves Str as
    any off-hand attack does. Enhancement, masterwork and weapon feats apply to *both* modes: it is
    one weapon.
  - `AttackLine.mode` distinguishes them. The two modes share a weapon `id`, so **anything keying
    attack lines must include the mode** — the play sheet's React key does.
  - Weapons that are already ranged (javelin, dart, shuriken, bola) keep their single line; throwing
    is their only mode.
- **Spell effects on the play sheet, and dice rolling: done.**
  - **Running buffs are real numbers now.** A `Timer` gained `effects: Effect[]`, resolved at cast
    time from the caster level and stored as plain data, and `resolve()` folds running timers into
    the same typed-stacking pipeline as conditions. Casting Divine Favor at CL 6 moves the attack
    line from +3 to +5 and its damage from 1d8+3 to 1d8+5; letting the minute run out puts them back.
    Nothing new was needed in the stacking rules — two Divine Favors take the higher (both luck),
    Bless and Divine Favor stack (morale vs luck), Mage Armor and Shield stack (armor vs shield).
  - **`damage:weapon` is a new effect target**, because weapon damage had none: it is per-weapon,
    not a printed stat. It rides every attack line's damage with its own breakdown row. This also
    fixed **Sickened**, whose −2 to weapon damage had been prose the engine never applied.
  - **`skill:all`** was added alongside the existing `save:all`, for Prayer.
  - **12 buff spells authored** (`spell-effects.ts`), each scaling clause read from its own spell
    page: divine favor, bless, prayer, aid, shield of faith, mage armor, shield, barkskin, haste,
    expeditious retreat. Spells whose effect is a miss chance, an area, or target-dependent stay
    prose — the engine cannot total them honestly. Bless's fear-only save bonus is an
    **annotation**, not a total, which is the same line drawn everywhere else.
  - **`SpellBuffDef.at(casterLevel)` is a function, not a table**, because the scaling genuinely
    differs in shape: "+1 per three levels, max +3" and "+2, plus 1 per six, max +5" share nothing.
  - **Dice live in `src/engine/dice.ts`** — pure functions over an injected `Rng`, so rolling is
    testable with scripted dice and `resolve()` stays completely deterministic. Attack rolls read
    the weapon's threat range from its crit string; damage parses the sheet's own damage strings
    (including a double weapon's `1d6/1d6`, which rolls one end) and never deals less than 1.
  - **~30 damaging spells carry rollable formulas**, capped where the spell caps: fireball at 10d6,
    burning hands at 5d4, magic missile growing in *missiles* rather than dice. Healing is labelled
    as healing rather than damage.
  - **The roll log is session-only React state**, deliberately not persisted: a roll is a moment,
    and a log restored from a session three days ago would be noise.
  - Casting a buff works from two places — the prepared-spell `cast` button (which also spends the
    casting) and a picker in Running effects, which is the only route a **spontaneous** caster has,
    since their casting is an anonymous pip with no spell identity.
  - Not modelled: expending the slot from the picker (it says so), Haste's extra attack and its
    twice-normal-speed cap, and Aid's temporary hit points (rollable, but entered by hand).
- **Saving throws are rollable on the play mat, and conditional bonuses finally do something.**
  `Stat` gained `conditional: ConditionalBonus[]` — the same bonuses it already rendered as
  `annotations` strings, now structured. A conditional bonus is useless as prose at the moment you
  roll a save against the very thing it covers, so the save panel offers each one as a **switch**,
  off by default, and the engine adds the ones turned on. A dwarf's Hardy reads "+2 vs poison,
  spells, and spell-like abilities" and can be included in the roll that needs it.
  - `rollSave` owns the outcome rather than letting the caller compare totals, because **a natural
    20 always saves and a natural 1 always fails** whatever the DC and the modifiers say.
  - The DC is optional: without one the roll is reported and left to whoever set the difficulty.
  - Both stat renderings now come from **one formatter**, so a breakdown card and a roll toggle
    cannot describe the same bonus differently.
- **Two buff spells were missed in the first pass and have been added**: **Bull's Strength**
  (+4 enhancement to Strength — an ability buff, so attack, damage, CMB and Climb all follow from
  the one change) and **Protection from Evil**, whose +2 AC and +2 saves are *both* evil-specific
  and therefore total nothing, existing only as conditional bonuses the save panel can switch on.
- **Typed damage entry: done** (`src/engine/damage.ts`). The HP tracker's `damage(n)` took a raw
  number and knew nothing about it, which is why damage reduction and energy resistance had no way
  in. The play sheet now takes an **amount plus a damage kind**, and the engine decides what
  actually lands. This is the other half of the game from `resolve()`: that computes what the
  character rolls, this computes what a number coming the other way is reduced to.
  - Three rules, each excluding the others: **energy** damage meets resistance of that type and
    never DR; **physical** damage meets DR and never resistance; **untyped** (a spell naming no
    type) meets neither, because spells and spell-like abilities ignore DR.
  - **Neither stacks.** The best single resistance applies — a spell's resist 20 does not add to a
    racial resist 5. DR is subtler: the best applies *in a given situation*, so which one wins
    depends on the attack. A barbarian 13 under stoneskin takes **10** from a plain sword (stoneskin's
    DR 10) but **17** from an adamantine one (stoneskin bypassed, the barbarian's DR 3 still there)
    — neither 20 nor 10. That is why the UI asks what got through rather than deriving it: only the
    player knows what hit them.
  - `Sheet.defenses` is fed from three sources: **racial energy resistance** (8 traits — aasimar,
    tiefling, suli and the elemental-blooded races — which existed only as prose and are now
    structured), **class DR** (barbarian, bloodrager, skald, where the amount is simply how many of
    the listed levels you have reached), and **running buffs**, via new `Timer.dr` / `.resistances`.
  - **Stoneskin** is the first buff that grants no stat bonus at all, so `SpellBuffDef.at()` can now
    return `dr`/`resistances` beside `effects`. Its discharge (10 points prevented per caster level)
    is not counted down, and says so.
  - Still not modelled: **resist energy** and **protection from energy**, which need a cast-time
    energy-type parameter the buff picker has no mechanism for; protection from energy is also a
    depleting pool rather than a flat reduction.
- **Self-directed attacker spells: done** — spiritual weapon and flaming sphere. These act once a
  round on your turn, so they belong on the mat as a **running timer that prompts a roll**, not as a
  bonus to the caster's own numbers. This is why they were deferred earlier — the mat had no
  recurring-per-round mechanism, and `Timer` had proven it could carry structured data only after
  the buff and DR work.
  - `Timer.attacker` (`IndependentAttacker`) is resolved from the caster at cast time and frozen:
    spiritual weapon strikes with the caster's **BAB (iteratives) + Wisdom** — not the casting
    ability — for 1d8 + 1 per three levels (max +5); flaming sphere makes **no attack roll**, deals
    3d6, and carries its **Reflex DC** (10 + casting mod + spell level) for the target to save
    against. The chip shows a d20 button only when it actually attacks.
  - `spellAttackerTimer(spell, ctx, id)` reuses the existing `iterativeBonuses` (now exported from
    resolve). The play sheet's cast picker is the buff picker generalised — both buffs and attackers
    are running timers, chosen by the spell's list at the caster level that casts it, and the
    prepared-spell `cast` button starts either.
  - Deliberately fixed at cast time (with a caveat saying so): spiritual weapon's BAB does not pick
    up a later Haste; its threat range defaults to ×2 because the engine does not know the deity's
    favored weapon. Not modelled: the move action to redirect either one.
- **Concealment miss chances: done** — the post-attack step. Concealment does not modify the
  attack roll; it is a *separate* d% rolled after a hit connects, per the rules ("make the attack
  normally — if the attacker hits, the defender must make a miss chance roll"). So it lives in
  `dice.ts` as `rollMissChance`, not in `resolve()`. Concealment is 20%, total concealment 50%, and
  neither stacks, so the mat offers the single applicable chance as a target selector.
  - On the play sheet a **Target** selector (in the open / concealed / total) applies to every
    attack roll until changed; when set, each attack also rolls the d% and the log reads
    "concealment 20%: rolled 12 — missed through concealment" with a **concealment miss** badge.
  - A percentile at or under the chance misses; a natural-20 threat can still be spoiled by
    concealment, which the browser run confirmed. A natural 1 has already missed, so no d% is rolled.
  - This is the caster's *offense* — swinging at a concealed foe. The defensive side (blur,
    displacement on the character) is the GM rolling against them, so it is not a player action and
    is not modelled here; the spells stay prose.
- **Resist energy: done — the first cast-time-parameterised buff.** `SpellBuffDef` gained an
  optional `param` (label + options) and `at(cl, param)`, so a spell can ask a question when cast.
  Resist energy grants **resist 10 against a chosen energy type, 20 at CL 7, 30 at CL 11**, for 10
  minutes per level — a resistance, not a stat bonus, so it rides `resistances` and flows into the
  same `Sheet.defenses` the typed-damage entry already reads. Verified end to end: CL 7 fire cast,
  12 fire in → 0.
  - The play sheet's cast picker shows the energy-type dropdown when the chosen spell has a `param`,
    and Cast is disabled until a type is picked. `spellBuffTimer(spell, cl, id, param)` resolves the
    choice once (an unknown/absent param falls back to the first option) so the chip label and the
    resistance always name the same type — "Resist Energy (Fire, CL 7)". The prepared-list cast
    button passes no param and so takes that visible default, correctable by re-casting.
  - Still deferred: **protection from energy**, which is not a flat resistance but a **pool** (12
    points absorbed per caster level, then it ends) — that wants the `usedPools` mechanism, not the
    resistance one, so it is its own piece of work.
- **Action economy: done** (`src/engine/actions.ts`) — the turn tracker, and the structural piece
  the sphere-redirect and a proper protection-from-energy pool were both waiting on. A turn hands
  out one standard, one move and one swift action; `PlayState.actionsUsed` records what's spent and
  the clock **refreshes it every round** (also on start/end encounter and rest). Free actions and
  the 5-foot step are not budgeted — the rules cap them loosely, so tracking them would be noise.
  - `spendAction(used, cost)` applies the rules one slot can cover another with: a **move you no
    longer have downgrades your standard action** ("you can take a move action in place of a
    standard action"), and a **full-round action needs both** standard and move free. It returns
    the new budget or leaves it untouched, so the mat never has to know the rule.
  - On the play sheet a **This turn** row (combat only) shows the three actions as toggle pips plus
    quick buttons (attack / full attack / cast / move / **direct a sphere** / draw / swift) that
    spend through the engine and disable when they don't fit, and a **New turn** reset. Verified:
    two moves spend the standard as the second; a full attack blocks a follow-up attack but leaves
    the swift; Next round refreshes.
  - This closes the sphere-redirect note from the self-directed-attacker work — directing a
    spiritual weapon or flaming sphere is now a real move action on the tracker. **Protection from
    energy** (a depleting pool) is still deferred; the action economy was the shared prerequisite,
    not the pool itself.
- **Protection from energy: done — the last excluded spell effect.** It is a **depleting pool**,
  not a flat resistance: it absorbs the whole chosen energy type until **12 points per caster level
  (max 120)** are spent, then discharges. `Timer.absorb` holds the pool; `applyDamage` reports a
  `deplete` so the play sheet subtracts what was absorbed and removes the timer at zero — the engine
  stays pure, the mat holds the state.
  - **Absorb takes precedence over resistance and never touches the same points**: the pool soaks
    up to its remaining charge, and only the overflow on the discharging hit reaches resist energy
    (the rules: "the protection spell absorbs damage until its power is exhausted"). Verified end to
    end — a CL 6 fire pool (72) took 50 fire to 0, then 30 more absorbed 22, discharged, and let 8
    land; the chip and defenses line disappeared when the pool emptied.
  - Uses the resist-energy cast-time param for its type, and the chip shows the pool remaining live.
- **All the excluded spell-effect categories are now resolved or accounted for.** Miss chances,
  DR/energy resistance, self-directed attackers, the action economy and both energy wards are done;
  what stays prose (target-imposed conditions, areas, utility) genuinely cannot be totalled honestly.
- **Power Attack & two-weapon fighting: done** (`src/engine/combat.ts`, numbers verified against both
  feat pages). These are **declared per attack**, not passive, so they live in play state
  (`PlayState.powerAttack` / `twoWeapon`) as play-sheet toggles and are folded in **only while on** —
  a character who owns Power Attack but isn't using it must still see their honest attack bonus.
  - Power Attack: −1/+2, worsening at BAB +4 and every 4 after; ×1½ damage two-handed, ×½ off-hand;
    melee only. Requires the feat.
  - Two-weapon: −6/−10, or −4/−8 with a light off-hand weapon; the feat lessens the primary by 2 and
    the off hand by 6. The off hand gets **one** attack (plus Improved/Greater at −5/−10), not the BAB
    iteratives. Both hands are penalised; carried weapons are not.
  - **Gated in the engine, not just the UI.** The flags can outlive their preconditions (unequip the
    off-hand weapon with the toggle still on), and a stale flag must never alter a number — this was
    a real bug caught in browser verification, where a one-weapon fighter showed +3/−2 instead of
    +9/+4. The toggle's lit state now mirrors what the engine actually applied.
  - `Sheet.combatOptions` reports availability, so the UI still does zero rules math.
- **Still thin:** resource pools still omit oracle/sorcerer/witch/ranger/hunter/summoner/shaman/slayer/
  brawler (varied or at-will resources); the domain/school slot is a count approximation (restriction
  not enforced).
