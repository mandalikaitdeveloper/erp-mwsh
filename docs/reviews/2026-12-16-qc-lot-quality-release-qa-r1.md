# QA final review, round 1: both plans

Reviewer: Codex CLI 0.172.0, `gpt-6.1-sol`, effort high, read-only, a new session.
Reviewed commit: `42733d386` (code head `38a18d5f6`). Reports: `docs/qa/2026-12-16-qc-lot-inspection.md`, `docs/qa/2026-12-16-qc-lot-release.md`.

Verdict: **REVISE**, five medium findings and one low finding. All are about the evidence, not about the app.

## Findings

- **qa1-1, qa1-2 (medium): a white box row claimed more branches than its test proves.** Accepted. Each row now names a test for each branch of its column.
- **qa1-3 (medium): some browser checks compared a text that also shows elsewhere.** Accepted. They now compare the whole text of the value.
  After "Batal" the script reads the stored counts: 0.
- **qa1-4 (medium): states of `ui.md` had no case.** Accepted. 47 new checks: next lot loading, lost answers, failed refresh, conflict with kept entries,
  failed photo storage, the last lot counted by another user, stock opname, blocked pop-up, and the empty and failed "Riwayat".
- **qa1-5 (medium): no case without a session.** Accepted. Eight requests answer 401, and four pages go to the login page.
- **qa1-6 (low): the code location of BR18 to BR21 was a type.** Accepted. The rows point to the conditions.

Two low findings came out of the new cases:

- A resend after "Simpan & Lanjut" closed the dialog instead of showing the next lot. The count was stored once. See round 2.
- Three web tests used the code `WAREHOUSE_FROZEN`. The API answers `STOCK_WAREHOUSE_FROZEN`. The tests are corrected, and the app reads no wrong code.

## Round 2

Reviewed commit: `279c10df1`. Same reviewer, a new session. Verdict: **REVISE**. The findings of round 1 are closed.

- **qa2-1 (medium): case BB112 gave PASS to the defect above.** `lot-inspection/ui.md` says that "Simpan & Lanjut" opens the next lot. Accepted.
  The expected result now follows `ui.md`, and the app is fixed in `d3c138d9a`: two new tests failed without the fix and pass with it.
  "Kirim Ulang" ends like the save that lost its answer, also in a reopened dialog. The decision dialog already worked this way.
  The 47 state checks, the web gate, the web UI suite, and the web build ran again on the fix. Lesson L613.

## Round 3

Reviewed commit: `b93bc09ea` (code head `d3c138d9a`). Same reviewer, a new session. The round also holds the CODE review of the fix.
Verdict: **APPROVED**, no finding. qa2-1 is closed.
After the reviewed commit, `7cf984412` shortened two sentences of lesson L613 to pass the lessons check. No rule, code, or report changed.

## Round 4

Reviewed commit: `fd5c5ddb0`, docs only since round 3. Verdict: **APPROVED**, no finding.
