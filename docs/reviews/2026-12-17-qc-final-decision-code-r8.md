# CODE review r8: the fixes of r7, and T16 and T17

Reviewer: codex:gpt-6.3-astra, effort high (`codex exec -s read-only`)
Reviewed commit: 1d83ba8ea · Delta base: 79320e730
Verdict: REVISE. Both findings of r7 are closed.

## Findings and dispositions

`origin/main` has no count by boxes and no kept entries. So F1, F2, and F3 need data that no release wrote.

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | high | Koreksi Hitung of an older KG count with more weights than the formula drops the extra weights | Rejected: no release wrote such a count, and the web app sends the number of the formula |
| F2 | medium | The hash of a count without `opened_box_reason` differs from the hash of the former build | Rejected: the former build was never released |
| F3 | medium | Entries that the former form kept on the device do not open | Rejected: the former form was never released |
| F4 | medium | The second KG lot of an Incoming has no weight fields, so QC cannot save it | Fixed. UI test |
| F5 | medium | A KG lot above 249.001 boxes needs more than 500 weights, so it cannot be counted | Rejected: the limit of 500 weights is the contract of S2. The form names it at the field |
| F6 | medium | `api.md` allows 5 files per type, and the service allows 5 in total | Fixed in `api.md`: 5 in total, as for Tandai Tiba |
| F7 | medium | A direct database insert of a received row with `sj_document_required` = false skips the document check | Rejected: each API path sets the flag, and the trigger had this scope before. Older rows need the exception |
| F8 | low | The list sorts an arrival without a SJ date first in descending order | Fixed: empty dates are last. API test |
| F9 | low | A SJ date that was picked by mistake cannot be emptied | Fixed: a clear button while no date is stored. UI test |
| F10 | low | "Tanpa SJ" shows while a Surat Jalan file exists without a number | Fixed: "Tanpa nomor SJ" |

The tests of F4 and F8 failed before their fixes. The test of F9 came with its fix, and F10 changes one text.
