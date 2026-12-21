# CODE review round 2: quality decision and Penyerahan, delta after round 1

Reviewer: Codex CLI, `gpt-6.1-sol`, effort high, read-only, one new session per slice.
Reviewed commit: `2ece4d213`. Base of the delta: `781ff5cab`.
Plan: `docs/plans/2026-12-16-qc-lot-quality-release.md`.

| Slice | Content | Verdict | Findings |
|---|---|---|---|
| f2c | The query `lots` of `GET /qc/penyerahan/lots` | REVISE | f2c-1, f2c-2 |
| f2a | Saves without an answer, locks of the Incoming page | REVISE | f2a-1 to f2a-3 |
| f2t | Tests of the fixes | REVISE | f2t-1 to f2t-3 |
| f2b | Number limits, photos, label dialog, layout | REVISE | f2b-1 |

The author checked each finding against the code before the fix. All are accepted, and each one has a test that failed first.
The tests of f2t-1 and f2t-2 found one defect: the wrong labels of f2a-2. The other new cases passed at once.

- **f2c-1 (medium):** the API refuses a query value above 2,000 characters, and 49 real slugs are longer. One read takes
  at most 40 lots now (`QC_PENYERAHAN_MAX_LOTS_READ`). The dialog reads 50 lots in two requests. A route test sends 40 real slugs.
- **f2c-2 (low):** the query gives the parsed slugs, so a space around a slug finds its lot. A repeated lot is refused.
- **f2a-1 (medium):** `FG_PAIR_INVALID`, `WAREHOUSE_ARCHIVED`, and `WAREHOUSE_STOCK_ROLE_INVALID` can pass later without a new lot
  version. They no longer end an uncertain Penyerahan.
- **f2a-2 (medium):** an uncertain Pengembalian keeps the items that it was sent with, so a reload cannot move a quantity to another lot.
- **f2a-3 (medium):** Batalkan Penyerahan, Unggah BA, Pengeluaran, and Pengembalian ask "Tutup tanpa memastikan status?" before
  they close an uncertain save (`qc/components/leave-unknown-save.tsx`). The question was checked in the browser at 1440 and 390 pixels.
- **f2t-1 (medium):** Unggah BA has cases for another user, a resend that waits offline, and a failed read after a stored file.
- **f2t-2 (medium):** `issue-return.test.tsx` runs the page with the dialog: refusal, lost answer, close, reopen, replay, and failed read.
- **f2t-3 (medium):** the refusal test compares every list request, not only the ones with `lots`.
- **f2b-1 (medium):** the photo dialog hides the old picture while a new link loads, and it remembers which address failed.
