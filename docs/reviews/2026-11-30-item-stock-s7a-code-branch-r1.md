# CODE review r1 — item stock S7a, whole branch

- Reviewed commit: c4d440d08 (`git diff 05a5778e6..HEAD`; stacked on recipe PR #621)
- Reviewer: codex:gpt-6-luna high, 5 slices (w1 contract lock, w2 shared contract, w3 cross-track fit, w4 docs against code, w5 records)
- Verdict: REVISE

- w2, w3 APPROVED (w3: every path, body, status, and error code matches between the web services and the API).
- w1 R1 low (movement Warehouse FK bad-row test missing): accepted, fixed in efd536610.
- w5 C1 low (api.md:3 status said designed): accepted, fixed in 25baf8eaa.
- w4 (RM Clean Trash toast differs from the docs): rejected. lib/clean-trash-message.ts:14 with use.rm.ts:125 gives exactly docs/modules/item/issuance/ui.md:179. Confirmed in r2.
