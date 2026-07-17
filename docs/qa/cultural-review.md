# Cultural and representation review

## Current decision

**Release gate: NOT REVIEWED / PENDING.** No supervising teacher or 曲阳 stone-carving practitioner reviewed this build during implementation. No reviewer identity, requested changes, approval or sign-off is claimed.

## Material requiring external review

The reviewer must inspect the shipped experience rather than this document alone:

- the guardian-lion silhouette, proportions, pose, surface treatment and whether it is suitable as a 曲阳 stone-carving representation;
- the experience framing: `本游戏根据代表性曲阳石雕技法进行体验化概括`;
- the five named game stages: `剥荒—定型—雕琢—磨光—打亮`, including the fact that the game does not claim these are the only universal complete process;
- the three result facts:
  1. `曲阳石雕已有两千多年历史。`
  2. `汉白玉与石狮是曲阳石雕的重要文化形象。`
  3. `剥荒、定型、雕琢、磨光、打亮展现了游戏所概括的由石成艺过程。`
- every phase instruction and cultural line in `src/content/content.ts`;
- all four displayed source labels and destinations in `src/content/content.ts`.

## Reviewer protocol

1. Record the reviewer's name, role/affiliation and relevant qualification only with their consent.
2. Review on a device that can display the complete 3D route and result page. Provide the authoritative links but do not lead the reviewer toward approval.
3. Capture each requested change exactly, label it blocking or advisory, and link it to the affected visual/text/source.
4. After changes, record a new build identifier/commit and obtain explicit approval of that revision. Approval of an earlier draft does not approve later cultural-content changes.

## Review record

- Reviewer: Pending
- Role/affiliation: Pending
- Review date: Pending
- Build/commit reviewed: Pending
- Exact requested changes: Pending
- Changes applied and verification: Pending
- Approval wording: Pending
- Final decision: **PENDING**

## Internal source and asset audit (2026-07-17)

- The four displayed cultural URLs are centralized in `src/content/content.ts`; their factual suitability still requires the external review above.
- The shipped model/audio inventory was compared with `public/`. All 2 GLB models and 4 OGG sounds have complete rows in `docs/assets/ATTRIBUTION.md`.
- No shipped raster or compressed texture files (`png`, `jpg`, `jpeg`, `webp`, `ktx2`) were found under `public/`; the runtime uses procedural/material color treatment rather than an external stone texture.
- The asset inventory audit is complete; cultural approval is not.
