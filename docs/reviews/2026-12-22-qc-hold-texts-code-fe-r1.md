# CODE review, track fe, round 1

- Reviewed SHA: `b3c233d8c` (diff `b5b63d726..b3c233d8c`)
- Reviewer: codex:gpt-6.3-astra, effort high, Orca, detached review worktree (clean before and after)
- Author: claude:claude-opus-5-6

Verdict CODE: REVISE
Summary: [Certain] A successful text save can produce the previous BA, and a corrected quality Hold can still print without DIBATALKAN. A terminal detail response can leave the BA dialog visible. Five findings require changes in the frontend.
Findings:
- F1 / high / AC2, BR5, FS12 / apps/web/src/features/qc/incoming/use.incoming-hold-action.ts:83-88, components/lot-documents-menu.tsx:70-80, components/lot-ba-section.tsx:53 / Save Kesimpulan B over A on a quantity Hold at v7. Let PATCH succeed at v8 and delay the detail GET or return 503. The dialog closes after sent, while use-command-outcome.ts:126-141 refreshes asynchronously. The page retains v7 and Unduh BA checks only the print job. The next BA prints A after the success toast. Separate save and renderer tests miss this transition. / Use the confirmed current detail or block all affected BA print entry points until a fresh detail arrives. Keep the successful outcome and retry only the read. Test save through print with a delayed and a failed GET.
  **Disposition:** accepted. `finish` closes the dialog at the answer of the PATCH, and `afterCommit` reads the detail later. The print reads the old detail until then. The version check of the signed upload is a second guard, but the wrong paper can already be signed.
- F2 / high / BR8, AC10, T21, T23 / apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx:137-138, components/decision-hold-panel.tsx:50, use.incoming-decision-form.ts:109-124 / Open a quality Hold without files. Another operator corrects it and a successful detail refresh marks it reversed. The Hold no longer matches followedLive, so the form falls back to confirmed. The warning leaves the BA panel on that old row. It offers Isi Berita Acara and passes reversed=false to prints/lot-document.ts:70, printing without DIBATALKAN. The server can reject an edit but cannot correct this print. / Resolve the BA from current detail by lot and Hold slug independently of the decision draft. Suppress obsolete actions and use current reversal, receipt, file and text data for printing. Test a correction while the follow-up stays open.
  **Disposition:** accepted. `followedLive` is undefined after the correction, so `row` falls back to `confirmed`, and `renderBaHold` gets that old lot.
- F3 / high / FS12, ADR 0015 §8, L472 / apps/web/src/features/qc/incoming/components/incoming-detail.tsx:368-377,397-407, use.incoming-hold-action.ts:111-114, components/hold-action-provider.tsx:18-22 / After a lost answer, click Periksa Data and then Kirim Ulang before the GET finishes. Return 403 or 404 to the GET while the resend runs. The one hideDetail effect calls close, which returns while saving. The provider still renders the BA texts over the denial screen. A rejected or lost resend leaves them visible. If denial arrives while idle, the dialog closes but only count and decision get a recovery notice. / Gate dialog visibility directly on access, including the shared upload provider. Keep the slot and refusal handling mounted. Show a data-free status with Periksa Akses while unresolved. Test both response orders with a deferred resend and a terminal read.
  **Disposition:** accepted. The effect runs once per change of `hideDetail`, and `close` returns while a save runs. T21 reported the same gap as its open point 6.
- F4 / medium / AB7, T18, ui.md Unggah BA / apps/web/src/features/qc/incoming/use.ba-upload.ts:71-84,114,126-131, components/incoming-detail.tsx:360,388-403 / The first file at v7 gets STALE_VERSION. Invalidation starts without tracking its result. Reopening before the read completes clears the notice and freezes rejected v7 again, even when v8 then arrives. If the read returns 503, the acknowledged first refusal has neither an attempt nor a saved flag. Incoming drops the view containing the required zero-file notice. / Retain refusal recovery through temporary read failures and offer a retry. Prevent reopening the affected upload on the rejected version on Incoming and Penyerahan. Test deferred and failed refreshes after the first file is refused.
  **Disposition:** accepted. The server refuses a repeated old version and stores no file, so no wrong file results. The lost zero-file notice and the repeated refusal are real.
- F5 / medium / BR6, BR8, T20, ui.md States / apps/web/src/features/qc/incoming/use.incoming-hold-action.ts:41-45,72-80,124-129 / A text save gets STALE_VERSION after a competing edit. Before the recovery read completes, another operator uploads a signed BA or corrects the Hold. The fresh detail includes that state, but storedOf keeps only texts and version. The dialog still invites another save, with editable fields and the new version, until another refusal. / Check active files, Hold reversal and receipt correction on the recovery read. Preserve typed texts for copying and enter the read-only Tutup state immediately. Test these changes between refusal and reload.
  **Disposition:** accepted. `storedOf` reads only the version and the texts.
Coverage: Compared b5b63d726..b3c233d8c with all 44 changed worktree files and traced callers. Relative finding paths start in apps/web/src/features/qc/incoming/. Checked form-templates README, ui, api, flow, plan T18–T25, N7/N8/N10/N11 and the FE security record. Reviewed FE portions of AC1–AC29, permission matrix, both Hold types and openers, Enter guards, shared Penyerahan upload, history, print wording, quantities, escaping, unchanged report defaults and tests.

### Coverage (owasp.md)

- Idempotency: not found. Checked key renewal, unchanged replay, post-replay codes, offline identity checks, slot ownership and double submit.
- Race conditions: found F1–F5. Checked version snapshots, refresh ordering, dialog lifetime and multi-file progression.
- N+1: not found. Checked exact service calls, local row rendering and batched photo reads. Upload sends one write per selected file.
- A01 Access control / API1 / API5 / API7: found F3 in UI visibility. Checked route, category and action grants. No new user-controlled fetch target.
- A02 Misconfiguration / API8: n/a. No configuration change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No cryptographic change.
- A05 Injection: not found. Checked React text nodes, HTML escaping, BA fields, history, inspection notes and test names.
- A06 Insecure design / API6: found F2, F4 and F5 in correction and signature workflows.
- A07 Authentication / API2: not found. Checked scoped identity, session changes and replay guards.
- A08 Data integrity: found F1 and F2 in printed records. No claim of a server write bypass.
- A09 Logging and alerting: not found in FE. No new text logging. AB8 server evidence belongs to BE.
- A10 Exceptional conditions: found F3–F5. Checked lost answers, refusals, paused and failed reads.
- API3 Object properties: not found. Checked shared DTOs and explicit PATCH body mapping.
- API4 Resource consumption: not found. Checked 2,000-character fields, bounded history and per-file upload handling.
- API9 Inventory: n/a. Server route inventory belongs to integration.
- API10 Third-party APIs: n/a. No new third-party API.

Limitations: Static read-only review at b3c233d8c. No tests, builds or browser checks ran in this review. team:whoami could not reach origin/main. PATCH implementation, server locking and final integrated gates remain outside this track.
