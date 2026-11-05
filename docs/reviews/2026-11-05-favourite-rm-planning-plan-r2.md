# Plan review r2: favourite-rm-planning

Reviewed commit: `508cc62bc2964500199079e3f9ef26a64478702b`
Reviewer: Codex CLI 0.163.0, model `gpt-6-luna`, effort `medium`, `codex exec -s read-only` (user choice, 2026-11-05)
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

```text
Verdict: REVISE
Summary: [Certain] F1/F2 diperbaiki sebagian, tetapi cakupan status eksklusi T2 belum dapat dijalankan dengan fixture yang disebut. N4 juga belum mencakup dua pernyataan dokumentasi yang masih menyatakan RM memakai ACTIVE saja.

Findings:
- id: F3
  severity: medium
  rule: T03
  path: apps/api/src/test/forecast/rm/rm-forecast.bom.shared.test.ts:7
  evidence: Verifikasi T2 meminta guard PENDING, DISCONTINUE, dan NEW_LAUNCHING untuk `fetchBomSalesMap`. Namun helper `seedBom` di baris 7–13 hanya menerima `fgActive?: boolean` dan membuat status ACTIVE atau PENDING; helper itu tidak dapat membuat dua status lainnya. T2 juga menunjuk tes ini sebagai tempat verifikasi gate tersebut.
  fix: Perluas fixture atau pilih tes yang dapat membuat seluruh status, lalu tetapkan assertion terpisah untuk PENDING, DISCONTINUE, dan NEW_LAUNCHING pada `fetchBomSalesMap`.

- id: F4
  severity: medium
  rule: T03
  path: docs/modules/forecast/anchor-group/README.md:22
  evidence: N4 mencantumkan bagian tertentu di anchor-group README, tetapi baris 22 masih menyatakan active mode hanya menyertakan RM dalam resep FG ACTIVE. Baris 82 dan 103 juga menyebut ACTIVE saja; baris 82 dan 103 tercakup N4, tetapi baris 22 tidak.
  fix: Tambahkan baris 22 ke N4 dengan teks yang diharapkan, lalu verifikasi bahwa active mode menyebut ACTIVE atau FAVOURITE.

- id: F5
  severity: medium
  rule: T03
  path: docs/modules/forecast/anchor-group/flow.md:65
  evidence: N4 memeriksa baris 64–65, tetapi ekspektasi yang dicatat hanya menyebut recipe line dan anchor eligibility. Teks aktual baris 65 menyatakan recipe line berada di FG ACTIVE saja dan anchor memiliki satu member FG ACTIVE.
  fix: Perjelas ekspektasi N4 untuk kedua klausa pada baris 65: recipe line di FG ACTIVE atau FAVOURITE, serta anchor dengan satu member FG ACTIVE atau FAVOURITE.

Coverage: Membaca AGENTS.md, CLAUDE.md, docs/product-context.md, rencana lengkap, review r1, backend rules, testing policy, dan discovery. Memeriksa kode bernama dalam temuan rencana, helper serta assertion tes yang disebut T1/T2, predicate status RM Forecast, guard finalized, dan kandidat PO. Menelusuri dokumen N4 serta mencari predicate `ACTIVE` pada area Forecast dan Purchase.

Limitations: Tidak membaca seluruh isi setiap dokumen terkait atau seluruh berkas tes yang disebut; pemeriksaan difokuskan pada bagian yang dirujuk N4 dan skenario status terkait. Tidak menjalankan tes atau gate, sesuai instruksi.```

## Dispositions

- F3 (medium): accepted. N3 now says that T2 replaces the `fgActive` option of `seedBom` with an FG status option, and that T1 and T2 extend every other FG helper in their test files the same way.
- F4 (medium): rejected. The plan at `508cc62b` already lists `docs/modules/forecast/anchor-group/README.md:22` in N4 (plan line 69) with the expected text "Active mode keeps RM in a recipe of an ACTIVE or FAVOURITE FG". The finding quotes the current doc text, which T3 changes.
- F5 (medium): rejected. N4 (plan line 72) already states both clauses of `flow.md:64-65`: "Recipe line in an ACTIVE or FAVOURITE FG; anchor with one ACTIVE or FAVOURITE member FG".
