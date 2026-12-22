# DESIGN review r2 — QC batch per box line and internal batch number

- Reviewed commit: `d63e84c90` (delta `9067473f5..d63e84c90`)
- Reviewer: codex (Codex CLI 0.179.0 via Orca 1.4.314 worker, detached review worktree `platy-review`), model `gpt-6.3-astra`, effort high
- Author: Claude Code (claude-opus-5-5)
- Review worktree `git status --short`: empty before and after
- Previous round: `docs/reviews/2026-12-21-qc-receipt-batch-per-row-design-r1.md`

## Reply

Verdict: REVISE
Summary: [Certain] The delta closes ten findings. F1, F6 and F11 still affect number suggestions, visible errors and replay. F3 and F9 need narrower statements about rollback and same-PO races.

Findings:
- id: F1
  severity: medium
  rule: BR58, BR59
  path: docs/modules/qc/final-decision/api.md:156-159
  evidence: A user can store SJ-2612-IMP-999999999999999. The next suggestion has suffix 1000000000000000. Once saved, its 16 digits exclude it from the aggregate in flow.md:137. Every subsequent suggestion, including the retry after TAKEN, returns that occupied number. BR58 at README.md:324 does not impose the 15-digit cap.
  fix: Count all digit suffixes that fit the field using exact decimal arithmetic. Specify a manual-entry fallback when the next value exceeds 100 characters. Test two successive saves across the 15-digit boundary.
- id: F3
  severity: low
  rule: I20
  path: docs/modules/qc/final-decision/data.md:102-104
  evidence: Rollback can also block a change to an unmarked lot. Incoming stores X and item A has a marked lot. An older API sets an empty lot of another item B to X. I12 permits that pair. The final write at incoming.supplier-batch.service.ts:126-130 keeps the mark false, so I20 refuses it.
  fix: Document both rollback refusals. Keep the corrected two-column swap and history rules.
- id: F6
  severity: medium
  rule: FF06, DS-M01, I12
  path: docs/modules/qc/final-decision/api.md:186-187
  evidence: One item has a marked lot X and an empty open lot. Checking the empty lot causes a duplicate. The delta says only “at its line”. The retained path at api.md:108-109 and flow.md:93-94 targets supplier_batch, which ui.md:183 hides. The mapper at incoming-supplier-batch-form.schema.ts:78-83 recognizes only that field. Also, typing X after unchecking the marked lot matches the unchanged-text shortcut at flow.md:91-92 before the new duplicate check at flow.md:149-151.
  fix: Return lots[i].supplier_batch_absent for a checked duplicate and map it to the visible checkbox by lot slug. Check a typed replacement equal to the internal number before skipping unchanged text. Cover both cases.
- id: F9
  severity: low
  rule: BR59, D12, D14
  path: docs/modules/qc/final-decision/README.md:451
  evidence: AC81 now isolates the number race correctly, but AB28 at line 500 still covers any two Incomings. With one PO and the same expected_po_version, incoming.receive.service.ts:154-164 and 334-338 allow STALE_VERSION on the second receive. A new number alone cannot repair that request.
  fix: Scope AB28 to the two POs of AC81. State the same-PO error order and refresh the PO version before a new submission.
- id: F11
  severity: medium
  rule: FS10, FS12, S11
  path: docs/modules/qc/final-decision/ui.md:133
  evidence: The delta explicitly excludes the grouped request from the stored attempt. use-command-outcome.ts:239 resends attempt.payload and use.incoming.ts:116 forwards that payload. The visible lines and index map cannot recover the original expected_po_version or file selections. Rebuilding after a detail refresh can change the version hashed at incoming.receive.service.ts:137-145 and turn a committed retry into 409.
  fix: Keep the original grouped payload, files, versions and key for resend. Store the visible lines, absent items, marks, number and index map alongside it for display only. Verify identical resend after refresh and error placement after refusal.

Coverage: Checked the five module-doc deltas from 9067473f5 to d63e84c90 against F1–F15. F2, F4, F5, F7, F8, F10 and F12–F15 are resolved. Checked the shared schemas, receive and PATCH services, QC locks and hash, dialogs, command retry, Penyerahan consumers and relevant rule catalogs.
Limitations: Static DESIGN review of the delta only. No tests or gates ran and no files changed.

## Dispositions (author, 2026-12-21)

- F1 accepted. The suggestion counts every digit suffix with exact PostgreSQL `numeric`; a next number past 100 characters gives
  `number: null` and the field asks the warehouse to type (BR58, api.md, flow.md, ui.md).
- F3 accepted (low, cheap). data.md migration 8 names both rollback refusals.
- F6 accepted. A marked duplicate answers at `lots[i].supplier_batch_absent` and maps to the checkbox by lot slug; the typed-batch check
  runs before the stored-value shortcut (api.md, flow.md, ui.md).
- F9 accepted (low, cheap). AB28 scopes the race to two POs and states the same-PO order (`STALE_VERSION` first, refresh as today).
- F11 accepted. The stored attempt keeps the grouped request as sent for an identical resend; the visible lines and the map are stored
  beside it for display only (ui.md).
