# PLAN review r1 — Purchase Draft PO flexibility (PU2)

- Reviewed commit: 96ec27aab5 (plan docs/plans/2026-12-29-purchase-draft-flexibility.md + api.md design delta)
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high, read-only, detached checkout
- Author: Claude Code (claude-opus-5-5), Orca worker
- Slices: p1-s1 contract and basis T1-T21; p1-s2 backend tracks T22-T41; p1-s3 frontend tracks T42-T55; p1-s4 merges, rehearsal, records, QA, coverage T56-T75
- Result: REVISE (3 medium, all accepted)

## Slice p1-s1

Verdict: APPROVED  
Summary: [Certain] T1–T21 assign the shared contract and basis seams before the fork, and T21 waits for both reviewed basis tracks. The migration sequence, blocker action mappings, and planned verification align with the reviewed docs and source.

Findings:
- None.

Coverage: Change brief, Per position, Tracks, T1–T21, N1–N11, Execution Context, the API design delta, `data.md`, relevant `api.md` and `ui.md` sections, Prisma schema and migration references, shared PO schema, and orchestrator O4 migration instructions.
Limitations: I did not run tests or gates, as requested.

## Slice p1-s2

Verdict: REVISE  
Summary: **[Certain]** T22–T41 mencakup alur endpoint, izin, log aktivitas, idempotensi, lock, dan pengujian utama. Namun, perubahan indeks alokasi belum mengunci atau memverifikasi guard pada jalur approve Recommendation.

Findings:
- id: p1-s2-F1
  severity: medium
  rule: D11, D14
  path: docs/plans/2026-12-29-purchase-draft-flexibility.md:108
  evidence: T6 mengganti indeks alokasi menjadi unik per `po_item_id` untuk allocation Recommendation, tetapi tidak mencakup `recommendation-approval.service.ts` atau tes approve. T22–T41 juga tidak menetapkan pemeriksaan guard approve setelah indeks lama dihapus. Jalur approve yang sudah ada membuat allocation Recommendation di [recommendation-approval.service.ts](/Users/mandalika/Library/Application%20Support/orca/chat-scratch/bd89527b266345056d5f7cd38ed5a861/rv-pu2/apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.service.ts:224). Tanpa guard yang sesuai, approve dapat gagal pada constraint baru atau perilaku double-allocation dapat berubah tanpa verifikasi rencana.
  fix: Tambahkan tugas kontrak atau backend yang memeriksa approve terhadap indeks baru dan menguji approve berulang atau bersamaan untuk baris Recommendation yang sama.

Coverage: Change brief, tabel tracks, tugas T22–T41, Ownership untuk backend, alur lock dan idempotensi, kontrak API, serta jalur approve Recommendation yang terdampak.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa diff desain karena fokus slice tidak menyebutnya.

## Slice p1-s3

Verdict: REVISE  
Summary: T42–T55 map the named screens and entry points to owners, skills, and verification. The `useCommandOutcome` hook tests do not cover all required uncertain-outcome cases.

Findings:
- id: p1-s3-F1
  severity: medium
  rule: FQ08
  path: docs/plans/2026-12-29-purchase-draft-flexibility.md:118
  evidence: T16 tests same-key retry and key renewal after changed input, but does not specify tests for a rejected resend that stays uncertain, identity change before resend, or refresh failure after success. FQ08 requires each case for write hooks using the outcome layer. T42, T46, and T49 rely on these shared hooks and add only lost-answer retry scenarios.
  fix: Add the remaining FQ08 scenarios to T16 verification, including rejected resend, identity change with zero requests, and failed or paused refresh preserving success.

Coverage: Reviewed the plan brief, tracks, T16–T18, T42–T55, and the frontend ownership rows; compared them with the relevant UI screen and element definitions, route and entry-point definitions, permission matrix, form and uncertain-outcome rules, frontend rule catalog, and PLAN review requirements.  
Limitations: Did not run tests or gates, per instruction. Did not inspect the design delta because this slice’s focus does not name it.

## Slice p1-s4

Verdict: REVISE  
Summary: [Certain] Rencana mencakup urutan merge, QA, dan cakupan ID. T69 tidak menetapkan tindakan berhenti untuk kegagalan selain jumlah check 1 yang lebih dari nol.

Findings:
- id: p1-s4-F1
  severity: medium
  rule: D01
  path: docs/plans/2026-12-29-purchase-draft-flexibility.md:171
  evidence: T69 meminta pencatatan hasil deploy checks, kesamaan row count, dan waktu merge/split. Hanya check 1 yang memiliki ambang dan tindakan eksplisit: “A count above 0 in check 1 goes to the user before release.” Tidak ada stop yang ditentukan jika deploy check lain gagal, row count berubah, atau operasi melewati timeout 60 detik. Ini membiarkan rehearsal berlanjut menuju T70 setelah kegagalan pemeriksaan.
  fix: Tetapkan kriteria lulus dan stop untuk setiap pemeriksaan T69. Jangan lanjut ke T70 jika salah satu gagal; catat kegagalan dan eskalasinya sebelum melanjutkan.

Coverage: Saya memeriksa T56–T75, Coverage matrix, Ownership, Execution Context, GitHub, dan Ledger; serta mencocokkan ketentuan merge, rehearsal, QA, tim, alur pengembangan, QA, dan branch-finish dengan dokumen sumber.
Limitations: Saya tidak menjalankan tes atau gate dan tidak memeriksa keadaan Git, sesuai instruksi.

## Dispositions

| Finding | Severity | Disposition |
|---|---|---|
| p1-s2-F1 approve guard after the key drop | medium | Accepted in part. N11 (plan:282-287) and T13 already run the existing approve and approve-race suites after the drop, so the guard is not unverified. The gap is a test that proves the guard without the key: add to T9 (or a be-basis test task) a case where the same Recommendation unit is approved twice and in parallel after the migration, and only one allocation per WO per APPROVER row exists, with the unit locks as the guard. |
| p1-s3-F1 FQ08 cases for the outcome hook | medium | Accepted: T16 Verification lists every FQ08 case (same-key retry, key renewal after changed input, rejected resend that stays uncertain, identity change before resend with zero requests, refresh failure or pause after success keeps the success). |
| p1-s4-F1 T69 stop rules | medium | Accepted: T69 gives a pass rule and a stop for each check (deploy checks, row counts equal, check 1 = 0, merge 10x100 and split 10 parts under the 60 s timeout, data counts recorded). Any failure stops before T70 and goes to the user. |
