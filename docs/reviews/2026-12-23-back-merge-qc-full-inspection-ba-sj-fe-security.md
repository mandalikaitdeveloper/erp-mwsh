# Security review — back-merge of main #1077, #1078, #1079 into staging (frontend)

Scope: apps/web/src/features/qc/incoming, apps/web/src/features/qc/qc-format.ts, the QC web tests
Skill: frontend-security-review
Findings: none. Rules checked: FS01, FS02, FS03, FS05, FS09, FS10, FS11, FS12, FA02, FF05.
Remediation: the merge took three actions from main with the Purchase read key (hold action, move card, batch dialog upload). They now use qcCategoryRead, the QC key of the PO category (qc/category-scope BR2, BR7). The backend gate is unchanged and stays the authority.
Re-review: the added web lines have no dangerouslySetInnerHTML, Web Storage, window.location, import.meta.env, eval, or new Function. The new inspection form print builds its rows through renderDocumentPrintHtml, which escapes each value. The hold action save sends one idempotency_key per attempt through the command recovery hook (FS12). Every call goes through a service and apiFetch. No name, email, or address goes into a URL. Coverage: idempotency and lost-answer path found none (FS10, FS12 tests pass); HTTP N+1 found none; other OWASP lines n/a, no change.
Addendum #1085 (merge of 6ce6ff1311): the web change removes the tick "Uji merusak sampel", its refusal texts, and the units "Keluar untuk uji khusus". The request body no longer carries `destructive` (a stored old draft drops it before the send, FS09, tests pass). No new `VITE_*`, no Web Storage, no HTML rendering, no new call; the lot quantities keep the item display helpers.
Status: PASS
