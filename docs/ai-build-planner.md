# AI build planner for Exile Atlas

Research and implementation proposal · 18 December 2026 · PoE 2 version 1.0 · [GitHub issue #2](https://github.com/MrWinRock/exile-atlas/issues/2)

## Shared progress · issue #2 · codex/ai-build-planner

**Phase 4F complete.** Open **Builds → Discover builds** to compare up to three snapshot-backed choices and save a new draft. AI selection is optional. For the earlier examples open **Builds → Explore builds**. The temporary preview covers 71 nodes across Blood Mage, Amazon, Deadeye and Pathfinder, plus six skill examples. It runs from a pinned snapshot, compares revisions when the tree service is available and leaves saved drafts alone. Choose Bow or Spear to compare the three lightning projectile builds. Dagger and Wand retain the Blood Mage recipes. Review requests locally or opt into server-side interpretation. Hosted provider testing remains pending. No in-game validation yet.

**Next task** — Phase 4G after approval — Detect patch changes, stage snapshots, compare coverage and run regressions before promotion. Verify skill and passive IDs in the game before claiming import compatibility. Keep issues #3 through #9 separate.

**Handoff for Codex, Antigravity and Claude** — Update this section and the checklist with the current scope, evidence, limitations and next task when switching tools. The local branch and this document track implementation. GitHub #2 holds the original proposal.

- Data and rules live in [the pinned subset](../src/lib/blood-mage.json) and [the reader logic](../src/lib/blood-mage.ts). Game data © Grinding Gear Games. Preserve both the source commit and Git tree revision when refreshing. Recheck the skill explanations before updating.
- The [reader](../src/components/blood-mage-reader.tsx) uses the shared passive planner. Free connectors remain allocated but cost zero. Revision mismatches keep the historical preview visible.
- Open **Check weapon and support** within the reader. The [reviewed catalogue](../src/lib/build-catalogue.ts) covers two daggers, one wand, one bow, one spear, six gems and two supports. Checks assume available sockets and support capacity. Treat missing stats as incomplete. The physicalLeech flag only describes a potential source for a particular mode. It cannot establish sustained recovery.
- To refresh the catalogue, verify metadata IDs against the pinned PoB gameId fields and bases linked below, including [wands](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/3d6df1a6600976d50131baa5698e606f31e51db5/src/Data/Bases/wand.lua). Compare [Rapid Casting I](https://poe2db.tw/us/Rapid_Casting_I) and [Life Leech I](https://poe2db.tw/us/Life_Leech_I) eligibility and the six linked skill pages' Level Effect tables through gem level 20. Recheck alternate modes, update catalogueVersion and rerun [catalogue tests](../tests/build-catalogue.test.ts). Do not extrapolate attribute curves to other skills.
- [Phase 2 comparison](../src/components/build-ideas.tsx) ranks [three reviewed recipes](../src/lib/build-ideas.ts) by goal, then preferred weapon. Locks filter options. Character fields are optional. Each recipe assumes four paid points, minimum gem ranks and support capacity. Saving adds an independent draft in Your library. Preview allocations replaces only the temporary node preview.
- **Compare Amazon with Blood Mage** holds weapon and skills fixed. The [Amazon subset](../src/lib/amazon-reference.json) comes from the same GGG commit as Blood Mage and includes all 19 Amazon nodes. The comparison uses the four-point Critical Strike and Mystic Harvest paths. Refresh both subsets together. [Amazon mechanics](https://poe2db.tw/us/Amazon) depend on excess attack hit chance and an existing leech source.
- **Check Cast on Critical** uses the [unmodified level 14 reservation](https://poe2db.tw/us/Cast_on_Critical) and the pinned PoB gem ID. [Reservation checks](../src/lib/spirit-check.ts) require level 58, 103 Int and 100 Spirit after existing reservations. They apply to the optional dagger variant alone. The draft records Spark and the trigger separately with manual socketing instructions. Reservation modifiers, trigger frequency and sustainable costs remain unverified.
- Phase 2 was verified with 362 passing tests via `bun run test`, type checking, ESLint on changed TypeScript files, `bun run build` and 12 production desktop/mobile checks for build-intent, amazon-spirit, blood-mage, build-ideas and build-comparison. The Windows Turbopack dev server reported an ioredis alias error in this worktree. The production API status returned HTTP 200. On this Windows host Git Bash and the Next.js test server required running outside the sandbox.

## Phase 4 redesign · dynamic build discovery

**Phase 4F complete — ranked comparisons and editable drafts.** The seven existing templates remain regression fixtures and fallbacks. Coverage starts at 71 explained nodes across four ascendancies. Importing a record does not establish that a combination works.

Players can ask for an unusual class, weapon, skill or playstyle. Weapon preferences are soft unless locked. AI searches versioned facts, proposes combinations by stable ID and explains validated choices. The application enforces compatibility, budgets, character requirements and export integrity. Preserve unknowns and patch conflicts. External research can supply cited leads for missing interactions, subject to verification before use.

| Stage | Scope and acceptance |
| --- | --- |
| 4A | Automatically ingest pinned GGG tree data and Path of Building weapon bases, active gems and supports. Preserve IDs, source revisions, checksums, missing fields and counts. Reject malformed updates and retain the last good snapshot. |
| 4B | Index mechanics by ID, class, tags and text. Retrieve relevant records across classes with source evidence and explicit gaps. |
| 4C | Evaluate requirements, weapon restrictions, modes, supports, resource reservations, passive paths and recovery. Distinguish compatible, incompatible and unknown with reasons. |
| 4D | Generate diverse candidates from retrieved facts using structured model output. Allow combinations beyond the seven templates. |
| 4E | Reject invented IDs and invalid combinations. Bound retries and quota usage, then fall back safely. |
| 4F | Rank eligible builds against player goals. Explain trade-offs and evidence, compare alternatives and save one editable draft. |
| 4G | Detect patch changes and stage new snapshots. Diff coverage and run compatibility, provider and export regressions before promotion. |

Use Monk, Warrior and Sorceress with quarterstaves, maces and caster weapons as cross-class acceptance cases. Keep hosted credentials server-side. Use local Ollama during development. Issues #3 through #9 remain separate.

### 4A checkpoint · verified ingestion

Run `bun run planner:ingest` from the repository root. It reads 23 pinned files and verifies source and output SHA-256 checksums before replacing `data/planner/1.0.0/snapshot.json`. An offline replay using `bun run planner:ingest --offline` produced identical output. The raw cache and derived snapshot stay local. The repository tracks the importer and reviewed lock.

- 12 class records, 27 named ascendancies, 5,593 passive records and 506 nodes assigned directly to named ascendancies. Abyssal Lich has no direct records under its own ID.
- 1,247 distinct gem game IDs. The 663 active and 660 support tags overlap on 76 records. Repeated outer Lua keys are preserved by game ID.
- 461 weapon bases including 51 flagged hidden. Keep hidden and unreleased content out of recommendations. Quarterstaves retain the Warstaff subtype. Runeforged Sturdy Crossbow is quarantined because the source gives two conflicting LightningMax values.

### Phase 4F complete · compare and save discovery results

- Open **Builds → Discover builds**. Review the example character and budgets. Try Blood Mage with Dagger and Blade Vortex. A preference may yield to a stronger choice. Lock a choice to require it. Locking Bow and Blade Vortex together gives no result. Changing an input clears stale results. **Explore builds** still opens the reviewed examples.
- `GET /api/planner-discovery` lists snapshot choices. The UI sends `useAI: false` by default and spends no model quota. Opting in permits server-side selection under Phase 4E limits. Existing POST clients that omit the flag keep their previous policy. The comparison explains fallback and shows up to three different main skills.
- `src/server/game-data/planner-ranking.ts` filters incompatible links and sorts complete checks ahead of uncertain results, then prioritizes checked main skills. Within a tier the score rewards main skill preference (+8), up to four matching terms (+3 each), requested leech eligibility (+3) and weapon preference (+1). It discounts unresolved checks, point costs and support attribute requirements. A fully checked preferred weapon can retain one comparison slot. Goal terms are a heuristic. Inspect the actual mechanics before deciding.
- Compare skill links, conditional recovery, trade-offs, Spirit, point costs and required support attributes. Expand evidence for descriptions, sources, game IDs, passive stats and validation reasons. **Needs verification** marks unresolved checks. Neither sustained recovery nor DPS is established.
- **Save new draft** creates a separate library entry without replacing the open editor. **Edit draft** opens that saved copy. The original snapshot fingerprint, explanations and cautions stay in the notes. Edits do not rerun discovery. Verify IDs in game before claiming import compatibility.
- **Verification** — 421 unit tests, TypeScript, targeted ESLint, four snapshot verifiers, production build and 22 desktop/mobile browser tests passed. In production loopback with a one-call Redis cap, snapshot-only comparison used zero attempts. Ollama then selected Blade Vortex, Bonespear Field and Bonestorm for the locked dagger. The next request returned three local options without another call. Run `bun run planner:ingest` before snapshot tests on a fresh clone. `bun run scripts/verify-planner-discovery.ts` covers draft export and reparse. `bun run test:e2e e2e/planner-discovery.spec.ts` covers save, edit, reload, locks and simulated quota fallback.
- **Next after approval** — Phase 4G. Detect patch changes, stage new snapshots, diff coverage and run compatibility, provider and export regressions before promotion. Keep #3–9 separate.

### Phase 4E complete · validation, quota and fallback

- Use the Phase 4D CLI command below or send the same fields as JSON to same-origin `POST /api/planner-discovery` with numeric budgets and arrays for repeated inputs. Requests and model evidence are each limited to 16 KiB. Responses use `Cache-Control: no-store`. Invalid inputs return 400, oversized bodies 413, unsupported content types 415 and wrong origins 403. Missing or altered snapshot data stops discovery with 503 on the API.
- For live selection, set `BUILD_AI_PROVIDER=ollama`, a positive `BUILD_AI_DAILY_LIMIT`, `REDIS_URL` and the exact web `APP_URL`. Discovery uses loopback `qwen3-vl:4b-instruct`. CLI and API share the existing intent quota. Reserve before each dispatch, including failures and retries. The shared limit is four attempts per visitor per minute and the configured total per UTC day. Direct clients share one visitor bucket unless a trusted proxy supplies the address. Hosted discovery is disabled.
- `planner-selection.ts` accepts only one to three distinct option indexes with a link belonging to that exact option. Unexpected fields, invented references and duplicate options invalidate the entire reply. Candidates come only from checked snapshot records. Unknowns remain visible. At most one retry follows malformed or truncated output, with a new reservation, a shared 60-second deadline and 180 output tokens per attempt. Transport failure falls back immediately. Cancellation stops further dispatches.
- Read `source` (`ollama`, `fallback`, `none`), `reason`, `attempts` and `usage` alongside candidates. Usage includes only reported counts. Budget exhaustion, disabled AI, failed quota service, invalid replies or unavailable Ollama use up to three deterministic choices from the same pool, preferring compatible options. An empty pool never dispatches. Preserve locks and unresolved checks when displaying results. No prompts or raw model replies are returned.
- Run `bun run test`, the four snapshot verifiers below, and `bun run scripts/verify-build-quota.ts` with an isolated Redis DB 15 as described in Phase 3. A simulated invalid reply consumed two reservations. With one call left, Redis blocked the retry. The CLI kept the locked dagger and Blade Vortex with zero calls when Redis was missing. Production loopback verification with a one-call cap returned three locked dagger choices via Ollama (3,036 input and 65 output tokens), then three fallback choices with zero further calls. The intent endpoint also respected the exhausted quota.

### Phase 4D complete · local build candidate discovery

- Ingest the locked snapshot and start local Ollama with `qwen3-vl:4b-instruct` installed. Run `bun run planner:discover --class Witch --ascendancy "Blood Mage" --goal "physical attacks with life leech and critical hits" --weapon Dagger --skill "Blade Vortex" --level 65 --str 60 --dex 100 --int 100 --sockets 2 --points 10 --ascendancyPoints 4 --spirit 100 --reserved 20 --utilitySockets 1`. Replace soft preferences with `--lockWeapon Dagger` or `--lockSkill "Blade Vortex"` to require them on the main skill. The companion shares the weapon and can be a different skill.
- `src/server/game-data/planner-discovery.ts` retrieves versioned facts for up to eight distinct main skills with up to three link choices each. The first available rank is the default. Physical leech links check up to four modes for source evidence. The model selects up to three distinct skill options and their link indexes in one structured response. The CLI returns pinned IDs, input requests, checks, patch and snapshot hash. Phase 4E adds the same-origin endpoint and quota policy above. The preview UI remains unchanged.
- `planner-loadout.ts` adds up to three supports per group within the socket budgets. The companion is optional and drawn from movement skills, marks, warcries, curses, guards and buffs. Its socket budget defaults to zero. Both groups count toward support capacity along with any repeated `--otherSupport` inputs. Supply both Spirit inputs to consider reserving buffs. Review `mainStatus`, `companion.checks`, aggregate `status` and `budgets`. Unknowns propagate. Base costs are informational. Conditional effects, damage, sustain and actual gear still need verification.
- `planner-routes.ts` suggests a connected path to one relevant target per tree within the supplied regular and ascendancy budgets, preserving explicit `--passive` hashes. Missing budgets leave that tree unchanged. Paths are partial and may leave points unspent. Phase 4C checks the resulting allocation and link groups before model selection.
- Live local verification returned three Blood Mage candidates, including Crone Knife with Blade Vortex, Life Leech I, Mana Leech and Batwing Brume. A locked Quarterstaff Invoker request returned three options. Wave of Frost plus Herald of Ice spent seven regular points and two ascendancy points and left 50 Spirit from 80 available. All six remained unknown overall. The model used about 3,000 input and 65 output tokens per run. No in-game or hosted validation.
- Run `bun run test` and the scripts `scripts/verify-planner-{discovery,compatibility,search,evidence}.ts` individually with Bun. Deterministic discovery cases cover Witch, Monk, Warrior, Sorceress, strict locks, leech modes, shared capacity, Spirit shortages and preserved paths.

### Phase 4C · compatibility and build constraints

- Run `bun run planner:check --class Witch --ascendancy "Blood Mage" --weapon "Crone Knife" --skill "Blade Vortex" --mode Blades --rank 11 --level 41 --str 5 --dex 41 --int 41 --sockets 1 --support "Life Leech I"` after snapshot ingestion. Repeat `--support` up to three times. Use exact IDs for ambiguous names such as Spark. Omitted rank uses the first available rank. Select a primary stat set by exact label or index when several exist.
- `evaluateCompatibility` in `src/server/game-data/planner-compatibility.ts` resolves full records by ID from the verified index. Explicit failures take priority over unknowns. Missing weapon restrictions, missing minimum levels and ambiguous selections remain unknown. A Staff attack distinguishes Warstaff from caster bases. Reviewed and estimated attributes are compared separately from level checks.
- Individual support checks follow [pinned PoB CalcTools](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/3d6df1a6600976d50131baa5698e606f31e51db5/src/Modules/CalcTools.lua) for postfix expressions, implicit alternatives, minion requirements and base exclusions. Link eligibility does not establish damage, leech or recovery in the selected mode. This is a library and CLI only. The preview, AI prompts and saved builds are unchanged.
- Run `bun run scripts/verify-planner-compatibility.ts` for Monk, Warrior, Sorceress and Blood Mage regression cases and `bun run test` for unit tests. The example passes the scoped checks at level 41 and fails at 40. The snapshot lists 41 Dex and 41 Int for rank 11. Use `--str`, `--dex` and `--int` for available attributes. Weapon and reviewed gem minima are enforced independently. Missing required values and estimate-only gems stay unknown.
- `--sockets` is the number of free sockets on this skill before adding the requested supports. The checker rejects duplicate IDs and [repeated families on one skill](https://outputlag.com/guides/path-of-exile-2-1-0-support-gems/), including Life Leech I plus II. The three-support query cap is an evidence limit.
- Try `bun run planner:check --class Witch --weapon "Crone Knife" --skill "Cast on Critical" --rank 14 --level 58 --dex 9 --int 103 --spirit 120 --reserved 20`. The base reservation leaves zero Spirit. At 21 already reserved, it fails by one. Weapon applicability stays unknown. Provide both Spirit inputs, including explicit zero.
- The support pass follows [CalcActiveSkill](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/3d6df1a6600976d50131baa5698e606f31e51db5/src/Modules/CalcActiveSkill.lua). Retry links after type additions and recheck final exclusions. Wildfire adds Area to Ethereal Knives, enabling Magnified Area I in either order. Missing effects and unresolved trigger interactions stay unknown.
- For one reservation, add linked flat Spirit, apply the product of reservation multipliers floored to four places, then round once as in [CalcDefence](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/3d6df1a6600976d50131baa5698e606f31e51db5/src/Modules/CalcDefence.lua). Do not substitute mana multipliers. Clarity I and Vitality I bring Cast on Critical to 130 Spirit. Herald of Ash with Clarity I and Find Weakness reserves 48. Missing instance counts and unresolved links stay unknown. External efficiency and gear modifiers are outside this calculation.
- Append `--passive 4739 --passive 8415 --passive 59342 --passive 23416 --points 1 --ascendancyPoints 2 --leech physical` to the Blade Vortex example. Supply the full allocation as repeated snapshot hashes, excluding implicit starts. Edges work both ways. Sanguimancy (8415) must connect the path but costs zero. The budgets are supplied separately. These checks do not validate game imports, weapon sets or level-based point awards. Use the class roster for ascendancy names. Witch3 is Lich even though its start says Necromancer.
- `--leech physical` checks a possible physical attack source using linked support stats. Stealth Spectral Impales cannot hit. `--leech spell` checks spell hits with a connected Vitality Siphon. Sanguimancy adds a Life cost warning. Supply measured totals with `--lifeCostPerSecond 31 --lifeRecoveryPerSecond 30` to reproduce a deficit of 1 Life/s before incoming damage. The checker does not estimate hit rate, leech caps, enemy resistance or uptime.
- Locks apply only when requested. Append `--lockClass Witch --lockAscendancy "Blood Mage" --lockWeapon Dagger --lockSkill "Blade Vortex"` to the first example. A weapon lock accepts an exact base, ID or family. Quarterstaff is separate from Staff. Leave preferences unlocked for ranking alternatives.
- Repeat `--otherSupport` for every support socketed elsewhere, including copies. Omitting it assumes no other links. Check [cumulative requirements](https://poe2db.tw/Support_Gem_Requirements) at five points per identified support attribute. Unassigned attributes stay unknown. The first example needs 5 Str for Life Leech I. A second copy elsewhere needs 10 Str total. Lineage duplicates are rejected across groups. This checks the supplied inventory, without reading equipped gear.
- Append `--triggerTarget Metadata/Items/Gems/SkillGemSpark --sockets 2 --support "Pierce I"` to the Cast on Critical example. The target consumes a socket. Its granted trigger type excludes Arcane Surge. The checker evaluates supports independently on the host and target. Only host modifiers affect the host reservation. This checks one target's types, not target rank, energy generation, trigger rate or DPS.
- The result lists linked effects. To check an internal active grant, run `bun run planner:check --class Warrior --ascendancy Titan --weapon "Wooden Club" --skill "Shockwave Totem" --effect ShockwaveTotemQuakePlayer --mode Slam --support "Life Leech I" --sockets 1 --str 20 --level 50`. The parent owns requirements and reservation. Hidden effects must be linked to the selected parent. Missing or unsupported effects stay unknown.
- For MultipleReservation skills specify `--instances`. For minions, supply verified free copies via `--freeInstances` if applicable. Multiply after per-instance rounding. Skeletal Warrior rank 1 with three instances and one free reserves 120 Spirit. External modifiers, free-copy eligibility and minion limits need independent verification.
- **Handoff** — Run `bun run test`, `bun run scripts/verify-planner-compatibility.ts`, `bun run scripts/verify-planner-search.ts` and `bun run scripts/verify-planner-evidence.ts` after refreshing the locked snapshot. Preserve unknowns for unsupported conversions, complex triggers and unverified recovery. Keep the existing UI fallback until candidate validation is integrated.

### Phase 4B complete

Verified with 390 unit tests, 16 desktop and mobile checks, type checking, lint, a production build and all three snapshot verifiers. The production endpoint returned a 7,993-byte package for the Monk case with two supports and rejected rank 21.

Use the server function `buildEvidence(await loadKnowledge(), request)` for discovery. It reads one verified index version per package. No AI calls, saved builds or credentials are involved.

- On a fresh checkout of `codex/ai-build-planner`, run `bun run planner:ingest` then `bun run scripts/verify-planner.ts`, `bun run scripts/verify-planner-search.ts` and `bun run scripts/verify-planner-evidence.ts`. Run `bun test tests/planner-search.test.ts` for offline fixtures.
- Try `bun run planner:evidence --class Monk --ascendancy Invoker --weapon "Wrapped Quarterstaff" --skill "Glacial Cascade" --rank 1 --support "Life Leech I" --focus cold`. The read-only endpoint accepts the same fields, for example `GET /api/planner-evidence?class=Warrior&ascendancy=Titan&weapon=Wooden%20Club&skill=Rolling%20Slam&support=Life%20Leech%20I`.
- Provide class, weapon and skill. Optionally specify ascendancy, passive focus, skill rank 1–20 and up to three repeated support selectors. The default skill rank is the first recorded rank. An unavailable requested rank stays null with a gap. Without focus the passive section samples notables.
- Class filters apply only to ascendancies and passives. Gem roles come from primary effects. Lookup tries ID, normalized name, tag and all-word text in order. Matching records keep separate IDs and raw conditions. Treat alternatives as candidates. A name like Spark has two matches. Use a game ID to resolve it.
- Schema 1 packages carry the snapshot hash, patch, a source list keyed by file, and independent sections. Use `total`, `remaining`, `match`, `gaps` and `omitted` to distinguish empty, ambiguous, partial and truncated evidence. Each section returns up to four candidates, or six for passives. A 24 KiB UTF-8 ceiling protects whole records and conditions. This is a transport budget. Apply provider token limits separately in 4D. Missing snapshot data returns 503 and invalid selectors return 400.
- All packages remain `unevaluated`. The seven fallback templates and existing player interface are unchanged. Dynamic candidate generation is scheduled for 4D.

[Package builder](../src/server/game-data/planner-evidence.ts) · [HTTP endpoint](../src/app/api/planner-evidence/route.ts) · [Snapshot verifier](../scripts/verify-planner-evidence.ts)

### Phase 4B · searchable mechanics

Verified with 386 unit tests, 16 desktop and mobile planner checks, type checking, lint and a production build. The production API returned Vitality Siphon and Glacial Cascade and rejected a result limit of 500.

The verified server index, command line search and read-only API are available on `codex/ai-build-planner`. The seven existing templates still drive player recommendations. Search matches are evidence for compatibility checks in 4C.

1. On a fresh checkout, run `bun run planner:ingest`, then `bun run scripts/verify-planner.ts` and `bun run scripts/verify-planner-search.ts`. Use `bun run planner:ingest --offline` if the raw cache is already populated.
2. Try `bun run planner:search --class Witch --kind passive "spell leech"` for Vitality Siphon. Use `bun run planner:search --kind gem "Elemental Penetration"` to inspect distinct records sharing a name. Use `bun run planner:search --kind weapon --tag warstaff` for quarterstaves.
3. Query `GET /api/planner-search?kind=passive&class=Witch&q=spell%20leech` or call `await loadKnowledge()` and pass the returned search function a query object. Server code should call the loader for each request to detect a replaced snapshot. Loaders check the locked digest on each new file version. A missing or mismatched file returns HTTP 503. The snapshot stays out of Git. Supply it under `data/planner/1.0.0/snapshot.json` in the web process working directory, including a read-only mount for containers.

Search accepts exact case-sensitive `id` or passive hash, `kind`, `class`, `ascendancy`, `tag`, all-word text `q`, `offset` and `limit` (default 8, max 20). Filters intersect. Class and ascendancy apply to tree records. Search gems and weapons independently to keep cross-class options open. Empty unfiltered searches return no matches. Exact names rank first, duplicate names keep their IDs, and the response includes the total before pagination.

The pinned snapshot yields 27 ascendancies, 5,421 named passives with IDs, 410 visible weapons, 1,239 gems and 1,235 standalone effects. Unnamed or ID-less passive records, hidden weapons and hidden or legacy standalone effects are omitted. Hidden secondary effects can appear as evidence on parent gems. Check `gaps` before using any result. Preserve the patch, snapshot hash, source revision, source file, record IDs and stat-set indices when passing facts to downstream stages.

This search checkpoint feeds the completed 4B evidence packages above.

[Search index](../src/server/game-data/planner-search.ts) · [Verified loader](../src/server/game-data/planner-knowledge.ts) · [HTTP route](../src/app/api/planner-search/route.ts) · [Offline tests](../tests/planner-search.test.ts) · [Snapshot checks](../scripts/verify-planner-search.ts)

### Phase 4A complete · ingestion reference

The network and offline imports matched the locked digest. The snapshot verifier, 381 unit tests, ESLint and production build passed.

- Schema 2 covers all 1,247 gem primary links, 1,576 unique effects, 1,836 stat sets, 10,646 rank records, 297 effects with explicit weapon lists and 696 support definitions. Source records include hidden and item-granted effects. Counts describe data coverage only.
- On a fresh checkout of `codex/ai-build-planner`, run `bun run planner:ingest` then `bun run scripts/verify-planner.ts`. Use `bun run planner:ingest --offline` with a populated cache. The verifier checks the output digest, all primary links, ranks, reviewed skill and support IDs, Glacial Cascade, Rolling Slam, Spark and Cast on Critical. Run `bun test tests/planner-import.test.ts` for network-free regression checks.
- The server-side index uses the verified snapshot. Join `gems[].grantedEffectId` and `additionalEffects` to `effects[].id`. Keep game IDs, file, source revision, stat-set index and raw conditions in search results. Test cross-class queries by ID, tag and text, including empty results, ambiguous names and stale hashes. Leave the seven fallback templates intact.
- Preserve ordered support conditions, exclusions, added types, family and minion flags. Evaluate these in 4C. An absent weapon list is not proof of universal compatibility. Glacial Cascade lists Staff in PoB. Keep the Warstaff subtype for quarterstaves and avoid treating every caster staff as eligible.
- Use `ranks[].effectRank` to read effect costs and reservations. Three single-rank gems use fixed effect ranks 8 or 20. Character levels are sourced from the effect with zero normalized to one. `pobAttributes` follows the pinned CalcTools formula. Prefer `reviewedAttributes` where present for the six reviewed skills. Other attribute estimates need verification, particularly at low ranks.
- Eight missing secondary IDs affect nine gems. See `diagnostics.missingAdditionalEffects` in the lock and `unresolved` on each gem. Keep these interactions unknown. One identical Oisin’s Oath definition was collapsed. The importer skips executable Lua hooks, so these facts do not simulate combat. Existing crossbow and Abyssal Lich gaps remain.

[Effect parser](../src/server/game-data/planner-effects.ts) · [Pinned attribute formula](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/3d6df1a6600976d50131baa5698e606f31e51db5/src/Modules/CalcTools.lua) · [Glacial Cascade](https://poe2db.tw/us/Glacial_Cascade) · [Rolling Slam](https://poe2db.tw/us/Rolling_Slam) · [Spark](https://poe2db.tw/us/Spark)

For a patch update, run `bun run planner:ingest --stage` after updating the source pins. Compare `data/planner/<patch>/candidate.lock.json` with [the reviewed lock](../scripts/planner-sources.lock.json). Inspect the candidate snapshot and rejected rows before replacing the lock. Staging leaves the verified snapshot intact. Rerun the default import and [ingestion tests](../tests/planner-import.test.ts) after review. Gem attribute weights are source metadata and cannot replace rank-specific requirements.

### Initial Phase 4 examples

- **Bow and spear expansion** — The [ascendancy registry](../src/lib/planner-ascendancies.ts) includes all 17 Deadeye nodes and 17 Pathfinder nodes. Multiple-choice nodes show alternatives. The temporary reader previews the node only. The recipes avoid choices and do not assume Mirage reservation or Frenzy generation.
- Choose **Bow** or **Spear** under **Preferred weapon**. Storm Archer uses Deadeye with Lightning Arrow. Running Storm uses Pathfinder for movement and Storm Hunter uses Amazon for excess accuracy and leech. Both use Lightning Spear. Selecting a weapon manually clears the previous skill preference. In text requests the named skill selects the comparison unless the weapon is locked. The separate dagger comparison remains explicit. Cast on Critical variants remain limited to daggers.
- Reviewed [Crude Bow](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/3d6df1a6600976d50131baa5698e606f31e51db5/src/Data/Bases/bow.lua), [Hardwood Spear](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/3d6df1a6600976d50131baa5698e606f31e51db5/src/Data/Bases/spear.lua) and [gem IDs](https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/3d6df1a6600976d50131baa5698e606f31e51db5/src/Data/Gems.lua) at the pinned PoB commit. [Lightning Arrow](https://poe2db.tw/us/Lightning_Arrow) starts at gem level 1 and [Lightning Spear](https://poe2db.tw/us/Lightning_Spear) at 3. Both use the pure Dexterity curve through 20. Primary hits convert 80% of physical damage to lightning. Secondary beams and bolts convert 100%. Do not assume physical leech on these secondary hits or sustainable recovery from the main hit.
- [Unit checks](../tests/projectile-builds.test.ts) exercise all Ranger paths, weapon restrictions, skill modes, preference priority and draft round trips. The [browser check](../e2e/projectile-builds.spec.ts) locks weapons and saves, reloads and exports Running Storm.
- Live local Qwen3 4B on the expanded 20 development prompts matched 19 before guarding against an inferred Hybrid goal in projectile mode. With the guard, the adapter matched 20 and local rules matched 15. Median latency was 413 ms, including a 16.9 s cold first call. The run used 11,211 input and 613 output tokens. This small development set does not predict general accuracy.

Verified the first expansion with 368 passing unit tests, 14 production desktop and mobile checks, ESLint on changed TypeScript files and a successful production build.

- Open **Partial coverage** above the recommendations. The [pinned inventory](../src/lib/ascendancy-coverage.json) lists 27 named ascendancies. Four have node explanations for the current skill catalogue. The totals include starts and connectors. Abyssal Lich has no nodes directly assigned to its ID in this export. Unreviewed ascendancies have no ranked examples.
- Change **Preview ascendancy** in the node reader, or choose **Preview Amazon allocations** under **Gameplay and point order** in the dagger comparison. Each ascendancy keeps its own temporary allocation. [Amazon explanations](../src/lib/amazon.ts) distinguish attack accuracy, weapon damage, elemental leech and conditional effects. Surging Avatar stacking remains unverified.
- Refresh Blood Mage first, then run `bun run scripts/refresh-ascendancies.ts` from the repository root. It fetches the same GGG commit and regenerates Amazon, Deadeye, Pathfinder and the coverage report. Compare stats, paths and granted skills against each explanation before updating the patch label. Run the [reader tests](../tests/amazon-reader.test.ts), compatibility tests and [browser export checks](../e2e/amazon-spirit.spec.ts) again.

### Phase 3 setup and handoff

Use **Builds → Explore builds**. Try “Hybrid dagger with Bonestorm”, review the proposed settings and apply. Follow up with “fewer buttons”. Preferences persist in the open panel until changed or reset. A named skill outranks simplicity. A weapon lock, character requirements and point limits always filter first. Manual controls set hard constraints. Explanations and source links come from reviewed recipes. The model only interprets text.

- [Browser fallback and validation](../src/lib/build-intent.ts) handle the supported English preferences. The fallback uses keywords and may miss nuance. Review before applying. A new request does not send past prompts or saved builds.
- [Server adapter](../src/server/build-intent.ts) uses the [OpenAI Responses API with Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) and a pinned GPT-4.1 mini snapshot. To enable it, configure the web service with a dedicated server-side `BUILD_OPENAI_API_KEY`, a positive integer `BUILD_AI_DAILY_LIMIT`, `REDIS_URL` and the exact public origin in `APP_URL`. Restart the web service. Keep real keys out of Git and browser variables. Leave the limit at zero for local-only operation.
- Each hosted review sends only the current prompt plus fixed instructions and schema. Do not paste sensitive material. The request sets `store: false`. Input is limited to 500 characters and output to 160 tokens. The shared Redis counter caps attempted requests per UTC day, including failed calls. This is a request limit, not a dollar budget. Four calls per minute are allowed per trusted proxy address, or shared by all direct visitors. Keep `TRUST_PROXY` off unless the proxy overwrites X-Real-IP.
- [Route](../src/app/api/build-intent/route.ts) errors, unavailable Redis, disabled credentials, timeouts and unsupported output leave the local preview available. No raw model output, prompts or credentials are saved in drafts. [Unit tests](../tests/build-intent.test.ts) exercise validation and simulated provider results. [Browser tests](../e2e/build-intent.spec.ts) cover explicit review, follow-ups and recovery.

### Phase 3 live verification

- Run Ollama on the web server's loopback interface and pull `qwen3:4b`. Set `BUILD_AI_PROVIDER=ollama`, `BUILD_OLLAMA_PORT=11434` (or the local port), a positive daily limit, Redis URL and exact app origin. Restart the web server and select **Use AI for this request**. The [adapter](../src/server/ollama.ts) limits generation to 128 tokens and 30 seconds. It rejects incomplete or invalid replies and drops unsupported weapon suggestions. No key or automatic paid fallback is involved.
- Run `bun run scripts/benchmark-build-intent.ts` to test Ollama directly outside the web quota. Qwen3 4B ran entirely on GPU. In the historical Phase 3 run across 18 synthetic English prompts, local rules matched 13, raw Qwen matched 17 and validated output matched 18. The guard suppressed a dagger suggested for a bow request. The warm run took 455 ms median per request and used 9,788 input and 549 output tokens in total with no API charge. These small development fixtures were used during tuning. Review every suggestion.
- In a separate shell set `REDIS_URL=redis://127.0.0.1:16387/15` for an isolated Redis (adjust port) and run `bun run scripts/verify-build-quota.ts`. Redis 7 admitted 4 of 16 concurrent attempts per visitor, allowed the next minute, enforced 7 total across visitors and reset at a simulated UTC day boundary. Untrusted IP headers shared one bucket. Rejections consumed no extra quota. Visitor and daily keys expire after 120 and 172,800 seconds respectively. The script uses synthetic time and leaves keys to expire.
- A production build on loopback returned Hybrid, Dagger and Bonestorm via live Ollama, then returned the budget fallback on request two with a one-call cap. All 365 unit tests and 12 desktop/mobile planner checks passed in their normal environments. Browser tests simulate provider responses. OpenAI remains unverified live. Gemini has no adapter yet.

## Start here · AI Build Planner

**First priority** — Help players discover builds beyond class stereotypes, compare several ideas, then save and edit one. Begin with Witch → Blood Mage and a preference for dagger skills, high critical chance and life recovery.

- [x] **First task** — Pin a Blood Mage tree fixture. Preserve free nodes and granted skills. Verify that Vitality Siphon costs two points along its path and Sanguine Tides costs four.
- [x] Explain each node and the ascendancy as a whole. Show what changes for the player's selected skills and allocated points.
- [x] Check level, attributes, weapon, support and skill mode for the reviewed Blood Mage subset.
- [x] Generate and compare up to three distinct options. Include the best overall fit, a preferred-weapon option where viable and an experimental alternative. Explain why a different weapon can win.
- [x] Save the chosen build as a new editable draft. Verify reload, comparison and `.build` export.
- [x] Compare the same dagger setup across Blood Mage and Amazon and validate optional Spirit reservations before saving a separate variant.
- [x] Add an optional model for editable preferences, grounded recipe explanations and follow-up changes with local fallback.
- [x] Benchmark live Ollama interpretation and verify live Redis quota enforcement.
- [ ] Before hosted rollout, evaluate the selected cloud model and measure billing.
- [x] Expand the Amazon reader and show patch coverage before recommendations.
- [x] Add bows, spears, Lightning Arrow, Lightning Spear, Deadeye and Pathfinder with reviewed projectile examples.
- [x] Verify tree, weapon, gem, effect, rank and support ingestion online and offline.
- [x] Search verified mechanics by ID, class, ascendancy, tag and text with source evidence.
- [x] Combine class, weapon, skill and support records into bounded, source-linked evidence packages.
- [ ] Complete dynamic discovery and validation through stages 4A–4G.

### Follow-up backlog

Keep these seven features for later. The initial planner can use the underlying checks without building each separate tool.

- [ ] **[Reverse Build Finder](https://github.com/MrWinRock/exile-atlas/issues/3)** — Start from a weapon, skill or mechanic and rank suitable classes and ascendancies. Explain what each gains and sacrifices.
- [ ] **[What If?](https://github.com/MrWinRock/exile-atlas/issues/4)** — Preview weapon, skill, support and passive swaps side by side. Show lost effects, new requirements and changes to recovery before saving.
- [ ] **[Synergy Inspector](https://github.com/MrWinRock/exile-atlas/issues/5)** — Highlight active, conditional, conflicting and wasted effects. Link each verdict to its originating node, skill or item.
- [ ] **[Fix My Build](https://github.com/MrWinRock/exile-atlas/issues/6)** — With explicit opt-in, analyse an imported character, flag broken interactions and suggest the smallest useful fixes. Preserve the original.
- [ ] **[Off-Meta Generator](https://github.com/MrWinRock/exile-atlas/issues/7)** — Let players increase novelty while retaining compatibility checks. Surface unusual combinations and label untested interactions.
- [ ] **[Patch Impact Analysis](https://github.com/MrWinRock/exile-atlas/issues/8)** — Compare versioned mechanics against saved builds. Identify affected nodes, gems and gear, then suggest replacements.
- [ ] **[Budget Optimizer](https://github.com/MrWinRock/exile-atlas/issues/9)** — Find affordable substitutions that preserve core mechanics. Show league, pricing source and freshness. Flag missing prices.

Longer-term work includes full levelling paths, live trade pricing and numerical combat simulation for damage, recovery and survivability.

## Product decision

Start in **Builds → Explore builds**. The player chooses a class, optionally an ascendancy, and describes what sounds fun. Return up to three distinct ways to play, explain what each costs, and let the player save one to the existing library for editing.

Treat weapons as preferences by default. A stronger fit can outrank the preferred weapon. Keep a selected ascendancy fixed. If only a class is chosen, compare its available ascendancies. Reserve cross-class search for Reverse Build Finder. Never silently change the player's class. Keep explicit requirements such as “must use Blade Vortex” separate from preferences such as “I'd like a dagger.”

**What “best” means here.** Rank for the player's stated goals and available resources. Show the reason for the order. A promising interaction is a reason to experiment, not evidence of endgame performance. Only show DPS, sustainable recovery or boss kill times when a compatible calculation or test supports them.

## Worked example · Witch → Blood Mage

The player wants high crit, life recovery and preferably dagger skills. Assume access to level 41+ skills for this comparison, no mandatory uniques and enough ascendancy points for the selected paths. The player still needs to meet level, equipment, attribute and gem requirements. [Weapon choice is open across classes](https://mobalytics.gg/poe-2/profile/misoxshiru/guides/poe-2-beginner-s-guide-everything-you-need-for-your-first-hour). A [Crone Knife](https://poe2db.tw/us/Daggers) has 17% base weapon crit and requires level 5, 9 Dexterity and 8 Intelligence. This is an example base, not an endgame gear recommendation.

| Suggested order for crit and recovery | How to play | Why it fits | What to check |
| --- | --- | --- | --- |
| 1. Spark caster with a [wand](https://poe2db.tw/us/Wands) | Cast from range and reposition while projectiles spread. Prefer spell levels and cast speed. | [Spark](https://poe2db.tw/us/Spark) starts at 9% crit. Sunder the Flesh sets that base to 15%. Vitality Siphon can recover life from its spell hits. | Loses the dagger playstyle. Faster casting also increases spending per second. Check single-target recovery and room layout. |
| 2. Bonestorm into Blade Vortex with a dagger | Channel and release [Bonestorm](https://poe2db.tw/us/Bonestorm) to apply Impales. Move closer and channel [Blade Vortex](https://poe2db.tw/us/Blade_Vortex) to extract them and generate orbiting blades. | The setup spell can leech through Vitality Siphon. The follow-up attack uses dagger crit. Bonestorm already has 15% base crit, so spending points to set it to 15% adds no base crit. | Experimental. Test the transition on a lone boss, blade uptime, channel costs and time spent in melee. Blade Vortex starts at level 41. The two skills scale differently. |
| 3. Physical dagger attacks with separate leech | Use standard [Ethereal Knives](https://poe2db.tw/us/Ethereal_Knives) to backflip and apply Impales. Follow with Blade Vortex when safe. Consider [Life Leech I](https://poe2db.tw/us/Life_Leech_I) on the physical attack that does the most hitting. | Keeps the weapon central. Physical attack hits can fund leech through the support. Life Remnants and defensive nodes still help. | Neither attack gets spell leech or spell base crit. Check hit chance, physical damage retained after conversion, support slots and recovery between packs. The stealth version of Ethereal Knives behaves differently. |

These are mechanics-based candidates. They have not been tested in-game. In particular, [Impale](https://poe2db.tw/us/Impale) has separate application and extraction rules. The generator should show a testable hypothesis as experimental until checked. A player prioritising dagger combat over recovery could reasonably reverse this order.

Two useful follow-ups are worth exposing as comparisons. With class unlocked, [Amazon](https://poe2db.tw/us/Amazon) can turn excess attack accuracy into crit through Critical Strike. Mystic Harvest extends an existing leech source to elemental damage. For a later hybrid, [Cast on Critical](https://poe2db.tw/us/Cast_on_Critical) can turn attacking crits into energy for an eligible socketed spell. It needs 100 Spirit and at least level 58. Check trigger frequency, eligibility and costs before recommending it.

### What the node reader should say

The [GGG export examined](https://github.com/grindinggear/poe2-skilltree-export/tree/73854d1d3484e99dac5a4f82f3b6e0ab9ee45c18) is labelled **1.0.0 preview**. It contains 18 Blood Mage records including the start, nine notables and eight small nodes. Cross-check the [current node listings](https://poe2db.tw/us/Blood_Mage) and granted skills. Keep the revision visible and flag conflicts.

**Summary.** Blood Mage adds life costs and ways to recover life. Its spell branch directly rewards hitting with spells. Its recovery, defensive and curse options have broader uses. For a dagger attack, first identify a source of attack recovery. Then decide whether the life costs and path from Witch are worth paying.

| Node | Effect and practical consequence |
| --- | --- |
| Sanguimancy | Free connector. Adds a base life cost matching base mana cost. [Life Remnants](https://poe2db.tw/us/Life_Remnants) can drop on kills and periodically on hits. You must collect them, so test recovery when movement is unsafe. |
| Vitality Siphon | Leeches 20% of spell damage as life. Check the actual hit source. A dagger attack receives none from this node. |
| Sanguine Tides | Requires the Vitality Siphon path. Leech can persist at full unreserved life. Blood Reservoir stores some recovery for a nearby damage burst. Check how often the build actually leeches. |
| Sunder the Flesh | Sets spell base crit to 15%. Compare the spell's starting value before scoring. This never adds 15 percentage points to the dagger. |
| Blood Barbs | Grants [Exsanguinate](https://poe2db.tw/us/Exsanguinate), a chaining physical spell that costs life. Evaluate its hit separately from Corrupted Blood. |
| Whispers of the Flesh | Cursed enemies have reduced life regeneration and some life reserved. Only count this when the build can maintain a curse. |
| Dominion of Blood | Grants Dominate. Cursed enemies killed can become temporary allies. Check whether an encounter provides enemies to kill. |
| Grasping Wounds | Spreads a quarter of life loss from hits over four seconds. Recovery during that window matters. The delayed loss still has to be paid. |
| Crimson Power | Adds maximum life from body armour energy shield. A chest with no energy shield gives no benefit from this modifier. |
| Small nodes and start | Keep each ID and path separately. The start anchors the graph. The minor allocations cover spell crit, physical damage, curse magnitude, minion damage, two life nodes and two leech amount nodes. Increased leech amount needs an existing leech source. |

Show **available** and **allocated** effects separately. For example, the path through free Sanguimancy, a small leech node and Vitality Siphon costs two paid points. Continuing through another small leech node to Sanguine Tides costs four in total. Never credit every branch to one character.

## Player experience

1. **Describe the build.** Accept a short prompt or use selectors. Capture class, ascendancy, weapon, skills, mapping or bosses, melee or ranged, progression stage, gearing constraints and button preference. Start with a class or ascendancy. Unknown attributes or progression remain visible assumptions.
2. **Confirm interpretation inline.** Show editable choices such as “Witch · Blood Mage fixed · dagger preferred · crit · life recovery.” Provide a lock for required skills or equipment. Offer to resolve ambiguous terms such as blood leech into life leech, life on hit or broader sustain.
3. **Compare.** Lead with the best fit. Reserve a slot for a compatible preferred weapon if available. Pick a third option with a different main skill or combat loop. Label any unverified interaction. Return fewer ideas when necessary and say which constraint eliminated the rest.
4. **Inspect.** Each card shows weapon and stat priorities, skill and supports, rotation for packs and bosses, point order including travel, recovery source, defensive plan, prerequisites and the biggest drawback. Selecting a node highlights what it affects, what it misses and the original text. Explain why switching weapons helped or hurt.
5. **Save and edit.** Preview the passive path and skill IDs, then save a new draft. Keep earlier drafts intact. Recheck compatibility on edits and compare with another saved variant. Export only supported fields using [GGG's Build Planner format](https://www.pathofexile.com/developer/docs/game#build-planner).

## How to build it

### 1. Prepare versioned facts

- Extend [tree normalization](../src/lib/tree.ts) and [the tree loader](../src/server/public-data.ts) to preserve free nodes, granted skill details, class starting attributes, relevant overrides and allocation constraints. Bump the cache version. Retain raw text, stable IDs, source links and hashes. Check the revision used by the visible tree before opening a path.
- The bundled snapshot contains 23 Dagger records, including nonstandard items. Its base records keep names, IDs, classes and tags. Extend the [snapshot preparation](../scripts/prepare-game-data.ts) with a separate build catalogue for obtainable bases, weapon stats, level and attribute requirements, damage and crit. Use the existing [source attribution](../public/data/poe2-game-data.NOTICE.md).
- The pinned Path of Building revision already has [dagger bases](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/3d6df1a6600976d50131baa5698e606f31e51db5/src/Data/Bases/dagger.lua), [gem IDs and weapon requirements](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/3d6df1a6600976d50131baa5698e606f31e51db5/src/Data/Gems.lua) and [support eligibility rules](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/3d6df1a6600976d50131baa5698e606f31e51db5/src/Data/Skills/sup_str.lua). Read allowlisted data statically. Some skill files use expressions such as SkillType.Attack and logical operators beyond the current literal parser. Start with reviewed mappings for these. Never execute upstream Lua or treat unknown conditions as true.
- Match per-level requirements to the actual gem level. Keep attribute weights distinct from required stat values. Distinguish selectable gems, granted skills, alternate modes and internal records. Pin tree, gem, base and rule revisions as a compatible set. A changed record invalidates dependent summaries and recommendations.

### 2. Evaluate mechanics before ranking

Represent each effect with its source, beneficiary, condition, action, affected value, operation, amount, cost and evidence. Distinguish attack from spell, hit from damage over time, character from minion, local from global crit, and granting leech from increasing leech. Check alternative skill modes independently. Store direct effects separately from inferred synergies.

Generate candidate combinations from skill requirements and compatible weapons, then join setup and payoff mechanics such as Impale and extraction. Validate class ownership, locks, gem and support compatibility, prerequisites, connected paths, point limits, resource reservations and gear. Separate **incompatible**, **missing information** and **eligible under stated assumptions**. Unknown combinations can be explored with a warning. Block invalid exports and never invent replacements for unresolved IDs.

Reuse [passive planning](../src/lib/passive-plan.ts) for connectivity and weapon sets. Fix free-node counting before scoring. Accept explicit regular and ascendancy budgets until level, quests and class-specific bonus points are modelled. Apply budget rules consistently in the planner and comparisons.

Rank eligible candidates on goal fit, useful allocated effects, recovery reliability, defence, travel and gear burden, and player preferences. Use a small bounded preference bonus. A weapon with no role beyond being equippable earns no synergy credit. Show a short explanation for each rank and penalise unknown assumptions. Diversify by the setup, payoff and combat loop. Reordering supports or renaming an idea does not create another build.

### 3. Add an AI model with a limited job

Use an existing instruction-following model with structured output behind a server-side adapter. Start with a small hosted model for evaluation on public game facts and synthetic prompts. Select the provider after comparing accuracy, latency and cost. No custom training or vector database is needed for the first version.

- The model converts text into editable preferences, proposes interactions using supplied IDs and explains validated options in natural language. Retrieve the relevant graph neighbourhood and skill records by ID and tag. Keep explanations tied to returned evidence IDs.
- The app owns numeric facts, eligibility, points, ranking and serialization. Validate the model response with Zod and check every referenced ID and claimed interaction. Render numerical claims from approved facts. Discard unsupported explanations. Fall back to a template when the provider is disabled, late or wrong.
- Integrate a same-origin POST in the [existing API](../src/app/api/%5B...path%5D/route.ts) with size limits, per-user quotas, a global spend cap and cancellation. Keep provider credentials server-side. Send only the submitted preferences and selected public facts. Exclude account tokens, character names, private notes and raw imported files. Cache public node summaries by source, rules, prompt and model revision.
- Keep recommendation evidence and assumptions beside the saved draft. Convert to the [existing build schema](../src/lib/build.ts) using verified metadata IDs, passive IDs and equipment hints. Keep the [editor](../src/components/builds.tsx) and [comparison](../src/lib/build-comparison.ts) as the destination. Record unsupported trigger setups in notes until their export representation is verified.

## Delivery and acceptance

| Milestone | Deliverable | Proof before expanding |
| --- | --- | --- |
| 1. Blood Mage reference | Read all 18 tree records, show granted skills, effects, prerequisites and a summary for selected points. | Tests cover free Sanguimancy, both leech amount nodes, 2- and 4-point paths, and stale snapshots. |
| 2. Compare and save | Support the three example playstyles with a reviewed gem subset, a simple selector and deterministic explanations. Add Amazon as a cross-class comparison case. | Dagger remains visible while a wand can win. Locking dagger excludes the wand. Insufficient level or Spirit produces a reason. Save, edit, reload, compare and export without replacing an existing draft. |
| 3. AI-assisted discovery | Add free-text input, explanations, alternatives and follow-up changes such as “keep my dagger but use fewer buttons.” | Compare model output with a fixed set of reviewed prompts. Reject invented IDs, unsupported mechanics and broken locks. Provider outage still yields usable cards. Measure cost and latency per comparison. |
| 4. Dynamic discovery | Deliver stages 4A–4G above. | Demonstrate validated off-template builds, evidence, safe fallback and patch regression checks. |

Use Bun unit tests for rules and snapshots, Playwright for the comparison and draft flow, and in-game checks for actual skill behaviour and file import. Test the hybrid against a lone boss without kill recovery. Check whether Bonestorm feeds Blade Vortex, how often remnants can be collected, and how quickly life drains while channelling. Record the patch, gear, gem levels and result before promoting it.
