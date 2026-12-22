# Backend security evidence — QC category scope keys (plan d, issue #1026, track be)

Skill: backend-security-review
Scope: apps/api (diff `ed3861075f..HEAD`: T7 `8486817402`, T8 `1bfaa8eb41`, T9 `16c0934244`, and the fixture edit of `purchase/po/reject-followup.fixture.ts`), plus the contract migration `20261222130100_qc_category_scope_keys`.
Findings: 2, both low and neither a security hole: F1 style slip (fixed), F2 pre-existing message detail (accepted as risk). No finding at S01, S05, S11, or S14 level. See "Findings" below.
Remediation: F1 fixed in `13f65e8942` (spacing only). F2 accepted as risk with the reason under F2; no code change.
Re-review: `bun run check:security -- --base ed3861075f --head HEAD` on `2894d0feba` → exit 1, `security-quality: FAIL (0 finding(s), 1 evidence error(s))`, error `Evidence must contain exact Status: PASS`. The only error was the open status line: the scan found no source finding. After the F1 fix (`13f65e8942`) and the F2 disposition, `Status: PASS` was set and the scan ran again; on `f5d828384b` it exits 0 with `security-quality: PASS (43 changed files, 1 security scope(s))`.
Status: PASS

## Backend Security Review — QC category scope keys (plan d, track be)

Routes reviewed: 0 new or changed route registrations (`git diff ed3861075f..HEAD -- '*.route.ts'` is empty). The change is which permission key
`assertQcCategory`, `readableQcCategories`, and `readsEveryQcCategory` of `qc/internal/qc.shared.ts` read. Every QC route that checks a PO category
(incoming read, receive, count, counts and corrections, cancel, supplier batches, internal batch suggestion, decisions, sampling plans, defect photos,
final decisions, attachments, Goods Issue, Penyerahan) still calls the same helper; only the key behind it changed.

### Findings

Section result: F1 fixed, F2 accepted (risk).

1. **F1 — `apps/api/src/modules/application/qc/internal/qc.shared.ts` `readsEveryQcCategory =(categories …` has no space before `(`; the fixtures
   `incoming/incoming.fixture.ts` and `issue/issue.item.fixture.ts` have `localRead,PERMISSIONS` (no space after the comma) (style, not a rule ID).**
   Risk: none at runtime. A formatter or a reviewer flags it. Fix: add the missing space in the three places. No behavior change.
2. **F2 — a 403 names the missing key, so a user without the key learns the category of a slug (S03, S05; pre-existing).**
   `assertQcCategory` throws `Permission required: qc:category:<c>:read` after the row is loaded, so a token with `qc:incoming:read` can tell
   "slug exists, category c" from "slug does not exist" (404). Before this change the message named the Purchase key and had the same effect.
   Risk: a low information leak of the category and existence of a QC document slug. Slugs are random and not guessable. Fix (optional, own
   decision): answer `404 QC_DOCUMENT_NOT_FOUND` for the read action when the QC key is missing, or keep the message and record the leak as accepted.
   The change does not worsen it.
   Disposition: accepted as risk, no code change. `docs/modules/qc/category-scope/api.md` and the AC rows name 403 for a foreign category, and the
   plan does not change that contract. Slugs are random. The leak is the same as before this track.
   F1 disposition: accepted and fixed in `13f65e8942` (spacing only, no behavior change).

### Authorization (S01, S05) — what was checked

- Every QC category check reads the QC key: `qc.shared.ts` `CATEGORY_PERMISSIONS[c].read` is `qc:category:<c>:read` for the three categories.
  A grep of `modules/application/qc` for `PERMISSIONS.purchase` and `purchase:po` finds only `quantity-difference-notification.shared.ts`
  (the recipients, BR9, unchanged) and the receive and reverse keys in `CATEGORY_PERMISSIONS`. No other QC file holds a Purchase read key.
- Receive, count, cancel, counts corrections, supplier batches, and the internal batch suggestion call `assertQcCategory(..., "receive")`: the QC key
  and `purchase:po:<c>:receive` are both required (the loop over `[keys.read, keys[action]]`). A RECEIVE correction calls it with `"reverse"`: the QC key and
  `purchase:po:<c>:reverse`. T8 AC8 covers a missing QC key and a missing receive key (both 403).
- The Penyerahan warehouse-receiver bypass (`penyerahan.service.ts:288-300`) and the recipients are unchanged (BR9). The Penyerahan reverse path
  keeps the category check it had (`assertLotCategories` with the read action); the diff does not change its action. This is an observation, not a new finding.
- IDOR across categories: detail (`incoming.service.ts:124`), files (`attachment.service.ts:121`, every supplier behind the owner), sampling plans and
  defect photos (`incoming.decision.service.ts:124,151,168`), decisions (`incoming-lock.shared.ts:76`, `incoming.decision.service.ts:200`), Goods Issue
  (`issue.service.ts:287,328,371,409`), Penyerahan (`penyerahan.service.ts:300,427,560`), and the lists (`incoming.service.ts:77`, `issue.service.ts:339`,
  `penyerahan.service.ts:143,309`) all go through the QC key. T8 AC5, AC6, AC7, AB1 prove detail, file, Goods Issue, and list for a foreign category.
- Replay after key loss: `incoming-lock.shared.ts:119` (`loadReplay`) calls `assertQcCategory(access.actor, …, access.action)` before it returns the stored
  result; the issue replay (`issue.service.ts` `loadReplay`) does the same with `assertLotCategories`. T8 AB4 proves 403 for a replay after the key loss
  and 200 for the same actor that still holds the key. One effect only (one decision row).
- AB2/AC3: `GET /purchase/po/:slug` stays 403 for a QC-only token (Purchase route unchanged, BR8; T8 AC3 and AB2). The body holds no `unit_price`.
- Data shown to a QC-only reader: the QC detail returns `po.slug`, `po.po_number`, `po.category`, `po.status`, `po.version`, and the supplier
  `slug`, `code`, `name` (`packages/shared/src/qc/incoming/incoming.schema.ts:659-666`). No price, no total, no payment field is in the QC schema
  (`grep price packages/shared/src/qc` finds nothing). The PO number and supplier name are accepted by design (README BR6, plan risk R1).
- The migration (`20261222130100_qc_category_scope_keys`): read it for the grant; the plan accepts risk R1 and this review does not reopen it.
  Checked only the mechanics: a data-only `UPDATE "roles"` with `array_append`; each statement is guarded by `NOT (<key> = ANY(permissions))`, so a second
  run changes nothing; it removes no key; it adds a key only to a role that holds `purchase:po:<c>:read` and at least one `qc:` key. Net access is
  unchanged for such a role: before, the QC read needed `purchase:po:<c>:read`, which the role already holds. Roles are the only table with keys
  (`schema.prisma:249`). T9 proves roles A, B, C of AC9 and a second run.

### Coverage (owasp.md)

- Idempotency: not found — the diff adds no write path. The replay check on the QC key is covered (AB4); every mutating QC service keeps its `idempotency_key` and request hash.
- Race conditions: not found — no lock order, transaction, or conditional write changed. The category check still runs after `lockPurchaseOrder` as before.
- N+1: not found — the list helpers filter by `supplierCategoryWhere(categories)` in one query as before; no `await` in a loop was added.
- A01 Access control / API1 / API5: found F2 (low, pre-existing 403 detail). The key choice is correct on every path listed above.
- A02 Misconfiguration / API8: n/a — no config, CORS, header, or env change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token or secret handling changed.
- A05 Injection: not found — the migration SQL has fixed literals; no raw query was added to the services.
- A06 Insecure design / API6: not found — the grant by migration (R1) is accepted in the plan; the server still computes every status and quantity.
- A07 Authentication / API2: n/a — no auth flow changed.
- A08 Data integrity: not found — no posted-record path changed; the migration adds keys and removes none.
- A09 Logging and alerting: not found — no log line added or changed.
- A10 Exceptional conditions: found F2 (error message detail). No Prisma text, path, or stack reaches a response.
- API3 / API4 / API7 / API9 / API10: n/a — no response field, list bound, outbound call, route inventory, or third-party response changed.

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| QC incoming detail, list, files | n/a | n/a | ok (AC5: Purchase key only → 403) | ok (AB1: foreign category 403, not in the list) | n/a | n/a | n/a |
| POST /qc/incoming/:slug/decisions | ok (no new body field) | ok (AB4: replay after key loss 403) | ok (no QC key → 403) | ok (AC7, AB1) | n/a | n/a | n/a |
| POST /qc/incoming/:slug/receive | ok | ok (key kept) | ok (AC8: no QC key or no receive key → 403) | ok | n/a | n/a | n/a |
| GET /purchase/po/:slug | n/a | n/a | ok (AC3, AB2: QC-only → 403) | n/a | n/a | n/a | n/a |

### ✅ Checked, no issue

- Authorization: no route registration changed; every key swap checked above with a T8 case.
- SQL and N+1: no raw SQL added to the services; the migration SQL is data-only with fixed literals.
- Fraud and integrity: no stock, money, or status path changed; the replay path re-checks the key.
- Test hygiene: new tests use `is_system: false` tokens with exactly the keys of the case; the fixture edit adds the QC key to `DECIDER` and `QC_ONLY` only, as decided.
