# CODE review r2 — fe and be tracks (stock module refactor)

Stage: CODE · Round: 2 (delta only) · Reviewer: codex:gpt-6-luna, effort medium · Transport: `cli` row, detached review worktree; no file changed

| Track | Reviewed commit | Delta | Verdict | Findings |
|---|---|---|---|---|
| fe | `3250667a4` | `c3de94ffc..3250667a4` (7 fix commits + evidence) | APPROVED | none |
| be | `b5ea43577` | `e0188cfd4..b5ea43577` (3 fix commits) | APPROVED | none |

## Reviewer replies (verbatim)

### fe
Verdict: APPROVED
Summary: [Certain] Semua temuan ronde pertama yang diterima sudah ditangani. Diff ronde dua tidak menambah masalah frontend yang memenuhi ambang temuan.
Findings: none
Coverage: Perubahan pada FD04 dan tesnya; guard `beforeLoad`; coverage dashboard dan picker; pencarian URL tanpa key wajib; pemindahan helper cache RM dan recipe-BOM beserta impor pemanggilnya; loader outlet, permission gating, kondisi outlet terhapus, dan empty state. Membandingkan perubahan dengan FD04–FD07, FA01–FA06, discovery §4, serta BR30.
Limitations: Tidak menjalankan tes atau gate. Tidak meninjau ulang bagian di luar delta ronde dua dan tidak memeriksa `apps/api`.
### be
Verdict: APPROVED
Summary: [Certain] Semua temuan yang diterima pada ronde pertama sudah ditutup: akses forecast memakai `RequestUser`, sort map summary terpisah, dan bukti keamanan diperbarui. Delta tidak menambah masalah baru dalam cakupan backend.
Findings: none
Coverage: Diff ronde kedua saja; perubahan pada dua service sort stock, controller dan service forecast item, aturan arsitektur L4, serta bukti keamanan AB1/AB2. Memeriksa kesesuaian sort map dengan enum DTO dan helper pemeriksaan izin.
Limitations: Tidak memeriksa `apps/web`, menjalankan tes atau gate, atau meninjau ulang kode di luar delta. Tidak menjalankan git dan tidak mengubah berkas.
## Notes



- fe scope additions reviewed in this round: the RM and recipe-BOM cache helpers moved from `src/lib` into their features (FEF4-F1 follow-on), and the outlet detail loader starts its query without blocking (FD05).

- be: new arch rule L4 (`*.service.ts` imports no `hono`). Two `.shared.ts` files (`rbac.shared.ts`, `stock-opname.shared.ts`) still import `hono`; they predate this plan and A04 names services. Reported to the user as an observation; not in the selected rule groups.

- BEB2-F1 lesson candidate: a file renamed to `*.service.ts` takes on the service rules; the new L4 gate now guards it. No separate lesson (L520 class: a gate reads every shape).
