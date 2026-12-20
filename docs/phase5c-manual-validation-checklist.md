# Phase 5C · Manual In-Game Validation Checklist

> **Important:** Automated snapshot, compatibility, passive-connectivity, `.build` round-trip, offline HTML, and browser tests are complete. **Actual in-game Path of Exile 2 gameplay validation has NOT been performed by automation.** Every item below remains **PENDING** manual player verification in-game. Do not modify your live PoE 2 game directory automatically — copy test `.build` files from `data/planner/phase5c-exports/` only when you choose to test them manually.

## General import & ID checks (all reference builds)

- [ ] **PENDING** — Record the exact live PoE 2 client patch version before testing.
- [ ] **PENDING** — Copy a generated `.build` file from `data/planner/phase5c-exports/` into PoE 2's build import interface and verify the game accepts the JSON without schema errors.
- [ ] **PENDING** — Confirm the displayed Class and Ascendancy match the exported `ascendancy` ID (`Witch2` = Blood Mage, `Shadow1` = Assassin, `Shadow2` = Infiltrator, `Huntress1` = Amazon, `Monk2` = Invoker, `Warrior1` = Titan, `Sorceress1` = Stormweaver).
- [ ] **PENDING** — Confirm every exported active skill and support gem ID resolves to the exact named gem in-game (record any unrecognized or renamed IDs).
- [ ] **PENDING** — Confirm the connected passive path and ascendancy path allocate cleanly in-game within the stated regular and ascendancy point budgets.

## Reference Build 1 — Blood Mage Spark (Level 88, Gelid Staff, T15 Maps & Bosses)

Workspace files: `data/planner/phase5c-exports/blood-mage-spark-t15.build` and `data/planner/phase5c-exports/blood-mage-spark-t15.html`

- [ ] **PENDING** — Import `blood-mage-spark-t15.build`. Check Gelid Staff, Spark rank 19 with three supports, Orb of Storms with two supports, and the exported passive IDs. Confirm 80 Spirit remains after accounting for 20 already reserved. The full progression tree and optional support swaps are separate from this loadout.
- [ ] **PENDING** — Verify effective Spark level, actual character sheet Critical Hit Chance, Critical Damage Bonus, and Casts per Second on your level 88 Witch with Gelid Staff.
- [ ] **PENDING** — Compare **Mapping** vs **Bossing** support swaps on comparable 2-modifier T15 maps:
  - Test `Ballistics` vs `Prolonged Duration II` for pack clear casts-per-pack and boss repeat-hit uptime.
  - Note: In PoB 1.0.0 snapshot data, `Ballistics` and `Vilenta's Propulsion` both carry `gemFamily: "Projectile Speed"`. Verify in-game whether PoE 2 allows socketing a Lineage support alongside a non-Lineage support of the same family, or rejects the pair.
  - Test `Lightning Attunement` separately on regular Spark vs Cold-Infused Spark (verify Cold damage penalty impact).
- [ ] **PENDING** — Measure actual **Sanguimancy** Life cost per cast and Life spent per second at your live cast rate on a **lone T15 map boss** (no kill recovery). Verify whether `Vitality Siphon` spell leech + periodic `Life Remnants` pickups sustain Life safely during movement phases.
- [ ] **PENDING** — Verify total Spirit, existing reservations (including any `Cast on Critical` + `Arc` setup if used), Weapon Set 1 / Weapon Set 2 skill assignments (`Horror Mast` / `Gelid Staff` vs curse/exposure Set 2), and elemental/chaos resistance caps (75% elemental, positive chaos).
- [ ] **PENDING** — Compare any gear upgrades within the **2 Divine + 60 Chaos** budget in Path of Building / live trade before purchasing; record actual sustained gain rather than theoretical multipliers.

## Reference Build 2 — Shadow → Assassin Poison Daggers (Act 1 through Endgame)

Workspace files: `data/planner/phase5c-exports/assassin-poison-daggers.build` and `data/planner/phase5c-exports/assassin-poison-daggers.html`

- [ ] **PENDING** — Import `assassin-poison-daggers.build` and verify Shadow1 (Assassin), Crone Knife, Viper's Bite and Viper Strike with the exported supports. The following leveling and alternative skill experiments require separate setup.
- [ ] **PENDING** — Verify Act 1–3 progression gates in-game: `Viper Strike` + `Shroud` + `Ethereal Knives` (Act 1), `Cobra Lash` + `Whispers of the Damned` + Assassin Ascendancy (Act 2), `Viper's Bite` at Lv 31 / Tier 9 gem + 60 Spirit for `Herald of Plague` + `Wind Dancer` (Act 3).
- [ ] **PENDING** — Test `Shroud` Stealth entry and verify whether `Ethereal Knives` from Stealth applies Spectral Impales without breaking Stealth, and whether `Cobra Lash` chains from Stealth as expected.
- [ ] **PENDING** — Test **Poison → Necrotic Poison** conversion loop (`Viper Strike` regular poison → `Viper's Bite` serpent highlight/snap conversion) on both packs and a lone boss.
- [ ] **PENDING** — **Critical Ascendancy interaction check:** Verify `Lethal Venom` ("Cannot inflict non-Necrotic Poison on targets already inflicted with non-Necrotic Poison") alongside dual-wield `Viper Strike` and `Building Toxins` (+1 Poison cap). Record whether `Lethal Venom` caps regular poison stacks to 1 before `Viper's Bite` conversion and whether `Reaper's Touch` / `Soul Collector` / `Into the Shadows` is preferable when stacking multiple regular poisons.
- [ ] **PENDING** — Test **lone-boss recovery** (no adds): verify Life/Mana flask uptime and `Infused Flesh` recoup when `Leeching Toxins` (on-kill Life), `Infused Edge` (on-kill Mana), and `Soul Collector` (Killstreak) are inactive.

## Regression Builds (Optional Cross-Class Spot Checks)

- [ ] **PENDING** — **Blood Mage Dagger Hybrid** (`blood-mage-dagger-hybrid.build`): Test `Bonestorm` → `Blade Vortex` Impale extraction on a lone boss without kill recovery; record channel life drain, blade uptime, and remnant pickup safety.
- [ ] **PENDING** — **Amazon Lightning Spear** (`amazon-lightning-spear.build`): Verify `Critical Strike` excess accuracy conversion, `Lightning Spear` primary hit vs secondary bolt physical leech limits, and `Herald of Thunder` Spirit reservation.
- [ ] **PENDING** — **Invoker Quarterstaff** (`invoker-quarterstaff.build`): Verify `Glacial Cascade` / `Ice Strike` Freeze consumption and `Herald of Ice` shatter clear.
- [ ] **PENDING** — **Titan Mace** (`titan-mace.build`): Verify `Earthquake` / `Sunder` Armour Break consumption and `Ancestral Cry` empowerment timing.
- [ ] **PENDING** — **Stormweaver Caster** (`stormweaver-caster.build`): Verify `Spark` / `Arc` + `Orb of Storms` mana regeneration and Exposure uptime.
- [ ] **PENDING** — **Dynamic Off-Meta** (`infiltrator-spectral-impale.build`): Verify Shadow → Infiltrator `Target: Maligaro's Workshop` Spectral Impale extraction and Neurotoxin application.
