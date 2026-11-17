# Forecast Model Label Design Review, Round 1

- Reviewer: Claude Sonnet, high, read-only
- Reviewed commit: `9b72e5105`
- Verdict: CHANGES_REQUESTED

| Finding | Disposition |
| --- | --- |
| H1, strict report compatibility | Define the explicit print projection in api.md. Existing requests and their schemas keep the same shape. |
| H2, CSV and Others | Name excluded routes and enforce request rejection. Suppress values for Others queries. |
| M1, forecast horizon | Resolve from the returned monthly data. Record the existing group horizon lookup. |
| M2, missing months | The approved plan treats placeholders as missing. Show a label if all saved results share one eligible model. |
| M3, shared resolution | Name the shared resolver. Use one formatter for the new label. Keep the existing monthly detail. |
| M4, RM source | Define the RM engine source and test stale BOM results, the anchor group, and missing planning data. |
| M5, Recommendation | The approved plan includes Recommendation for its RM engine source. Clarify the label refers to the source model. |
| L1 to L4 | Fix line references and the stale-selection expectation. Document the legacy helper and specify the PDF cell order. |
