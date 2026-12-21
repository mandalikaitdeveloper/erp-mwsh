# CODE review r3: qc-final-decision

Reviewer: codex:gpt-6.3-astra, effort high (`codex exec -s read-only`), the delta of round 2
Reviewed commit: 9aae5e332 · Delta base: f6062988d
Verdict: REVISE. F1, F3, F7, F8, F9, and F12 are closed. The rejections of F10, F11, and the upload part of F6 are accepted.

## Findings and dispositions

Each fix has a test that failed before it.

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F2 | medium | The pair of RM and FG can change between the read and the lock, so the order can still turn around | Fixed. The command locks the FG, then the RM, and reads the pair again. A changed pair answers 409 `FG_PAIR_INVALID` |
| F4 | high | 5 of 1.000 left by a Goods Issue, then 995 is rejected as the whole lot without lines | Fixed. `canRejectLot` compares REJECT plus the undecided quantity with the lot, as S2 did |
| F5 | medium | The rejection of a lot after a corrected Release shows the lines of that Release | Fixed. A Release that was corrected before the decision does not count |
| F6 | medium | A BA can be deleted after a corrected receive, and no new one is accepted | Fixed. The delete is locked too |
| F13 | medium | Purchasing can open the photos of a new Release before its final decision | Fixed. The photo link reads the lines that a follow-up shows |
| F14 | medium | A draft with "Tolak seluruh lot" stays chosen but hidden on a partly GOOD lot, and the save gets 422 | Fixed. The form asks for the choice again |
