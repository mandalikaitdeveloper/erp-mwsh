# Purchase simplify — CODE review r1

Stage: CODE (whole branch) · Reviewed commit: 5070058f (diff b258dfe3..5070058f) · Reviewer: codex 0.163.0 `gpt-6-luna`, effort medium · Builders: claude-opus-5-5 (be, orchestrator), agy gemini-3.8-flash-high and claude sonnet 5.5 (fe)
Slices: s1a backend modules (23 files), s2a backend lib/shared/tests (19), s3a fe features (30), s3b fe features (10), s4a fe routes/sidebar/tests (30), s4b fe tests (6). Deleted files listed apart.

| Slice | Verdict |
|---|---|
| s1a | REVISE |
| s2a | REVISE |
| s3a | REVISE |
| s3b | REVISE |
| s4a | APPROVED |
| s4b | APPROVED |

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| s1a-F1 | high | No tests for `GET /deleted-drafts/:id` | Rejected with evidence: `apps/api/src/test/purchase/po/po-deletion-audit.routes.test.ts:35-60` tests 401, 403, 200 detail, and 404 cross-category; the file was outside the slice |
| s1a-F2 | high | One update per item in approval (D09) | Rejected for this branch: the code existed at `po.service.ts:2980` before the branch and only moved. Follow-up FU1 (user decision) |
| s1a-F3 | high | No race tests for approve and pay | Rejected with evidence: `po.approval-hierarchy.test.ts:162` decision races; `po.service.test.ts:2296` concurrent unpay |
| s1a-F4 | medium | `Permission required:` text in a purchase service (BR7) | User decision 2026-10-27: keep; BR7 records the exception (web 403 discriminator, `apps/web/src/lib/api.ts:68`) |
| s2a-F1 | medium | Receipt idempotency per PO, not per actor (S11) | Rejected for this branch: existing schema `schema.prisma:1479`, unchanged; needs a migration. Follow-up FU2 |
| s2a-F2 | low | Plan brief still said the legacy writer is removed | Accepted: plan brief fixed |
| s3a-F1 | medium | Infinite list keeps page pagination; page change resets the feed | Accepted: fix dispatch to fe |
| s3a-F2 | high | Hidden native `<button>` trigger (DS-N01) | Accepted: fix dispatch to fe |
| s3a-F3 | medium | Cancelled PO has no "Cetak PDF" (BR5) | Accepted: fix dispatch to fe |
| s3a-F4 | high | English labels left (AC6) | Accepted: fix dispatch to fe |
| s3b-F1 | medium | Reversal key not renewed when the reason changes (FS10) | Accepted: fix dispatch to fe |
| s3b-F2 | medium | Status labels not in `<feature>.labels.ts` (FU07) | Accepted: fix dispatch to fe |
