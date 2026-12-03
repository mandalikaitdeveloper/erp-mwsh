# Plan: Clarify the PO number edit form

Date: 2026-12-03 · Branch: `refactor/po-edit-fiori` · Tier: Fast · Job: refactor
Modules: [Purchase](../modules/purchase/po-number-format/README.md)

## Brief

- Goal: Help purchasing staff see each available numbering mode and understand the result before saving an amendment.
- Expected result: The date, numbering choice, manual sequence, and resulting number appear in task order.
- Non-goals: Changes to PO numbering rules, saved data, permissions, the amendment payload, or unrelated sections of the sheet.

## Design

- Keep the “Ubah PO” sheet and its footer actions. Place the controls in one column under “Tanggal dan Nomor PO”.
- Present every available numbering choice in a labeled radio group, as approved in the mockup.
- Offer “Pertahankan nomor” or “Buat nomor otomatis” first. Keep “Pakai format baru” conditional and show “Isi urutan manual” last.
- Label the manual field “Urutan PO”. Place the fixed prefix and the editable digits in one input group. Show the allowed range below it.
- Show “Nomor setelah disimpan” as a read-only preview below the controls. Leave it empty until a manual sequence is valid.
- Link each error to its field. Preserve keyboard access, disabled states, the date helper, and blocked-state notes.
- Keep the existing option rules in the [number format UI spec](../modules/purchase/po-number-format/ui.md#po-detail--sheet-ubah-po-section-tanggal-dan-nomor-po).
- Reuse `DatePickerForm`, `InputGroup`, and `Label`. Add the shadcn Radix `RadioGroup` under DS-N04.
- Coverage: unchanged date, changed date, legacy format, manual entry, validation, blocked edit, and pending save.

```wireframe
Tanggal dan Nomor PO
Tanggal PO | 21 Nov 2026
Penomoran PO
○ Pertahankan nomor
● Isi urutan manual
Urutan PO | POI20261121 [123]
Nomor setelah disimpan | POI20261121123
Batal @muted | Simpan Perubahan @primary
```

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | Form UI | `amend-po-number.tsx`, `amend-drawer.tsx` if needed for busy state, `radio-group.tsx`, web package and lockfile, `amend-po-number.test.tsx` | `sap-fiori`, `frontend-forms`, `frontend-ui`, `frontend-testing` | Run the focused amend UI suite. Check mode visibility, blocked and busy states, field errors, preview, and the submitted payload. | – |
| T2 | fe | FE | Documentation and verification | PO number format `ui.md`, frontend security evidence, this plan | `frontend-security-review`, `frontend-verify` | Update the UI spec. Run the web gate, UI suite, build, security check, and dependency audit. Check mobile and desktop in the browser after approval. | T1 |

## Execution Context

- Plan approved: user, 2026-12-03 (approved the interactive mockup and asked to continue)
- Execution mode: 1 (after the Plan stop)
- Transport: inline
- Main executor: Codex, current session (continued at the user's direction)
- Code reviewer: none
- Review cap: n/a
- Finish: stop before push
- Team mode: solo
- Positions: SA=solo; ARC=solo; BE=n/a; FE=solo; QA=n/a

## Record

Source: [SAP Fiori Radio Button](https://www.sap.com/design-system/fiori-design-web/v1-136/ui-elements/radio-button).

Codebase findings: `AmendDrawer` is the only production caller of `AmendPoNumber`. Text search verified the caller because CodeGraph was unavailable.

Baseline: The focused amend UI suite passed all 31 tests on `2e7f4cefd`.

Focused verification: The amend UI suite passed all 32 tests. It covers keyboard selection, preview, error correction, and request payloads.

Frontend gate: 10 architecture tests and 4,266 logic tests passed. Typecheck passed. Conventions reported one existing F005 warning in the integration client.

Frontend UI suite: 3,288 tests passed. The production build passed. The route tree stayed unchanged.

Presentation follow-up: The manual input border reached 3.31:1 on the card. The focused suite and build passed again. The full suites cover the prior implementation. The follow-up changes only styling and documentation.

Dependency audit: exit 1 on both branch and base. Both report the same three advisories in `cross-spawn`, `minimatch`, and `ws`.

Browser verification: 11 cases passed on the production build with simulated API responses. Chrome covered five widths from 320 to 1440 pixels.

Width follow-up: The three-digit input narrowed from 137px to 64px. The focused UI suite, production build, and all 11 browser cases passed again.

QA report: n/a for the Fast presentation change in solo mode.

Lessons: none. The audit findings also appear on the base revision.
