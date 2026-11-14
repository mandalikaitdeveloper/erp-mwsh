# Item master — PLAN review r6 (scope: fix-only)

- Reviewed commit: `41c34a4cf` (diff `974ac7042..41c34a4cf`, saved to `/tmp/item-master/review-41c34a4cf.diff`)
- Reviewer: Codex CLI 0.169.0, model `gpt-6.1-sol`, effort high, `codex exec -s read-only`
- Author: Claude Code, `claude-opus-5-5`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] F24 closed. Kasus F1 dari r5 sudah dipindahkan, tetapi fixture bersama masih dijadwalkan setelah tes pemakainya. Tidak ditemukan siklus dependensi; ada satu kontradiksi jadwal low baru.

Findings:

- id: F1
  severity: medium
  rule: feature-plan Verification; N1; N9
  path: docs/plans/2026-11-15-item-master.md:76
  evidence: STILL OPEN. N9 menjalankan seluruh `inventory/issuance/` pada T8, tetapi N4 menetapkan `src/test/fixtures/` pada T20. `apps/api/src/test/inventory/issuance/fg/issuance.rbac.test.ts:12` mengimpor `fixtures/fg-issuance-contract.ts`; baris 209–210 memvalidasi semua contoh terhadap schema. Fixture baris 45/51 masih memakai `fg_code`; baris 64 memakai preview `{ code: "FG-001", ... }`. Kontrak inventory/issuance berubah pada T1, termasuk perubahan SKU yang ditegaskan N8. Audit tidak menghitung jadwal fixture sendiri: `/tmp/item-master/audit.py:36` hanya menelusuri impornya, lalu menghitung task dari dependensi produksi. Jadi, hasil 0 pelanggaran belum menutup dependensi fixture T20.
  fix: Pindahkan migrasi fixture kontrak issuance ke T1 atau T8 sebelum Verification T8. Selaraskan ownership dan audit dengan jadwal fixture.

- id: F24
  severity: medium
  rule: feature-plan Depends; IM16
  path: docs/plans/2026-11-15-item-master.md:33
  evidence: CLOSED. T3 kini memiliki `get-or-create.ts`, dengan instruksi “both category helpers write `item_categories`; T4 and T6 reuse them”. T4 bergantung pada T3; T6 mencapainya melalui T5/T4. Ownership helper sudah dihapus dari T6.
  fix: Tidak diperlukan.

- id: F25
  severity: low
  rule: feature-plan Verification; N9
  path: docs/plans/2026-11-15-item-master.md:74
  evidence: N9 memindahkan `paired-rm/` ke T6, tetapi Verification T3 pada baris 33 masih menyatakan “`paired-rm/` runs in T5”. T3 juga menyebut seluruh builder berjalan pada T6, sementara N9 kini mengecualikan `builder.bom.test.ts` ke T13 dan `builder.service.test.ts` ke T16.
  fix: Hapus jadwal lama dalam Verification T3 atau selaraskan dengan N9.

Coverage: Diff tersimpan `974ac7042..41c34a4cf`, dispositions r5, task terkait, N1/N9, audit/check/JSON, serta spot-check impor dan fixture. Graf 26 task tanpa siklus. Kasus Builder→T13, Prodev→T15, QC→T17, seed/repair→T20 sudah sesuai.

Limitations: Review statis, terbatas fix diff. Tanpa git, perubahan file, tes, gate, atau migrasi. Identitas commit mengikuti diff yang diberikan; runtime belum dibuktikan.


## Outcome

The fix-only round closes the loop (review-loop step 7). F1 (medium) and F25 (low) stayed open and go to the user.

## Author fixes after the loop (not reviewed)

| ID | Sev | Fix |
|---|---|---|
| F1 | medium | N4: a shared fixture migrates in the earliest task that runs a test using it. `fg-issuance-contract.ts` moves to T1 (it mirrors the issuance contract, used by `issuance.rbac.test.ts` in T8); `pair-unit.ts` moves to T3 (first user `fg.routes.test.ts`); `rbac.ts` holds no item data |
| F25 | low | T3 and T4 Verification no longer repeat the schedule of other test files; they point to N9 |
