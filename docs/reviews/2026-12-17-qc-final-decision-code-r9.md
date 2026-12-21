# CODE review r9: the fixes of r8, and the removal of the SPK

Reviewer: codex:gpt-6.3-astra, effort high (`codex exec -s read-only`)
Reviewed commit: ca4d8ff82 · Delta base: 1d83ba8ea
Verdict: REVISE. The fixes of F4, F6, F8, F9, and F10 and the removal of the SPK are complete. The rejections of F2 and F3 hold.

## Findings and dispositions

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | high | The API still accepts 7 weights for 20 KG boxes, and Koreksi Hitung then drops the seventh | Accepted. Fixed at the cause: the API accepts only the number of the formula (BR1), so no such count can exist. Shared test and API test |
| F5 | medium | 249.002 KG boxes in one lot pass Terima Fisik, but the count takes 500 weights | Rejected: such a lot is not realistic, the form names the limit, and a RECEIVE correction undoes the receive |
| F7 | medium | A direct insert with `sj_document_required` = false passes without a document | Rejected: no API path writes such a row, and the former trigger had this scope. `data.md` I8 now names it |

No other model read the fix of F1.
