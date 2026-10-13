# Amend canonical form controls

Base: `c43ee36d`. The user's remaining concern was the field-level form
components, rather than only the drawer's layout and decorative primitives.

## Field mapping

| Fields | Canonical component |
| --- | --- |
| Reason | TextareaForm |
| Delivery date | InputForm type=date |
| Currency | SelectForm |
| Item price with currency suffix | InputForm |
| Master-price checkbox | FormField + FormItem + FormControl + FormLabel + Checkbox |
| Charge label and value | InputForm |
| Charge type | SelectForm |
| Payment amount and due date | InputForm |

All fields share the existing Form provider with typed AmendFormValues.
The financial state hook remains the authoritative calculation/payload source;
its currency resets and automatic remainder are reflected into form controls.
Reason is preserved during financial edits and cleared on opening/conflict reset.
Paid/automatic amounts remain read-only and paid dates remain disabled.
Shared form components were reused without modifying their global behavior.

## Fresh verification

- Existing affected UI regressions initially passed 46/46.
- Two additional interaction regressions cover currency round-trip price reset
  and reason preservation, charge-type/value binding and balanced payload terms.
- The new dropdown tests initially required a jsdom scrollIntoView mock, matching
  existing project test setup for cmdk/Radix controls.
- Review found current-type charge reselection erased its value. RED test
  reproduced expected 50 vs empty; a same-type guard fixes it. Switching type
  still clears the incompatible value.
- Final affected UI run: 3 files, 48 tests passed.
- Web check: conventions 0 errors/warnings, architecture 9/9, TypeScript exit 0.
- Dedicated palette gate: 2/2 passed.
- Production web build: exit 0.
- Diff whitespace: no issues.

Browser verification: skipped — user explicitly requested no Playwright.
No authenticated production mutation or rendered visual review is claimed.
TestSprite: skipped — not requested.
No backend/shared runtime contract or financial helper changes; previous logic
test evidence is retained, not reported as a fresh full-suite result.

## Independent code review

Fresh read-only Codex agent `review_amend_form_controls` inspected all six
code/test files and supporting canonical form components against the base.
Round 1: REVISE, medium charge reselection finding accepted and fixed with RED/GREEN evidence.
Round 2: APPROVED, no unresolved blockers. No browser/tests/writes by reviewer.
Review covers the inspected working-tree snapshot; no different-model-family
CLI review is claimed.
