# DESIGN review round 2: QC lot inspection, round 1: lot release (Codex gpt-6.1-sol high)

Reviewed commit: `4b42345f7de25afa1fd2c662b7f80bb8f8df3646`. Author: Claude Code (`claude:opus-5-5`). Reviewer: `codex exec -s read-only`,
a new session. Target: the change of `docs/modules/qc/lot-inspection/` since `179b912d6`, and the five files of
`docs/modules/qc/lot-release/`.

Verdict: REVISE (12 findings: 1 high, 11 medium). F1–F7 and F9–F11 of [round 1](2026-12-16-qc-lot-inspection-design-r1.md) are fixed. F8 was
still open. The author checked every finding against the code. 11 are accepted, and F19 is accepted in part. The fixes are written on
2026-12-16, after this review. Round 3 checks them.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F8 | medium | The uncertain save drops its attempt when the dialog closes, and a read without a result opens the form again. The first request can still wait for a lock | Accepted. The page owns the attempt, as for the decision today. Only the answer to "Kirim Ulang" ends it |
| F13 | high | The decision posts stock, then takes the Goods Issue number. The Goods Issue takes the number, then posts (`issue.service.ts:432`). Together they can deadlock on one RM | Accepted. One order for all writers: document numbers before the first stock posting |
| F14 | medium | "Tolak seluruh lot" on the rest of a lot with GOOD fills a REJECT that BR47 refuses | Accepted. The option is "Tolak sisa lot" and opens Cacat sortir. New AC66 |
| F15 | medium | The form allows only a HOLD at or above Re, also after a HOLD ended | Accepted. The limit names the first decision only, as the API does |
| F16 | medium | `flow.md` and `data.md` give two states after the correction of one of two decisions that followed a HOLD | Accepted. Any later active decision ends the HOLD. New AC67 |
| F17 | medium | The attachment contract needs the version of its owner, and a decision has none | Accepted. The version of the lot protects the BA files |
| F18 | medium | The quantity on the BA has no stored source. A later count can change a signed document | Accepted. The HOLD stores its held quantity |
| F19 | medium | The Kertas Tester read subtracts an old direct lot that is not in Gudang QC. It also uses present lot quantities for a past month | First part accepted: it reads the place of the lot. New AC27. Second part not changed: it is the limit of handover-to-fg BR11, and only a lot with a setup mistake reaches it. `data.md` states it |
| F20 | medium | The new required column breaks `Terima Fisik` of the old API between the migration and the restart | Accepted. The API is stopped during the migrations |
| F21 | medium | A second release run can move a lot that stays in the direct flow by BR22 | Accepted. The result per lot is stored once. AC24 has the second run |
| F22 | medium | AC21 promises a correction that samples and an active decision still block | Accepted. AC21 names the order |
| F23 | medium | The release step takes the present paired FG, not the one of the receipt | Accepted. It reads the stock movement of the receipt. A changed pair keeps the lot in the direct flow (BR22, AC26) |

The author also corrected two rows that the review did not name: the code for a sixth BA file is `DOCUMENT_LIMIT_REACHED`
(`attachment.service.ts:105`), and the upload route gate must accept `qc:incoming:decide` (`attachment.route.ts:17`).

Candidate lessons: state the place of a number lock when a writer calls another writer (F13). A new owner type of a shared table
needs each value that the table reads from its owner (F17).
