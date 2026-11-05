# Plan review r3: favourite-rm-planning

Reviewed commit: `cecc6abf6bcd68f80e22541fecd1c1107d8a1431`
Reviewer: Codex CLI 0.163.0, model `gpt-6-luna`, effort `medium`, `codex exec -s read-only` (user choice, 2026-11-05)
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

```text
Verdict: REVISE
Summary: [Certain] F3 sudah diperbaiki; N4 juga memeriksa teks yang diharapkan setelah T3, termasuk bagian flow.md yang dipersoalkan pada F5. [Likely] Klaim bahwa periode FINALIZED tetap beku belum cocok dengan perhitungan Recommendation yang membaca ulang sumber.

Findings:
- id: F1
  severity: medium
  rule: T03
  path: docs/plans/2026-11-05-favourite-rm-planning.md:39,60-61
  evidence: Plan menyebut “finalized periods (frozen, unchanged)” dan “Finalized periods stay frozen.” Namun pembacaan RM tetap memanggil `loadRmPlanningSource` dan memilih jalur `FG_BOM` ([rm-forecast.read.shared.ts](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:526), [rm-forecast.read.shared.ts](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:566)). `applyRmPlanning` menghitung Recommendation dari `sourceMonthly`; status terkunci hanya ditampilkan sebagai `locked` ([rm-planning.read.shared.ts](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/internal/rm-planning.read.shared.ts:160), [rm-planning.read.shared.ts](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/forecast/rm/internal/rm-planning.read.shared.ts:172)). Jadi RM dengan kebutuhan dari FG FAVOURITE dapat menampilkan Recommendation berbeda pada periode FINALIZED setelah perubahan ini.
  fix: Jelaskan apakah “beku” hanya berlaku untuk data tersimpan dan Work Order, atau juga Recommendation yang dibaca. Tambahkan verifikasi bahwa periode FINALIZED tidak mengubah data yang dimaksud; dokumentasikan perilaku Recommendation yang diharapkan.

Coverage: Membaca AGENTS.md, CLAUDE.md, product-context.md, plan lengkap, review r1/r2, backend rules, testing policy, prompt-review, serta Codebase findings dan predicates status terkait RM planning. Memeriksa helper dan assertion yang relevan dalam tes T1/T2, serta bagian N4 yang dirujuk pada dokumen Forecast dan recipe.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan kode dan tes difokuskan pada jalur eligibility serta fixture dan assertion terkait, bukan seluruh isi setiap berkas.```

## Dispositions

- F1 (medium): accepted. The claim "finalized periods stay frozen" was too wide. N2 now says what stays frozen (stored `rm_forecasts` rows, Work Order writes) and what is read live (FG_BOM Recommendation, already today). T2 adds a guard that a Work Order save on a FINALIZED period answers 409 `RM_PERIOD_FINALIZED`. N4 adds the read behavior to the recipe README. The non-goal line now names it.
- r2 F3: confirmed fixed by the reviewer. r2 F4 and F5: the reviewer accepted that N4 lists the text after T3.
