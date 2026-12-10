# PLAN review r1 — po-arrival-document-open-po

- Reviewed commit: 261f1a49d
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Ada temuan pada aturan lock kontrak, definisi AC4, cakupan verifikasi forecast, daftar pemanggil, dan pembagian layer task. Semua task memiliki skill dan langkah verifikasi; saya tidak menjalankan tes atau gate sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: L212
  path: docs/plans/2026-12-10-po-arrival-document-open-po.md:46
  evidence: T4 memasukkan migrasi yang menghapus `NOT NULL` pada `sj_number` dan `sj_date` ke contract lock. Skill `feature-plan` §Task rules, butir 2, melarang perubahan nullable column di lock dan menempatkannya pada task BE bersama pembaca kolom tersebut; N1 menyatakan perubahan ini sengaja dilakukan di lock.
  fix: Susun ulang urutan dan kepemilikan perubahan agar perubahan nullable serta pembaca kolom mengikuti aturan lock, atau selesaikan konflik aturan sebelum rencana disetujui.

- id: F2
  severity: medium
  rule: -
  path: docs/modules/qc/arrival-document/api.md:33
  evidence: AC4 meminta satu file pada part selain `sj_files` atau `packing_list_files` ditolak dengan 422. API menyebut AC4 sebagai kasus tanpa file, padahal kasus tanpa file sudah ditetapkan di AC3 dengan 400.
  fix: Tetapkan perilaku untuk part yang tidak dikenal, lalu samakan kontrak API, AC4, dan verifikasi T8.

- id: F3
  severity: medium
  rule: L007
  path: docs/plans/2026-12-10-po-arrival-document-open-po.md:52
  evidence: BR6 mencakup anchor-group member cover, dan implementasi membacanya melalui `fetchOpenPoQuantityMap` di `rm-planning.source.shared.ts:245-297`. Verifikasi T10 hanya menamai AC15–AC20 dan AC27; tidak ada kasus yang membuktikan cover anchor-group berubah setelah penerimaan fisik.
  fix: Tambahkan kasus penerimaan fisik untuk anchor-group member cover dan cantumkan file tes serta kasus tersebut pada verifikasi T10.

- id: F4
  severity: low
  rule: -
  path: docs/plans/2026-12-10-po-arrival-document-open-po.md:55
  evidence: N1 mencantumkan pembaca web SJ pada QC Incoming tetapi melewatkan `handover-editor.tsx:88,120`, yang memakai `ResponseQCIncomingDTO.sj_number`. File itu tidak ada di daftar T13.
  fix: Tambahkan pemanggil tersebut ke daftar N1/T13 dan verifikasi bahwa alur handover hanya menerima SJ setelah tersedia.

- id: F5
  severity: medium
  rule: feature-plan Task rules 1
  path: docs/plans/2026-12-10-po-arrival-document-open-po.md:50
  evidence: Kolom Layer T8, T13, dan T15 masing-masing memuat gabungan `service, endpoint`, `api-client, ui`, dan `api-client, form`. Aturan plan menetapkan satu task untuk satu commit, satu layer, dan satu track.
  fix: Pisahkan task berdasarkan layer dengan dependensi eksplisit, atau tetapkan satu layer yang sesuai untuk setiap task.

Coverage: AGENTS.md; docs/ai-development-flow.md §§5–7; docs/team.md bagian Path ownership dan Position boundary; feature-plan SKILL.md bagian Task rules, Ownership rules, dan Checklist; plan-checks.md; kelima dokumen `docs/modules/qc/arrival-document/`; seluruh plan, termasuk N1–N4 dan ownership; DESIGN review r2; pembaca Prisma untuk kolom SJ; pembaca field SJ dari `ResponseQCIncomingDTO`; pencarian tes label dan nilai Open PO; konfigurasi glob Vitest dan script tes API.  
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Semua pemeriksaan dilakukan read-only.
## Dispositions

- F1 (medium, L212): **rejected with evidence.** `docs/ai-development-flow.md` §6.2 step 4 (team mode): "`ARC` cannot fix callers in BE- or FE-owned paths. A type error is allowed only in a caller file that the hand-off lists, with its error. The owning track fixes it first." `docs/team.md` → Path ownership gives `apps/api/prisma/**` to `ARC` only, so a `be` task cannot carry the nullable migration. `feature-plan/references/plan-checks.md` (union rule, team mode) gives the same route. The plan follows it: N1 lists every caller with its line, T7 fixes them first. N1 now cites §6.2 step 4.
- F2 (medium): **accepted.** `api.md` → Arrival request now says a part with another name answers 422 `VALIDATION_ERROR` (AC4); the zero-file case stays AC3 (400). T26 names AC4 as a route case.
- F3 (medium): **accepted.** New AC28 (anchor-group member cover after `Terima Fisik`: 160 → 100 pcs). T10 names AC28 and its test.
- F4 (low): **accepted.** `handover-editor.tsx:88, 116-120` added to N1 and T13.
- F5 (medium): **accepted.** T8 is `service` only; the receive splits into T9 (`service`) and T26 (`endpoint`, also the BR10 route and controller texts); the web receive splits into T15 (`api-client`) and T27 (`form`); T13 is `ui`; T7 is `migration`.

## Candidate lessons

- None new: F1 is a known tension between L212 (solo) and flow §6.2 step 4 (team).
