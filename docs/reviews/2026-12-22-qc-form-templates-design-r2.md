# DESIGN review r2 — QC form templates

- Reviewed commit: `082004beb` (delta from `4968fd8d9`)
- Author: Claude Code `claude-opus-5-6`
- Reviewer: Codex CLI 0.179.0, `gpt-6.3-astra`, effort high (user 2026-12-22), `cli` transport, `-s read-only`, detached checkout
- Result: 7 findings (0 high, 5 medium, 2 low), all accepted

## Reply and dispositions

Verdict: REVISE

Summary: **[Certain]** The delta fixes most round-one findings, but seven remain partially resolved. The remaining issues concern print eligibility and marks, reopened Holds, signed BA uploads, mutation recovery, and source accuracy.

Findings:

- id: F2
  severity: medium
  rule: BR12, BR14, BR15
  path: docs/modules/qc/form-templates/README.md:112,154
  evidence: BR12 still associates Keputusan Akhir exclusively with RELEASE. AC28 permits Keputusan Akhir with GOOD 0 and Status "x". Moreover, `final-decision/README.md:321` permits an older lot with GOOD 600 and a final decision rejecting the remaining 400. That decision has GOOD 0, but `decision-calculation.ts:163–167` derives RELEASE from all active decisions.
  fix: Allow both final statuses after Keputusan Akhir in BR12. Specify that AC28 covers a lot whose entire quantity becomes ISSUE. Add the older partial-decision case with Status "✓".
  disposition: accepted. BR12 allows both statuses; AC28 names the whole lot; AC30 added.

- id: F3
  severity: medium
  rule: BR14, BR15, BR16
  path: docs/modules/qc/form-templates/flow.md:78–85
  evidence: The no-plan row directs a rejected lot to the "no" branch, which prints visual "x". A KG lot can instead receive a Release and become entirely ISSUE through Keputusan Akhir. The chart and AC28 require visual "✓" in that case. The older-lot fallback also says "without GOOD" without identifying the quantity source. `final-decision/README.md:342` shows that warehouse receipt can reduce the current GOOD balance to zero after a successful release.
  fix: Apply the missing-Re fallback only to "Tolak seluruh lot". For older decisions, derive the outcome from `quality_status` or active decision totals. Specify which decision supplies the date and note when several older decisions exist.
  disposition: accepted. The case table and the older-lot rule in `flow.md`.

- id: F7
  severity: medium
  rule: BR8, BR9, D14
  path: docs/modules/qc/form-templates/README.md:155
  evidence: AC29 promises editable texts whenever a Release is corrected. `flow.md:13–14` distinguishes reopened Holds with and without a signed BA. A COUNT correction can also post a replacement immediately (`incoming-count-posting.shared.ts:368–375`), leaving the earlier Hold closed. The web client always supplies that replacement (`incoming-count.schema.ts:123–124`).
  fix: Require that the correction actually makes the Hold the newest active check and that no signed BA remains. Cover retained signatures and replacement counts as refusal cases.
  disposition: accepted. Verified at `incoming-count-posting.shared.ts`. AC29 has both refusals; the state diagram names the condition.

- id: F8
  severity: medium
  rule: BR8, D12, D14
  path: docs/modules/qc/form-templates/flow.md:52–54
  evidence: The proposed upload guard requires the starting text revision. Penyerahan also opens the shared uploader (`apps/web/src/features/qc/penyerahan/components/waiting-actions.tsx:71–73`). Its `use.penyerahan.ts:113–119` supplies only the cached lot version. `packages/shared/src/qc/penyerahan/penyerahan.schema.ts:143–151` supplies no text revision. The proposed comparison therefore lacks an input on this path.
  fix: Cover both upload entry points. Obtain the revision from Incoming detail, extend the Penyerahan response, or retain the starting lot version whenever revision equality cannot be established. Extend AC26 accordingly.
  disposition: accepted. Verified at `use.penyerahan.ts` and `penyerahan.schema.ts`. The Penyerahan upload keeps its starting version; AC26 covers both screens.

- id: F9
  severity: low
  rule: D14
  path: docs/modules/qc/form-templates/flow.md:25–26
  evidence: The statement that signed BA files use both checks is inaccurate for uploads. `attachment.service.ts:259–265` checks `isClosedUnderLock` and the version. Only the deletion path at line 335 also checks `isOpenHold`.
  fix: Distinguish the existing upload and deletion guards. State explicitly whether the upload behavior remains unchanged when extracting the two helpers.
  disposition: accepted. Verified at `attachment.service.ts`. The upload guard stays as it is.

- id: F13
  severity: medium
  rule: FS12, DS-M07
  path: docs/modules/qc/form-templates/ui.md:168–170
  evidence: The page retains the uncertain attempt, but the design specifies no way to reopen it after the panel closes. The only documented opener is "Ubah", which disappears when a signed BA becomes active or the Hold ends (`ui.md:72`). A lost PATCH answer followed by another account signing the BA leaves the attempt pending without a visible recovery action. The existing upload handles this through `ba-upload-provider.tsx:26–32`.
  fix: Specify a persistent page notice with "Periksa Data" and an action that reopens the original attempt independently of Hold editability. Include the DS-M07 uncertain-close confirmation and preserve the original version, key, and payload.
  disposition: accepted. A notice on the page opens the attempt again.

- id: F20
  severity: low
  rule: -
  path: docs/modules/qc/form-templates/README.md:47–49
  evidence: The revised claim says ERP requires exactly four opened boxes out of six. `count-calculation.ts:89–90,237–239` raises that number when more boxes have findings. Five affected boxes out of six require five opened boxes. `final-decision/README.md:214` confirms this exception.
  fix: State that four is the required number for this example when at most four boxes have findings. Retain the distinction between historical reasons and current validation.
  disposition: accepted. Verified at `count-calculation.ts:88`.

Coverage: **[Certain]** Reviewed the supplied delta for all five documents at `082004beb`, the round-one dispositions, relevant surrounding sections, applicable backend and frontend rules, and `docs/DESIGN.md`. Checked the cited calculation, schema, permission, correction, replay, attachment, upload, print, and migration sources. F1 fixed. F2 partial. F3 partial. F4 fixed. F5 fixed. F6 fixed. F7 partial. F8 partial. F9 partial. F10 fixed. F11 fixed. F12 fixed. F13 partial. F14 fixed. F15 fixed. F16 fixed. F17 fixed. F18 fixed. F19 fixed. F20 partial. F21 fixed. F22 fixed. No additional high-severity finding outside the delta.

Limitations: Static review only. No files changed. No Git commands, tests, gates, or browser checks ran. The checkout SHA was supplied. Uji Khusus from PR #1027 and #1037 remains unavailable and was excluded as agreed.
