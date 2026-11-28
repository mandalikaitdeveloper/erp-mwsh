# Frontend security evidence — warehouse ux-flow slice 1 (fe checkpoint)

Skill: frontend-security-review
Scope: apps/web
Findings:
1. F1, Low, `apps/web/src/features/warehouse/components/warehouse-info-section.tsx:70`. The row "Diperbarui oleh" shows `updated_by`. The backend stores the actor email in this field (`apps/api/src/modules/application/warehouse/warehouse.service.ts:254`, `:430`, `:572`, `:589`). Every user with `warehouse:read` sees it. The row existed before range f46cf7c17..f9480d5cc. [Kemungkinan Besar]
2. F2, Low, `apps/web/src/features/warehouse/components/warehouse-network-section.tsx:31`. The gate for "Ubah Outlet yang Disuplai" requires `warehouse:read`, `warehouse:update`, and `outlet:update`. It does not require `outlet:read`. The option read `GET /outlet` needs `outlet:read` (`docs/modules/warehouse/ux-flow/ui.md:198`, `:205`). A user with `outlet:update` and no `outlet:read` sees a button whose dialog always fails with "Outlet gagal dimuat". The backend PUT does not need `outlet:read` (`docs/modules/warehouse/ux-flow/api.md:31`), so no access is granted. [Kemungkinan Besar]
   **Fix (accepted):** commit `0509f2620`. `canEditOutlets` now also requires `outlet:read`. The Ubah button is hidden without it. Test: AC13 "Ubah of Outlet yang Disuplai is hidden without outlet:read" (RED, then GREEN). Open item: the permission cell of `ui.md:200` still lacks `outlet:read`. The docs are outside this continuation's scope.
3. F3, Low, `apps/web/src/features/warehouse/outlet-supply/components/outlet-supply-dialog.tsx:53-54`. The dialog shows the backend text of `WAREHOUSE_OUTLET_SUPPLY_INVALID` at the field. The planned message names Outlets and counts (`api.md:80`). If Outlet reads are scoped per actor, the message can name an Outlet the actor cannot read. Scoping of Outlet reads was not verified. [Menebak]

Remediation:
- F1: Decision needed by the owner. Option (a): the backend returns a display name in `updated_by`. This changes `packages/shared` and the backend, so it needs the contract lock (ARC). Option (b): the owner accepts the email display. The FE cannot fix F1 alone.
- F2: Add `PERMISSIONS.outlet.read` to the `hasAll` list of `canEditOutlets` at `warehouse-network-section.tsx:31`. Add `outlet:read` to the permission cell of the "Ubah Outlet yang Disuplai" row in `ui.md:200`, so the document and the gate match. The backend stays unchanged.
- F3: Verify after the backend merge that the message names only Outlets the actor may read. If not, the backend returns a generic text with the count of Outlets. The FE stays unchanged.

Re-review: HEAD `fed63f909` (Re-review 3, see the end). Re-review 2 (Outlet scope change, `ea382e29d`) is recorded below. Re-review 1 (`0509f2620`, fix commit, reviewed in the continuation launch). Result: F2 fixed and verified. F1 rejected (pre-existing, outside scope). F3 open, re-check after the be merge; no change now. Checks run in the first launch (before the fix):
- `git diff --stat f46cf7c17..f9480d5cc -- apps/web`: 29 files, 1149 insertions, 300 deletions.
- `git diff --name-only` over `package.json`, `apps/web/package.json`, and `bun.lock` against `origin/main...HEAD`: no output. `bun run check:audit` was not run because no dependency changed.
- Grep over the scope diff for `dangerouslySetInnerHTML`, `innerHTML`, `localStorage`, `sessionStorage`, `window.location`, `href=`, `target=`, `eval`, `new Function`, `stack`, `console.`, `VITE_`, `import.meta`: matches only in router and query imports and in test mocks. No match in production source.
- Grep of `apps/api/src` for `outlet-supplies`: no match. The backend route `PUT /:slug/outlet-supplies` is not on this branch. Its checks are open (see Verify after merge below).
- Read of the backend `requirePerm` lines in `apps/api/src/modules/application/warehouse/warehouse.route.ts` and `stock-opname/tolerance/tolerance.route.ts:13` against the FE gates: match for every key listed under "Checked".

Verify after merge (open, not findings):
- `PUT /:slug/outlet-supplies` has `requirePerm` for `warehouse:read`, `warehouse:update`, and `outlet:update`. Each missing key returns 403. The body limit is 500 slugs and rejects duplicates.
- `supplies_to_warehouse_slugs` is checked on the backend against STANDARD, the same type, and not trashed (`warehouse.service.ts:266`). The FE filter is UX only.
- Outlet names in error text follow F3.

Checked, no issue:
- Authorization: Ubah Data Gudang, Gudang yang Dipasok, and Outlet yang Disuplai each have the same key set in the FE and on the route. Row Hapus and detail Hapus match `read` + `delete` (`warehouse.route.ts:24-26`, `:75-76`). Pulihkan matches `read` + `restore` (`:29-31`). Tambah matches `read` + `create` (`:53-54`). Ubah Data Gudang and Gudang yang Dipasok match `read` + `update` (`:60-62`). Toleransi SO matches `warehouse:opname:tolerance` (`tolerance.route.ts:13`). The list route guard uses `requirePermission` with `WAREHOUSE_READ_BASE`.
- Client trust: no owner, status, or total goes to the API. The Data Gudang body uses the RequestWarehouseSchema fields only. The schema test confirms it has no `opname_tolerance_pct`. The supply body has `supplies_to_warehouse_slugs` only. The outlet body has `outlet_slugs` only. The column "Transfer aktif" depends on the presence of the field in the data. The server omits the field without `warehouse:transfer:read`, so this is display only.
- XSS: no HTML injection sink in the diff. Names render as React text. Links use the router `Link` with slug params. There is no external `href`.
- Redirects: the only navigation is to the constant `/warehouse`.
- Tokens and storage: no Web Storage or new `VITE_*` value in the diff.
- Error leakage: the 500 handler returns the text "Internal Server Error" (`apps/api/src/middleware/error.handler.ts:62-63`). Dialog fallbacks use generic Indonesian text. No stack is rendered.
- Idempotency: the outlet and supply PUT bodies replace the full set. Their schemas have no `idempotency_key`, so FS10 does not apply. Double submit is blocked while pending. A replay of the same body gives the same result.
- URLs: no personal data in a path or search param. Search text is the existing filter.
- Option reads: `GET /outlet` uses `take: 500`, which equals the backend maximum (`packages/shared/src/outlet/outlet.schema.ts:62`). Completeness is not a security issue.
- Cache on logout: `apps/web/src/features/auth/use.auth.ts` clears the query cache. [Kemungkinan Besar]. The new Outlet option cache uses the same client.

Checks after the F2 fix (`0509f2620`):
- `bun run --cwd apps/web gate`: exit 0, 454 files and 4039 tests passed.
- `bun run --cwd apps/web test:ui src/test/warehouse`: exit 0, 228 tests passed.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0, no hit.
- `bun run check:parity`: exit 0. One warning: `features/warehouse/outlet-supply` has no BE module on this branch (the BE route is not merged yet, see Verify after merge).

Status: PASS

## Re-review 2 (Outlet scope change)

Scope: `git diff 7cff58d56..ea382e29d -- apps/web`. Files: `features/outlet/components/outlet-form-dialog.tsx`, `features/outlet/components/detail.tsx`, `features/outlet/components/outlet-supply-readonly.tsx`, `features/outlet/outlet.schema.ts`, `features/warehouse/outlet-supply/components/outlet-supply-dialog.tsx`.

**Findings (re-review 2):**

1. F4, Low, `apps/web/src/features/outlet/components/index.tsx:89` and `apps/web/src/features/outlet/use.outlet.ts:52`. The Tambah Outlet button needs `outlet:create` only. The form loads FG options through `GET /warehouse` (`warehouse.queries.ts` `fgOptions`), which needs `warehouse:read`. A user with `outlet:create` and no `warehouse:read` sees the form, gets "Gagal memuat daftar warehouse FG", and cannot save. No access is granted. [Pasti] for the FE gate.
   Fix (proposed in Re-review 2, applied in `fed63f909`, see Re-review 3): gate the Tambah button with `outlet:create` and `warehouse:read` (`hasAll`), and add `warehouse:read` to the AC30 permission cell in `docs/modules/warehouse/ux-flow/ui.md`. The backend stays unchanged.

Open from Re-review 1, unchanged:

- F1 (Low, `warehouse-info-section.tsx:70`, `updated_by` shows the actor email). Outside this scope. Owner decision.
- F3 (Low, `outlet-supply-dialog.tsx`, the 400 text names Outlets). The dialog now needs `outlet:read`. Closed in Re-review 3.

**Checked, no new issue:**

- Authorization: Tambah Outlet has `outlet:create` (`index.tsx:89`). Ubah Outlet has `outlet:update` (`index.tsx:26`). The Outlet list route has `outlet:read`. The gate for "Ubah Outlet yang Disuplai" is unchanged: `warehouse:read`, `warehouse:update`, `outlet:update`, `outlet:read` (`warehouse-network-section.tsx:31`, F2 fix). The Detail Gudang link in the Outlet detail and the Ubah dialog needs `warehouse:read` only (`outlet-supply-readonly.tsx`). Without it the name shows as plain text.
- Client trust, create: `OutletCreateFormSchema` omits `supply_warehouse_slugs` and sends `primary_warehouse_slug` only (`outlet.schema.ts`).
- Client trust, update: `UpdateOutletSchema` omits both supplier fields. Zod strips `primary_warehouse_slug` from the body (`outlet-form-dialog.test.tsx:148-158`).
- Client trust, supply dialog: `primary_outlet_slugs` comes only from selected rows. The BR25 watch clears marks of removed Outlets (`outlet-supply-dialog.tsx`). The server still checks the subset (422, `api.md`).
- Idempotency: these schemas have no `idempotency_key` (FS10 not applicable). Submit is blocked while the mutation is pending.
- XSS: Outlet and Warehouse names render as React text. `git grep` over the changed folders finds no `dangerouslySetInnerHTML`, `innerHTML`, `href=`, or `target=` in the diff.
- Error leakage: the dialogs show `ApiClientError.message` or a generic Indonesian text. No stack is rendered.
- Storage, env, redirects: no Web Storage, `VITE_*`, or new redirect in the diff.

**Commands and results (run in this launch):**

- `bun run --cwd apps/web test:logic src/test/outlet`: exit 0 (22 files, 100 tests).
- `bun run --cwd apps/web test:ui src/test/outlet`: exit 0 (4 files, 14 tests).
- `bun run --cwd apps/web test:ui src/test/warehouse/outlet-supply/`: exit 0 (1 file, 6 tests).
- `bun run --cwd apps/web typecheck`: exit 0.
- `git grep` for the sinks above over `ea382e29d` changed folders: no match in the diff.

Status: PASS applies because no open high or medium finding remains. F4 is Low and is recorded above. Fixes for F4 are proposed, not applied, per this launch.

## Re-review 3 (F4 remediation, F3 closure)

Re-review: HEAD `fed63f909`. Code commit: `fed63f909` (`fix(outlet): gate Tambah Outlet on a Warehouse read key and undo Jadikan utama`).

**F4 Remediation (Low, fixed in `fed63f909`):**
- `apps/web/src/features/outlet/components/index.tsx`: "Tambah Outlet" needs `outlet:create` and a Warehouse read key. The key is `warehouse:read` or a `warehouse:read:<slug>` key (`warehouseScopeOf`).
- RED: `apps/web/src/test/outlet/components/outlet-list.test.tsx`, "is hidden with outlet:create alone". The button showed before the fix.
- GREEN: four cases pass. Hidden with `outlet:create` alone. Shown with `warehouse:read`. Shown with one `warehouse:read:<slug>` key. Hidden with `warehouse:read` alone.
- Open, outside this track: `docs/modules/warehouse/ux-flow/ui.md` AC30 permission cell still lacks `warehouse:read`.

**Review point, undo of Jadikan utama (fixed in `fed63f909`):**
- A second click on "Akan jadi utama" clears the mark. Its accessible name is "Batalkan Jadikan utama <Outlet>".
- RED: the new UI test failed, because the marked row had no button. GREEN after the fix. The test checks that Simpan sends `primary_outlet_slugs: []`.

**Review point FT05 (fixed in `fed63f909`):**
- The `form.watch` subscription inside `useEffect` is replaced by an effect on the watched Outlet selection.
- A derived value alone cannot keep BR25. A re-added Outlet would show its old mark again. `MultiSelectForm` has no change callback, and it is outside this track's scope.
- The existing removal test stays green.

**F3 closed (Low):** [Kemungkinan Besar]
- The dialog shows the backend 400 text at the field. The Outlet read routes check only the static key `outlet:read` (`apps/api/src/modules/application/outlet/outlet.route.ts:39`, `:59`). The outlet module has no per-actor filter.
- The disposition in `docs/reviews/2026-11-28-warehouse-ux-flow-slice-1-code-fe-r1.md` (fe-3 F2) rejects the same concern on this basis.
- Its cited sentence, `docs/product-context.md:98`, names the Outlet stock view. It does not state the rule for all Outlet reads, so the closure is not [Pasti].
- The backend 400 message text was not read in this track.

**Checks (run on the tree that became `fed63f909`):**
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0. 455 files, 4044 tests passed.
- `bun run --cwd apps/web test:ui src/test/outlet`: exit 0. 5 files, 18 tests passed.
- `bun run --cwd apps/web test:ui src/test/warehouse`: exit 0. 24 files, 232 tests passed.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0. No hit.
- `bun run check:parity`: exit 0. 0 error, 0 warn.

Status: PASS
