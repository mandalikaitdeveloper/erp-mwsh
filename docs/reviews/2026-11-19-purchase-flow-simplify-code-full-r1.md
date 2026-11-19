# Purchase flow full code review (all slices), rounds 1–4

- Stage: CODE, full branch review requested by the user after the PR opened
- Reviewer: Codex CLI, `gpt-6-luna`, effort `high`, read-only sandbox (`codex exec -s read-only`)
- Reviewer choice: user, 2026-11-19: "Luna untuk semua". This breaks rule 0 for the Codex-built slices s01 and s02 (contract, migration), because Luna and the Codex contract executor are both GPT. Recorded as a user decision.
- Authors: Claude Sonnet (BE and FE tracks, T27–T29), Codex `gpt-6.2-sol` (T4 contract), Codex coordinator (T26, T17)
- Reviewed commit: `6f70f2ce9` · Base: `79c87c4f7` (merge base with origin/main)
- Slicing: 15 slices of at most 10 files; `apps/web/src/routeTree.gen.ts` excluded (generated)
- Prompts, diffs, and full outputs: `/tmp/purchase-flow-execute/full-review/s*.{prompt.md,diff,out.md}`
- Dispositions: coordinator Claude Opus, each checked against the code

## Verdicts

| Slice | Files | Verdict |
|---|---|---|
| s01-contract-db | 10 | APPROVED |
| s02-contract-schemas | 8 | APPROVED |
| s03-be-policy | 9 | REVISE |
| s04-be-candidates-po | 10 | REVISE |
| s05-misc-main-fixes | 9 | APPROVED |
| s06-web-routes | 10 | REVISE |
| s07-web-nav | 7 | APPROVED |
| s08-web-candidates | 10 | APPROVED |
| s09-web-wizard-core | 10 | REVISE |
| s10-web-wizard-parts | 9 | APPROVED |
| s11-web-wizard-tests | 9 | REVISE |
| s12-web-list | 10 | APPROVED |
| s13-web-detail | 10 | APPROVED |
| s14-web-policy-data | 10 | APPROVED |
| s15-web-policy-tests | 5 | APPROVED |

## Findings and dispositions

## S03-F1 (medium, S11/T08): submit idempotency_key optional
- Check: the wire schema requires a UUID (`packages/shared/src/purchase/approval/approval.schema.ts:16-20`). The route adds `.required({ idempotency_key: true })` (`apps/api/src/modules/application/purchase/po/approval/approval.route.ts:16,19`). Test `po.decision.routes.test.ts:122` "400 VALIDATION_ERROR without idempotency_key". The optional type in `decision-request.shared.ts` is internal and unreachable without a key.
- Disposition: rejected (false positive). The reviewer read the internal type, not the route validator.

## S04-F1 (medium, API4): supplier name search loads all matching supplier ids
- Check: `po.service.ts:467-468` resolves matching supplier ids, then binds them as one array; the PO page and count stay bounded. The same point is low note 1 of `docs/reviews/2026-11-19-purchase-flow-simplify-code-be-planner.md:18`, accepted then. The array size is bounded by the supplier master table, not by PO volume.
- Disposition: accepted as low (not medium). Follow-up candidate: push the supplier match into the scoped SQL.

## S06-F1 (medium, FS01): settings write control visible during bootstrap
- Check: the parent shell `beforeLoad` awaits `/me` and sets `currentUserAtom` (`apps/web/src/app/(application)/route.tsx:56-61`) before the child `beforeLoad` runs, so `requirePermission` sees the user and redirects one without `system:settings:manage`. The PUT is gated by `requirePerm` on the server (403 tests in `approval-policy.routes.test.ts`).
- Disposition: rejected as medium; residual low accepted: no component-level `<Can>` around Terapkan (UX only per AGENTS.md).

## S09-F1 (medium, DS-F05): wizard summary omits charge treatment, Non-PPN, no-additional-charges
- Check: `po-wizard-summary.tsx:95-99` lists only label and value per charge. The form holds `vat_exempt`, `no_additional_charges` (`po-editor.tsx:138-139`) and a `treatment` per charge (`po.schema.ts:362`). `ui.md:86` requires a read-only summary of the current form values; these change PPN and the supplier payable.
- Disposition: accepted. Fix: show treatment per charge and the two flags in the summary, with a UI test.

## S10-F1 (low, FT02/FD01): local SupplierOption type duplicates PurchaseOrderSupplierOption
- Check: `use-supplier-currency-sync.ts:13`.
- Disposition: accepted. Fix: reuse `PurchaseOrderSupplierOption`.

## S11-F1 (medium, FS10/FQ07): compare dialog test does not assert a new key after reopen
- Check: the test "one key per dialog open (Codex r1 B-F3, A-F3)" exists on origin/main (`rm-supplier-compare-dialog.test.tsx:324` there). The branch diff changes no idempotency line of `rm-supplier-compare-dialog.tsx`.
- Disposition: rejected for this branch (pre-existing coverage, key logic unchanged). Follow-up candidate: add a reopen-after-success case.

## S14-F1 (low, FS01/FS09): submit dialog confirms a cached revision after a failed refetch
- Check: `submit-dialog.tsx:51-55` waits on `isFetching` only. Scenario: cached revision R1, refetch fails, dialog confirms R1; the server answers a revision conflict, and the dialog's rejected-revision path reloads. No wrong write happens.
- Disposition: accepted as low. Fix: hold confirmation while the policy query is in error, and show the load failure.

## Live browser findings (Orca browser CLI, QA database `flamboyan_purchase_flow_qa`)

Run by a Claude Sonnet QA agent in Orca tab `4abaa41e-14cd-490f-bd82-19ac85445676`. Report: `/tmp/purchase-flow-execute/e2e/REPORT.md`. In scope: AC1–AC4, AC9–AC12, AC14, AC17–AC34 (QC-only AC5–AC8, AC13, AC15, AC16 out of scope). All passed; AC27 passed with defects.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| B1 | medium (env) | The local QA API ran without `PURCHASE_PO_APPROVAL_POLICY_WRITES_ENABLED`, so policy writes returned 503. | Not a code defect. The gate defaults off and `docs/modules/purchase/flow-simplify/api.md:52` documents the rollout. Rollout note in the PR. |
| B2 | low | A confirm click about 1.5 s after opening the submit dialog sent nothing. | Rejected: by design. The button is disabled and reads "Memuat pengaturan..." until the policy loads (`submit-dialog.tsx:181-182`). |
| B3 | medium | AC27: the wizard shows an inactive saved warehouse as a raw slug, says "wajib dipilih", and the field is not invalid. | Accepted. Fix in T30. |
| B4 | low | AC34: an empty reason shows the native English bubble. | Accepted. Fix in T30 (`noValidate`). |
| B5 | low | A fixture script created two drafts with one RM; a later merge failed "RM … sudah masuk PO aktif". | Rejected for this branch: the rule at `po.service.ts:1351` is unchanged; the script called the service directly. |
| B6 | low | The dev-only Devtools button overlaps wizard buttons on mobile. | Rejected: dev build only. |

## Round 2 (T30 delta `6f70f2ce9..018555870`)

- Reviewer: Codex CLI, `gpt-6-luna`, effort `high`, read-only. Output: `/tmp/purchase-flow-execute/full-review/review-r2.out.md`
- Verdict: `REVISE`. S09-F1, S10-F1, B4, and the first display of B3 are fixed.
- Coordinator browser recheck on `018555870` (Orca tab `f4d4b128-ce3d-47c1-af42-13660c2568b0`, 3331/3330, policy writes on): AC27 field shows "Gudang Sementara Uji (tidak aktif)", red border, `aria-invalid=true`, message "Gudang tujuan tidak aktif. Pilih gudang lain."; summary shows "Tanpa biaya tambahan" and "Non-PPN"; AC34 empty reason shows "Alasan perubahan wajib diisi", no native bubble, no PUT. Evidence: `/tmp/purchase-flow-execute/finish/browser/t30-*`.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| R2-F1 | medium | `submit-dialog.tsx:72` shows the action after a failed background refetch once a revision was confirmed. | Accepted. Fix in T30 round 2. |
| R2-F2 | medium | `po-destination.ts:39` labels an active FG warehouse that the pairing rule excludes as "(tidak aktif)". | Accepted. Fix in T30 round 2. |
| R2-F3 | medium | `po-editor.tsx:248` server error stays on the warehouse field after a new choice. | Accepted. Fix in T30 round 2. |

## Round 3 (delta `018555870..2c8f2e678`)

- Output: `/tmp/purchase-flow-execute/full-review/review-r3.out.md`. Verdict: `REVISE`. R2-F2 claim confirmed: the shared response `destination_warehouse` holds only `slug` and `name`.
- Coordinator gate on `2c8f2e678`: web gate 3,002 logic tests; `test:ui` 2,106; parity 0 error; `security-quality: PASS (176 changed files, 2 security scope(s))`.
- Coordinator browser recheck on `2c8f2e678` (tab `db2d8aa3-7fb1-4aa5-b44a-012c4a76eede`): the field shows "Gudang Sementara Uji (tidak tersedia)" with `aria-invalid=true`; choosing "Gudang RM Uji" clears the message and the invalid state; no write. The open dropdown shows "(Tidak Tersedia)" in title case (cosmetic).

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| R3-F1 | medium | `submit-dialog.tsx:72` shows the action during a retry of an errored policy query. | Accepted. Fix in T30 round 3. |
| R3-F2 | medium | `use-clear-warehouse-error.ts:9` does not restore the error when the rejected slug is chosen again. | Accepted. Fix in T30 round 3. |

## Round 4 (delta `2c8f2e678..c9c9901bc`)

- Output: `/tmp/purchase-flow-execute/full-review/review-r4.out.md`. Verdict: **`APPROVED`**. No finding. R3-F1 and R3-F2 are fixed.
- Coordinator gate on `c9c9901bc`: web gate 3,002 logic tests; `test:ui` 2,108; parity 0 error; `security-quality: PASS (176 changed files, 2 security scope(s))`.
- Coordinator browser recheck on `c9c9901bc` (tab `2a6e88c3-e326-4ad5-ba7a-8299c90063ba`): load shows the error; another warehouse clears it; the rejected warehouse again shows "Gudang tujuan tidak tersedia untuk PO ini. Pilih gudang lain." and `aria-invalid=true`; no write. Evidence: `/tmp/purchase-flow-execute/finish/browser/t30r3-*`.

## Accepted residual low notes

- S04-F1: supplier name search binds all matching supplier ids (bounded by the supplier master table).
- S06-F1: no component-level `<Can>` around Terapkan; the route guard and the server enforce access.
- The shared `EnhancedCreatableCombobox` capitalizes option labels, so the open list shows "(Tidak Tersedia)". Left unchanged to avoid a cross-module change.
- `po-editor.tsx` is 405 lines (advisory F003, limit 400).

## Follow-up candidates (outside this branch)

- S11-F1: add a reopen-after-success key test to the compare dialog.
- B5: the manual draft path can hold two drafts with one RM; a later merge then fails.

## Lessons

L195, L196, L197.
