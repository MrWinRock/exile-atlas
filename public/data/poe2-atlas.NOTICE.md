# PoE2 Atlas skill-tree snapshot and artwork

Game data and artwork © Grinding Gear Games. This is a pinned planning snapshot,
not a claim of parity with the live game or a source of detected unlocks/point caps.

- Graph/effects: [RePoE PoE2 Atlas export](https://github.com/repoe-fork/poe2/blob/70f3cab9de23ffec9f1f514741074f02380405ab/data/passive_skill_trees/Atlas.json)
  at revision `70f3cab9de23ffec9f1f514741074f02380405ab`, commit 2026-12-14,
  source patch identifier `1.0.0.4`.
- Source SHA-256: `16e28874e4bbe3b46a130966bee257de4d716cfdafe226b77bd3173dcb1d0d9c`.
- [Matching artwork metadata](https://github.com/PraedythXIV/poe2-build-converter/blob/27f5dad0d0979aa23a604defd11fcf7ae4668444/src/data/atlasIcons.json)
  and `src/assets/tree/atlas-icons.webp` from revision
  `27f5dad0d0979aa23a604defd11fcf7ae4668444`, captured 2026-07-04, art patch `4.5.4.3`.
- Artwork matching uses exact DDS asset paths. All 281 exported nodes have a crop;
  effects and geometry always come from the December graph, independently of art.

Normalization uses the source orbit radii/index/count for coordinates, strips
display markup from stat text, preserves hash-addressed connections and seven
branch roots, and excludes icon-only illustrations from allocation.
No extra node IDs, options, point caps or simulated outcomes are invented.

Run `bun run scripts/prepare-atlas.ts` to regenerate. The script checks pinned
SHA-256 digests, finite geometry, roots, sprite bounds and connectivity before
writing. No upstream planner or rendering code is copied. Application JSON backups
are independent Atlas plans, not in-game `.build` files. Exile Atlas is not
affiliated with or endorsed by GGG.
