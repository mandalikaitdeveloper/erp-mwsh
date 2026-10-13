# Amend component reuse correction

Base: `a0831513`. Scope confirmed by user: Amend only.
The previous correction handled layout but left notices, labels, suffixes and
footer markup custom despite shared primitives being available.

## Complete component audit

| Area | Shared components used |
| --- | --- |
| Drawer shell/header/footer | Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter |
| Form and reason | Form, TextareaForm |
| Delivery/currency | Label, Input, Select and its trigger/content/items |
| Information, currency warning, form/term errors | Alert, AlertDescription |
| Prices and currency suffix | Card, Label, InputGroup, InputGroupInput, InputGroupAddon, InputGroupText |
| Master-price option | Checkbox, Label, Tooltip |
| Charges and empty state | Card, CardContent, Label, Input, Select, Button |
| Payment terms/status | Card, CardContent, Label, Input, Badge, Button |
| Before/after summary | Card, CardHeader, CardTitle, CardContent, InfoField |
| Concurrent-edit notice | Existing shared PoConflictNotice |

Every editable field now has an associated label. Price validation is connected
with aria-invalid/aria-describedby. Paid and automatically balanced nominal
amounts use read-only Inputs. Business state, calculations, API payload and
conflict handling remain unchanged. Date controls remain shared shadcn Inputs;
the design skill does not mandate switching them to calendar pickers.

The five presentation files contain no native input/button/select/textarea/label
elements or literal/named-palette colors; each is below 400 lines. The drawer
uses the semantic elevated shadow token; Cards remain flat. Card root padding
is explicitly zero so CardContent p-4 does not stack with the default py-5.
Mobile grids and
separate scrolling body/action footer are retained.

## Verification

- Affected actions/detail/summary component tests: 3 files, 46 tests passed.
- After summary InfoField refinement: summary regression 1/1 passed.
- Palette gate: 2/2 passed.
- Web check: conventions 0 errors/warnings, architecture 9/9 passed, tsc exit 0.
- Production web build: exit 0.
- git diff --check: exit 0.
- Unchanged logic scope retains the previous PO logic baseline of 207 tests;
  this correction does not claim a fresh logic or repository-wide test run.

Browser verification: skipped — user explicitly requested no Playwright.
No rendered visual or authenticated production write verification is claimed.
TestSprite: skipped — not requested.

## Independent review

Fresh read-only Codex reviewer inspected all five files and the supporting
Alert/Label/Badge/SheetFooter/InputGroup/Card/InfoField components.
Verdict: APPROVED. Findings: none. This is a source review of the working-tree
snapshot, not a different-model-family CLI or browser review.
