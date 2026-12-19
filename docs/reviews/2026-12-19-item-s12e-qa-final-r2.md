# Review QA final r2 and r3 — item S12e parity fixes

Round 2 reviewed commit: `7e803cd29` · Round 3 reviewed commit: `f704dd84f` (scope-limited) · Reviewer: Codex CLI `codex exec -s read-only`, `gpt-6-luna`, effort `medium`

## Round 2

Verdict: REVISE

Summary

[Certain] F3 is fixed, and the cited evidence supports rejecting F1, F5, and F7. F8 remains open: the QA report still identifies the database dump as a “read-only `mandalika` dump.” That is an organization label the rejection says is permitted, but the cited template requires only a database name and does not establish that this label is safe to disclose. The privacy basis for rejecting F7 is therefore insufficient.

Findings

- F7, high — The QA report still names `mandalika` in the environment description. The template does not require this label, and the cited plan evidence does not establish that it is safe to disclose. Remove it or cite applicable evidence that authorizes its use.

Coverage

- F3 — Fixed: WB12 now gives the JSON line range and quotes the four completeness test titles. The cited test lines establish the title template.
- F8 — The token-file reference is removed from the diff. The dump label remains; privacy concern unresolved.
- F1 — Rejection supported: the template says the reported head commit is the last code commit QA tested, while the report commit comes later.
- F5 — Rejection supported for SA, ARC, and BE by the cited ledger rows. QA self-review is assigned to T18, beyond the cited range.
- F7 — Rejection not established by the cited template or plan evidence.

Limitations

- Read the requested delta and cited evidence only. Did not inspect the full QA report, the rest of the plan, Git state, or test results.
## Round 3

Verdict: APPROVED

Summary: [Certain] Finding F7 is fixed. The QA report text removes the deployment label while retaining the report link.

Findings: None.

Coverage: Reviewed only the F7 change in `delta3.diff`, including the QA report title and environment text.

Limitations: No git commands or tests run, per instruction.
## Dispositions

- r2: F3 fixed, F1 and F5 rejections confirmed. F7 (high) — Accepted as a wording change: the QA report no longer names the deployment in its text (title and environment line); the link to `parity-audit-mandalika.md` stays (file name from the brief). Fixed in `f704dd84f`.
- r3 — APPROVED. The QA final review of S12e is closed at `f704dd84f`.
