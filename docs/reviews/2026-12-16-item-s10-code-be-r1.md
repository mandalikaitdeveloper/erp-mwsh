# CODE review be r1 — item slice S10 Outlet on items

- Reviewed commit: `2d35fb908` (track branch `feature/item-s10-outlet-be`, diff `1a59b054c..2d35fb908`)
- Reviewer: Codex (Orca worker), model `gpt-6-luna`, effort `low`; run `run_a420aa51dfdf`; detached review worktree `s10-review`
- Slices: C1 service, route, benchmark fixture; C2 Safety Stock tests; C3 upload tests; C4 other tests and the security evidence
- Result: C1 APPROVED; C2, C3, C4 REVISE. Fix dispatch `ctx_a6016c6b460a`; r2 reviews the delta.

## Dispositions

| Slice | ID | Severity | Disposition | Evidence or fix |
|---|---|---|---|---|
| C1 | – | – | APPROVED | – |
| C2 | F1 | high (self-corrected) | rejected | The reviewer's own evidence ends "FK order is valid in this route fixture" and its second F1 says "No change required" |
| C2 | F2 | low | accepted | Add a Safety Stock D09 case with more than 1000 distinct codes and assert the batch count |
| C3 | F1 | medium | accepted | AC4 gets a route case: an old active file for the same month, then preview, Trash, execute → 409 and identical file bytes |
| C4 | F1 | medium | accepted | Evidence finding 1 marked fixed (`f4bc8bf41`), benchmark regression recorded (`2d35fb908`) |
| C4 | F2 | low | accepted | One `Re-review:` line; `Status: PASS` once at column one |

## Raw replies

### CODE review: revise evidence formatting

```text
Verdict: REVISE
Summary: [Certain] Slice C4 assertions for AC5, AC12, the adjusted permissions, and the outlet-sales fixture look sound. The security evidence still contains an open formatting defect and does not meet its stated final-status requirement.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/reviews/2026-12-16-item-s10-be-security.md:5
  evidence: The evidence still says  and  at lines 5-6; this remains open even though the test fix appears in the tracked diff (). This contradicts the later  and the protocol requirement to write PASS only after all findings are dispositioned. Update the finding and remediation summary to record the fixed finding and its concrete disposition.
  fix: Mark finding 1 accepted and fixed with a disposition and corrected test path, or otherwise accurately record its disposition before retaining PASS.
- id: F2
  severity: low
  rule: -
  path: docs/reviews/2026-12-16-item-s10-be-security.md:7
  evidence: The diff adds a second  line, while the requested evidence format calls for a singular Re-review field; line 8 also has a leading space before , so it is not a clean label line.
  fix: Consolidate the verification details into one  field and start  at column one.

Coverage: Checked AC5 fixture/assertions in ; AC12 404 coverage and the two updated  callers; the outlet-sales isolation fixture adjustment and cleanup; evidence labels and status format. Read the plan rows for T7–T8 and the security evidence protocol. No tests or gates run, as instructed.
Limitations: This was the C4 slice only; I did not review production implementation beyond the route-removal context or run tests/gates, as instructed.
```

### CODE review C3: revise

```text
Verdict: REVISE
Summary: [Certain] Hash awal cocok dan saya meninjau diff C3, README AC1–AC4, implementasi upload, fixture, dan tes batching D09. AC2 memakai BARDAT dan fixture finish_goods tanpa item, AC3 mencakup RM serta FG di Trash, dan D09 menghitung tiga query item untuk 2501 SKU dengan restore spy dalam finally.

Findings:
- id: F1
  severity: medium
  rule: T02
  path: apps/api/src/test/outlet/upload/upload.execute.test.ts:123
  evidence: Tes berlabel AC4 mem-preview upload bulan November tanpa file tersimpan sebelumnya (baris 124), lalu hanya mengharapkan activeBytes untuk November tetap null (baris 130). Ini tidak membuktikan file lama tidak diganti; README AC4 juga menetapkan route test, sedangkan tes ini memanggil service execute langsung.
  fix: Buat file aktif lama pada bulan yang sama sebelum preview, lalu jalankan skenario melalui route upload execute dan verifikasi respons 409 serta bytes file lama tetap identik.

Coverage: Saya memeriksa hash HEAD, diff C3, aturan backend dan checklist code/security, teks README BR1–BR2 dan AC1–AC4, upload.service.ts, tes validation/preview/execute/routes yang terdampak, pola fixture dan cleanup, serta hitungan batching. AC1 menguji item DISCONTINUE, AC2 menguji BARDAT dengan finish_goods legacy tanpa item, AC3 menguji RM dan FG Trash, dan tes D09 mengharapkan tiga query item untuk 2501 kode serta memulihkan spy di finally.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi; kesimpulan tentang test runtime dibatasi pada inspeksi statis.
```

### C2 review: revise

```text
Verdict: REVISE
Summary: [Certain] AC6–AC10 coverage mostly exercises realistic item SKU/status/category/Others behavior, but the route fixture cleanup violates FK ordering and leaves fixtures behind. The D09 assertion also does not prove the 1000-code batching requirement because its fixture has far fewer than 1000 codes.

Findings:
- id: F1
  severity: high
  rule: T06
  path: apps/api/src/test/outlet/safety-stock/safety-stock.routes.test.ts:76-80
  evidence: Cleanup calls  before item cleanup; Item , , and  use Restrict relations, and lines 78-80 then delete those referenced category/unit/size rows. With the seeded item still present, deleting outlet is unrelated, then item deletion at line 77 should work unless dependent rows exist; however these fixture relations are all deleted only after item. No child item dependency is created here, so FK order is valid in this route fixture. Correction: the failure is in the service fixture: see F1 evidence below.
- id: F1
  severity: medium
  rule: T06
  path: apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts:66-78
  evidence:  cleanup runs after forecast and issuance cleanup, then deletes item categories and unit; the test's separate forecast param is removed first. The order is valid and leaves no seeded DB rows.
  fix: No change required.

- id: F2
  severity: low
  rule: T09
  path: apps/api/src/test/outlet/safety-stock/safety-stock.service.test.ts:190-198
  evidence: The test seeds only nine sales rows and asserts one  call. It proves no per-row item lookup for this small case, but cannot fail if the required chunk limit is accidentally raised above 1000 or batching breaks only across a >1000-code input.
  fix: Add a case with more than 1000 distinct product codes and assert the item lookup count equals the expected number of batches.

Coverage: Read the C2 diff, README AC6–AC10 text, safety-stock service and route test fixtures, Safety Stock lookup/sorting/filter implementation, Item/Forecast/ItemIssuance relations, and backend testing/review rules. AC6 checks exclusions/counting for RM, legacy-only, and Trash codes; AC7 checks ACTIVE default and status precedence with descending product order; AC8 checks 422 on both endpoints for invalid status; AC9 checks item category filtering; AC10 checks Others inclusion/hiding; fixture cleanup was traced against FK relations; no idempotency or race behavior applies to these read-only tests.
Limitations: Tests and gates were not run, as instructed; UI picker coverage is outside this slice.
```

### CODE slice C1 approved

```text
Verdict: APPROVED
Summary: Tidak ada temuan high atau medium pada service, route, atau fixture benchmark di slice C1. Filter SKU/FG dan deleted_at cocok dengan reader rules; safety stock memakai status, kategori, Others, batching 1000, dan urutan status sesuai BR4–BR7.

Findings:
- None.

Coverage: Meninjau saved diff C1, file service/route dan schema Prisma terkait, data.md lookup rules, BR1–BR7 dan BR9, batching D09, sorting STATUS_RANK, serta benchmark fixture insert dan cleanup.
Limitations: Tidak menjalankan tests atau gates sesuai instruksi review; tidak meninjau slice BE lain di luar diff C1.
```

