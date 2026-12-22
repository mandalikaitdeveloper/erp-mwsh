# CODE review be r2: QC receive quantity difference

- Stage: CODE track `be` (Full), round 2 (fix check of round 1)
- Reviewed commit: `746ce3a25` (diff `ba99c5c39..746ce3a25`, saved as `/tmp/qc-receive-diff/review-be-746ce3a25.diff`)
- Reviewer: codex `gpt-6.3-astra`, effort high, `codex exec -s read-only`, new session
- Author: Claude Code (`claude-opus-5-5`)
- Verdict: REVISE. Round 1 F1–F3 and F5–F10 are closed. The reviewer replied in Indonesian; the record is in English.

## Findings and dispositions

### BE2-01 (medium) [F4] The mutation of the outer replay guard fails no test

- Path: `docs/reviews/2026-12-21-qc-receive-quantity-difference-code-be-r1.md:39-45` (L009, T08). Without the guard before
  the transaction, `incoming.receive.service.ts:165-178` stores the files again before the guard under the lock answers.
  The AC12 tests do not count uploads; AB3 (`incoming.receive.test.ts:441-456`) does.
- Disposition: **accepted**. Mutation M4a (`if (replay && false) return replay;`) was run against AB3: it fails at
  `expect(put).toHaveBeenCalledTimes(1)` (1 pass, 1 fail). After the restore from the copy, AB3 passes (2 pass) and
  `git status` shows no source change. The r1 record line M4 and the ledger name it.
