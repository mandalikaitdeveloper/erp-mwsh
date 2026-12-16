# CODE review round 1: quality decision and Penyerahan, frontend

Reviewer: Codex CLI, `gpt-6.1-sol`, effort high, read-only, one new session per slice.
Reviewed commit: `781ff5cab`. Base: `c89c4302f` (the merge of the quantity plan).
Plan: `docs/plans/2026-12-16-qc-lot-quality-release.md`.

| Slice | Content | Verdict | Findings |
|---|---|---|---|
| fe1 | State and rules of the decision form | REVISE | fe1-1 to fe1-3 |
| fe2 | Decision dialog, HOLD, Unggah BA, Foto cacat | REVISE | fe2-1 to fe2-8 |
| fe3 | Incoming page, documents menu, history | REVISE | fe3-1 to fe3-3 |
| fe4 | Prints and attachments | REVISE | fe4-1 |
| fe5 | Penyerahan | REVISE | fe5-1 to fe5-10 |
| fe6 | Goods Issue, PO reject follow-up | REVISE | fe6-1 to fe6-3 |
| fe7 | Tests of Penyerahan | REVISE | fe7-1, fe7-2 |
| fe8 | Tests of the decision form, HOLD, and BA | REVISE | fe8-1, fe8-2 |
| fe9 | Tests of the Incoming page, route tree | APPROVED | none |

The author checked each finding against the code before the fix. All are accepted; fe5-3 is accepted in part.

## A save without an answer (FS10, FS12, FQ08, DS-M07)

Findings: fe2-1, fe4-1, fe5-1 (high), fe5-2 (high), fe5-6, fe6-1, fe7-1, fe8-1, fe8-2.

- `useQCCommand` holds one attempt in a component that stays mounted: key, payload, files, version, and session identity.
  Batalkan Penyerahan, Unggah BA, Pengeluaran, and Pengembalian use it. Serahkan uses the same hook now.
- `VALIDATION_ERROR` left the list of refusals that the server gives only after its replay check.
- The table test `use.qc-commands.test.tsx` runs the FQ08 cases for four commands. The BA upload has its own cases.
- **fe3-1 (medium):** an uncertain count, decision, BA upload, or Goods Issue stops every other write of the Incoming.
- **fe5-3 (medium), in part:** Serahkan opens the detail page, and that page reads the document again and shows its own error.
  So there is no second message for it. The other commands follow the refresh and show "Muat Ulang".
- Not changed: settlement and reversal of a Goods Issue, and the delete of an attachment. They stay in `docs/DESIGN.md` → Known Deviations.

## Other findings with a changed behavior

- **fe1-1 (medium):** a number outside the contract gives a message at its field. Before, the form failed to render.
- **fe2-2 (medium), fe6-2:** a photo whose download fails shows "Foto gagal dimuat" and "Coba Lagi" asks for a new link.
- **fe2-3 (medium), fe6-3:** the photo, BA, and label dialogs give the focus back to their opener.
- **fe3-2 (medium):** the label dialog ends when the lot is no longer RELEASE.
- **fe5-4 (medium), fe7-2:** the refresh after a refusal reads all chosen lots in one request (`lots`).
- **fe2-4, fe2-5, fe2-6, fe3-3, fe5-8, fe5-9:** one column on a phone, 44 px targets, tooltips on icon buttons, "Keluarkan".

## Findings without a changed behavior

- **fe1-2, fe5-7:** the formatters moved to `qc-format.ts`.
- **fe1-3, fe2-8:** no effect copies a derived value.
- **fe5-5 (medium):** each form line derives from the shared line schema. The form keeps the name `lines`: its quantity is text.
- **fe2-7, fe5-10:** named prop types in the files of this plan, and aliases between features.
