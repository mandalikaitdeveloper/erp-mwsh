# Stock Opname SKU CSV CODE review

- Reviewed commit: `cc52e337f`.
- Reviewer: Claude Sonnet, low effort, Claude Code 2.1.326.
- Verdict: CHANGES_REQUESTED. Two medium and five low findings.

| Finding | Severity | Status |
|---|---|---|
| F1 The template service test no longer asserts escaping for exported values. | Medium | Luna will test CSV quoting, formula escaping, and preview round trip. |
| F2 Excel can convert numeric SKUs when users open a CSV directly. | Medium | Luna will add text-import guidance and assess the effect on SKU matching. |
| F3 Normalized SKU collisions appear in the template. | Low | Assess template behavior and document the disposition. |
| F4 Template rows still allow a legacy shape. | Low | Remove the unused shape if it has no callers. |
| F5 The BOM regex uses literal characters. | Low | Use explicit code points. |
| F6 Item type guard may be unreachable. | Low | Check the enum and retain the guard where needed. |
| F7 The duplicate comment does not name the last valid row. | Low | Align the comment with the approved rule. |

AGY Neon High timed out twice without a verdict. The user approved Claude Sonnet Low for CODE review.

Round 2 closed all findings. See the [round two review](2026-12-02-stock-opname-sku-code-r2.md).
