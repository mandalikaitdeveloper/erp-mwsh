# DESIGN review r1 — item FG Builder recipe (F2)

Reviewed commit: 7368223f7 · Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (user, Q-F2-1: F1 roster) · Author: Claude Code claude-opus-5-5

## Reply

Verdict: REVISE  
Summary: [Certain] Ada konflik yang membuat desain F2 dapat meninggalkan resep pada item `NEW_LAUNCHING`, dan beberapa kontrak serta cakupan QA tidak konsisten. Desain perlu menyelaraskan aturan sebelum disetujui.

Findings:
- id: F1
  severity: medium
  rule: A08
  path: docs/modules/production/recipe/flow.md:267
  evidence: Desain memindahkan pemeriksaan komponen BR6, unit BR38, dan loop BR34 ke `src/lib/recipe-write.ts`, lalu menyatakan helper itu tidak memuat logika fitur. Katalog A08 mensyaratkan `src/lib/**` tetap business-agnostic.
  fix: Tetapkan batas bersama yang diizinkan aturan A08 dan A02, lalu tempatkan pemeriksaan resep di batas tersebut tanpa menyebut logika domain sebagai business-agnostic.

- id: F2
  severity: high
  rule: BR5
  path: docs/modules/production/recipe/README.md:367
  evidence: BR5 hanya mengizinkan resep pada FG berstatus ACTIVE atau DISCONTINUE. BR55 menyatakan resep tersimpan tetap ada saat edit, tetapi tidak melarang perubahan status item ber-resep menjadi NEW_LAUNCHING. Skenario itu melanggar BR5 tanpa mengirim `recipe`.
  fix: Tentukan dan tulis aturan untuk perubahan status tersebut. Tambahkan AC edit yang membuktikan item tidak dapat berakhir berstatus NEW_LAUNCHING dengan resep tersimpan.

- id: F3
  severity: medium
  rule: S10
  path: docs/modules/production/recipe/README.md:487
  evidence: AC113 mengharapkan 400 `INVALID_RECIPE_UNIT` untuk `unit_id` pada baris RM baru. `api.md` F2 menyatakan baris baru memakai skema strict tanpa `unit_id`, sehingga field itu ditolak sebagai 422 `VALIDATION_ERROR`.
  fix: Selaraskan AC113 dengan kontrak strict 422, atau ubah skema dan aturan error agar konsisten dengan 400 yang dipilih.

- id: F4
  severity: medium
  rule: -
  path: docs/modules/production/recipe/README.md:339
  evidence: BR27 menyatakan “Any error saves nothing.” Flow F2 menyatakan log ditulis setelah commit dan kegagalan log tidak membatalkan simpan. Kedua pernyataan memberi hasil berbeda jika log gagal.
  fix: Perjelas bahwa atomicity mencakup kegagalan validasi dan penulisan data, atau tentukan hasil simpan ketika penulisan activity log gagal.

- id: F5
  severity: medium
  rule: -
  path: docs/modules/production/recipe/README.md:495
  evidence: QA scope S3a-2 hanya mencakup AC45, AC54, AC55, AC71, AC72, AC75 dan BR27. Cakupan itu tidak memasukkan AC108–AC119 atau BR49–BR55 yang ditambahkan untuk F2.
  fix: Perbarui QA scope S3a-2 agar memuat kriteria dan aturan F2.

- id: F6
  severity: low
  rule: -
  path: docs/modules/production/recipe/README.md:3
  evidence: Status dokumen menyebut F2 “in discovery”, sementara `ui.md`, `api.md`, `data.md`, dan `flow.md` memuat desain F2 serta jawaban ARC.
  fix: Perbarui status F2 agar mencerminkan tahap desain dan review saat ini.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`; katalog backend dan frontend serta `docs/DESIGN.md`; README bagian F2, aturan dan AC terkait, QA scope, SOP decisions, Clarifications, Ready dan Answers of ARC; F2 delta pada `ui.md`, `api.md`, `data.md`, `flow.md`; pointer F2 pada dokumentasi item; sumber item, resep, permission, kontrak, dan komponen frontend yang ditentukan.

Limitations: Implementasi F2 belum ada pada sumber yang ditinjau; F2 masih berupa desain. Saya tidak membaca atau menilai plan dan tidak menjalankan tes atau gate sesuai instruksi.
## Dispositions

- F1 (A08): accepted in part. A02 names `src/lib/` as the only sharing path, so the location stays. The wording "no feature logic" was wrong. flow.md → F2 delta and SOP row "F2: A02, A08" now record an A08 deviation with its precedents (`src/lib/recipe-usage.ts`, `src/lib/planning/recipe-bom.utils.ts`) and its limits (no module import, no request, no route).
- F2 (BR5): rejected as a new rule, clarified in BR55. S3a-1 already accepted a hidden recipe on an FG item whose status became NEW_LAUNCHING after the save (`flow.md:117`, "A `NEW_LAUNCHING` FG item can have a hidden recipe (its status changed after the recipe was saved)"). BR5 hides it. F2 changes no status path. BR55 now says so.
- F3: accepted. AC113 now expects 422 `VALIDATION_ERROR` from the strict line schema.
- F4: accepted. BR27 now scopes "saves nothing" to validation, permission, and write errors; the activity log after the commit follows S02.
- F5: accepted. QA scope S3a-2 (F2) lists AC108–AC119 and BR49–BR55.
- F6: accepted. Status line says designed, in DESIGN review.

Candidate lesson: none new (F3 is L292: read the route validate status before an AC names a code).

# DESIGN review r2

Reviewed commit: a2712215d (delta 7368223f7..a2712215d) · Reviewer: Codex CLI `codex exec -s read-only`, gpt-6-luna, effort high

## Reply

Verdict: REVISE  
Summary: [Certain] Temuan F2 dari Round 1 ditolak dengan bukti yang sesuai: flow.md mengizinkan resep tersembunyi setelah status FG berubah menjadi `NEW_LAUNCHING`. Temuan F1 masih terbuka karena desain tetap menempatkan aturan domain di `src/lib/`, bertentangan dengan A08 yang berstatus MUST.

Findings:
- id: F1
  severity: medium
  rule: A08
  path: docs/modules/production/recipe/flow.md:267
  evidence: Desain menyebut `src/lib/recipe-write.ts` “holds recipe domain rules” dan mencatatnya sebagai “A08 deviation”. Katalog `.agents/skills/backend-dev-flow/references/rules.md:95` mewajibkan `src/lib/**` tetap business-agnostic. Mencatat penyimpangan dan membatasi impornya tidak menyelesaikan konflik aturan tersebut.
  fix: Tempatkan helper pada batas yang memenuhi A02 dan A08, atau dokumentasikan perubahan aturan yang menyetujui pengecualian ini sebelum desain disetujui.

Coverage: Delta pada `README.md` (status F2, BR27, BR55, AC113, QA scope, dan SOP decisions), `flow.md` (mekanisme F2 dan bukti pada bagian Trash), serta disposisi temuan Round 1. Memeriksa A08 dan menilai bukti penolakan F2.
Limitations: Tidak membaca ulang berkas target yang tidak berubah dan tidak menjalankan tes atau gate, sesuai instruksi. `team:whoami` tidak dapat memeriksa posisi karena `origin/staging` tidak terjangkau.
## Dispositions (r2)

- F2 of r1: the reviewer accepts the rejection evidence (closed).
- F1 (A08): rejected with evidence; wording fixed. The rule text defines the term: `rules.md:95` "MUST keep `src/lib/**` business-agnostic: it never imports `src/modules/**`", enforced by arch B1. A02 (`rules.md:89`) names `src/lib/` or `@erp/shared` as the only sharing path, and the S1 arch test says "Cross-feature sharing belongs in lib" (`apps/api/src/test/arch/slices.arch.test.ts:6`). `src/lib/` already holds shared domain primitives under the same reading: `recipe-usage.ts`, `item-stock-ledger.ts`, `stock-ledger.ts`, `planning/recipe-bom.utils.ts`. The r1 fix called the move a "deviation"; that word was wrong and is removed from flow.md and the SOP row. No other placement satisfies A02: `@erp/shared` has no Prisma access.

Candidate lesson: do not label a design "a deviation" before reading how the rule text and its machine check define the term.

# DESIGN review r3

Reviewed commit: c5d712918 (delta a2712215d..c5d712918) · Reviewer: Codex CLI `codex exec -s read-only`, gpt-6-luna, effort high

## Reply

Verdict: APPROVED  
Summary: [Certain] Bukti r2 menutup F1: A02 menetapkan `src/lib/` atau `@erp/shared` sebagai jalur berbagi, dan A08 melarang `src/lib/**` mengimpor `src/modules/**`. Delta menerapkan batas itu dan tidak menambahkan cacat pada bagian F2 yang ditinjau.

Findings:
- none

Coverage: `docs/modules/production/recipe/README.md` baris 573 dan `flow.md` baris 265–269; A02 dan A08 di `rules.md` baris 89 dan 95; `slices.arch.test.ts` baris 1–10; serta pola pada `recipe-usage.ts`, `item-stock-ledger.ts`, dan `stock-ledger.ts`.

Limitations: Tidak meninjau plan karena target menyebut `Plan: -`. Tidak menjalankan tes atau gate sesuai instruksi.
DESIGN review closed: APPROVED at c5d712918 (3 rounds of cap 5).
