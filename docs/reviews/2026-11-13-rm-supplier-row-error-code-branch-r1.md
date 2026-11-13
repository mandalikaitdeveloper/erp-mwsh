# CODE review r1 — RM supplier row errors

Reviewed commit: 113068063d83e159c2f1b1671477aa85542154e7
Reviewer: AGY 1.5.8, Claude Opus 5.5, high; read-only plan sandbox.
Verdict: REVISE

## Findings and dispositions

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | High | Security evidence did not match the required labels and the scan used no source diff. | Fixed evidence format and reran the explicit-base security scan; PASS on 5 changed files and 1 frontend scope. |
| F2 | Medium | Supplier validation text exposed API field terms and did not explain the user action. | Mapped the refinement to supplier_slug and changed the Indonesian text to “Supplier wajib dipilih.” |
| F3 | Low | Supplier validation message was not associated with its combobox. | Added a label, aria-invalid, and aria-describedby to the picker trigger and error text. |
| F4 | Low | Invalid supplier unit price could block save without a row-level message. | Added an actionable Indonesian price message, invalid state, and description association. Added a component test. |
| F5 | Low | Test resolver used as-never, hiding input/output type drift. | Typed the form input and transformed output generics; removed the cast. |

The review findings were accepted and fixed in commit 76083da84eb3515fc9e4128b5b5916984c962a24.
