# Plan: sidebar regroup by workflow

Date: 2026-10-26 · Branch: `feature/sidebar-regroup` (flow §2.0) · Tier: Standard (one track,
`fe` only; it changes the navigation of every feature and the grouping needed a user decision)
Modules: none. The sidebar lives in `apps/web/src/components/layout/`, outside a feature folder.

## Change brief

Regroup the sidebar so that each group names one workflow step and holds only that step's menus.
Today the group labels "Core", "System", and "Personal" do not describe their content, master
data is spread over four groups, and some menus sit four levels deep. URLs, routes, permission
keys, and the item titles stay the same (one exception: A1). Only the group a menu belongs to,
the group order, and the branch nesting change.

Non-goals: new routes or URL changes, permission changes, the profile dropdown in `sidebar.tsx`
(its "Pengaturan" link to `/settings` keeps its label), item title translations, dark mode, the
Artifact menu guide (outside the repo; update it after the merge).

User decisions (2026-10-26):
- D1 **Approach: group by workflow.** Groups follow the flow Forecast → Purchase → QC →
  stock → outlet. The user rejected department groups and a master-versus-transaction split.
- D2 **Group labels, in this order:** (no label) Dashboard · `Data master` · `PPIC` ·
  `Purchasing` · `QC Incoming` · `Inventory` · `Outlet and Sales` · `Personal` ·
  `Administrasi`. The user chose the names. The groups "Core", "System", and "Pengaturan" go
  away.
- D3 **`Data master` sits at the top**, right after Dashboard. This keeps the intent of commit
  `71df5f2b` (FG and RM master lists near the top).
- D4 **Akun Saya stays in the sidebar** under `Personal`. Superseded on 2026-10-27 by N7 (user decision).
- D5 Inline run, roster in `## Execution Context`. No GitHub tracking.

Assumptions (the user confirms them with the plan approval):
- A1 The PPIC branch "Forecast" becomes "Forecast FG", because PPIC › Forecast › Forecast
  repeats one name. Its children keep their titles.
- A2 The Issuance child "Channel" moves to `Data master` as "Channel Issuance". A bare
  "Channel" next to Gudang and Suppliers does not say what it is. Reverted by N8 (user 2026-10-27).
- A3 `Personal` keeps its place right before `Administrasi`, as today. Void since N7 removed the group.

Design note — the new tree (titles as shown in the UI; `›` = branch):

| Group | Items |
|---|---|
| (none) | Dashboard |
| Data master | Daftar Produk · Daftar RM · Gudang · Daftar Outlet · Suppliers › General, Fragrance · Satuan UOM · Jenis Biaya PO · Kurs Valuta |
| PPIC | Forecast FG (A1) › Forecast, Forecast Others, Resep (BOM) · Forecast RM / Rekomendasi › Master RM, FFO, FP Import, FP Local, Kertas Tester · Pengaturan Forecast |
| Purchasing | Approval PO · Purchase Draft › Fragrance, Import, Local · Purchase Order › Fragrance, Import, Local · Draft Logs · Panduan Purchase |
| QC Incoming | Incoming · Goods Issue & Pinjaman · Penyerahan RM |
| Inventory | Produk Jadi (FG) › Stok FG, Summary Stok FG, Import Stok FG · Bahan Baku (RM) › Stok RM, Summary Stok RM, Import Stok RM · Issuance › Finished Good, Raw Material, Channel (N8) |
| Outlet and Sales | Stok Outlet · Sales › Sales Outlet, Safety Stock Sales, Upload Sales · Barang Datang › Barang Datang (BARDAT), Upload BARDAT |
| Personal | Removed by N7: Profil Saya and Daftar Alamat are in the profile menu (`account-menu-items.tsx`) |
| Administrasi | Manajemen User · Struktur Organisasi · Integrasi API · Log Aktivitas |

Every item keeps its `url`, `perm`, `allOf`, `match`, `icon`, and `rmPlanningGroup`. Every
branch keeps its current `perm` list (N1). The deepest path drops from four levels
(Purchasing › Purchase › Purchase Draft › Fragrance) to two below a group label.

Codebase findings (`docs/conventions/discovery.md` §5):
- Exists: the static tree `SIDEBAR_GROUPS` (`apps/web/src/components/layout/sidebar.config.ts:71`),
  the permission filter `filterSidebarItems` / `filterSidebarGroups` (`:748`), the dynamic
  "Rekomendasi" title (`:771`), and the active-path rules `isPathActive` + `BLOCKED_SUBMODULES`
  (`:661`). The renderer `sidebar-nav.tsx` draws any group, branch, and label from the config;
  it has no group names in code (`sidebar-nav.tsx:232-236`).
- Exists: a group without `label` is valid (`SidebarGroupConfig.label?`, `sidebar.config.ts`),
  so Dashboard needs no heading.
- Affected: placement assertions in `apps/web/src/test/layout/sidebar.permissions.test.ts`:
  group order and Core/Inventory/PPIC contents (`:75-123`), the "Toko / Outlet" branch and its
  Sales/Barang Datang sub-branches (`:195-273`), the Issuance and Channel tests (`:406-466`),
  "Jenis Biaya PO under Purchasing → Purchase" (`:540-549`), and "Toko / Outlet group for a
  stock-only user" (`:559-565`); `apps/web/src/test/layout/sidebar-nav.test.tsx:53-82` (the
  `Forecast` button and the collapsed `Inventory` flyout trigger). `layout.test.ts`,
  `sidebar.active-path.test.ts`, and `master-unit/rbac.test.ts` assert paths and permissions
  only; they stay valid. `settings/index.tsx` imports only `SYSTEM_ADMIN_PERMS`.
- Not found: a written reason for the current placement (commit `71df5f2b` has no body), a
  sidebar rule in `docs/DESIGN.md` beyond colors and breakpoints, and any doc under
  `docs/modules/` that names a sidebar path.
- Practice: use specific, familiar labels and avoid abstract groupings; avoid multilevel
  cascading menus (NN/g, Menu Design Checklist, https://www.nngroup.com/articles/menu-design/).
  Categories that are specific and do not overlap are the easiest to understand; validate with
  tree testing (NN/g, Flat vs. Deep Website Hierarchies,
  https://www.nngroup.com/articles/flat-vs-deep-hierarchy/). ERP suites group menus by
  business process (Oracle EBS menu structure, practitioner article,
  https://www.cleverence.com/amp/articles/oracle-documentation/introduction-to-menu-items-oracle-help-center-3841/).
- Recommendation: change only the config tree and its tests; keep every leaf object as is, so
  the permission filter and the active-path rules need no change.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | ui | `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/test/layout/sidebar.permissions.test.ts`, `apps/web/src/test/layout/sidebar-nav.test.tsx` | `frontend-ui`, `frontend-auth`, `frontend-testing` | FS01, FQ04, FQ05, FU01 | Placement tests for the D2 order, the design-note tree, and A1–A2 fail first: `bun run --cwd apps/web test:logic src/test/layout`. Then green, plus `bun run --cwd apps/web test:ui src/test/layout/sidebar-nav.test.tsx`, `bun run --cwd apps/web typecheck`. Every existing permission assertion keeps its intent (N2). A new check: an `inventory:fg-stock:write`-only user sees the same items as before the regroup (no Inventory group; N1). `visual:` sidebar expanded, collapsed, and mobile sheet, for a super-admin and for an `inventory:fg-stock:read`-only user (browser check only after the user says yes) | – |
| T2 | docs | docs | `docs/DESIGN.md` (Layout section), `docs/design.rules.json`, `.agents/skills/frontend-ui/SKILL.md` (App shell line on `sidebar.config.ts`) | `frontend-ui` | – | `DS-L06` states the grouping rule (N3) in both `DESIGN.md` and `design.rules.json` (`"enforcement": "review"`); the JSON parses; `bun run --cwd apps/web check:arch` passes (it loads the rules file); the skill line cites `DS-L06`; runs before the CODE review | T1 |
| T3 | docs | docs | `docs/testing/sidebar-regroup-fe-uit.md` | `frontend-testing` | FQ06 | Every case cites an existing test name or a ledger `verify` row; browser status matches the `verify | browser` row; added after the CODE review (N5) | T1, T2 |
| T4 | fe | ui | `apps/web/src/components/layout/account-menu-items.tsx` (new), `sidebar.tsx`, `topbar.tsx`, `sidebar.config.ts`, `apps/web/src/test/layout/account-menu-items.test.tsx` (new), `apps/web/src/test/layout/sidebar.permissions.test.ts` | `frontend-ui`, `frontend-auth`, `frontend-testing` | FS01, FQ02, FQ04, FT06, FU01 | New tests fail first: `bun run --cwd apps/web test:logic src/test/layout`, `bun run --cwd apps/web test:ui src/test/layout`; then green plus `typecheck`; `visual:` both profile menus and the sidebar without Personal (N7) | T1–T3 |
| T5 | docs | docs | `docs/DESIGN.md` (DS-L06), `docs/design.rules.json`, `docs/testing/sidebar-regroup-fe-uit.md` | `frontend-ui` | – | DS-L06 names the profile menu and no Personal group; the JSON parses; UIT cases SBR-01, SBR-09, SBR-15–SBR-17 match the tests and the ledger (N7) | T4 |

Notes (only decisions a skill template cannot show):
- N1: Every branch keeps its current `perm` list unchanged; the regroup normalizes no branch
  predicate. Example: the FG branch keeps `inventory:fg:read` / `inventory:fg-stock:read`
  (`sidebar.config.ts:196`), so an `inventory:fg-stock:write`-only user still sees no FG
  branch, as today. The only edit: the Issuance branch drops
  `inventory:issuance-channel:manage`, because Channel Issuance leaves it (A2). N8 reverts this edit. The removed
  "Inventory" wrapper branch and the "Toko / Outlet" wrapper branch take their `perm` lists with
  them; each moved child keeps its own key. The divider labels "Monitoring" and "BAHAN BAKU"
  inside the FG and RM branches go away: each branch has three links and its title already
  names the content. Commented-out entries move with their section and stay commented.
- N2: Tests that assert a placement the user changed get new assertions for the new placement.
  Tests that assert a permission (who sees what) keep their checks; only the group or branch
  path in them changes. No test is skipped or deleted to get green (FQ05).
- N3: `docs/DESIGN.md` gets a short "Sidebar grouping" rule: groups follow the workflow order
  of D2; master data goes to `Data master`; at most two levels below a group label; a new menu
  joins the group of its workflow step. This keeps the next menu from landing in a catch-all
  group.
- N4 (plan change, user 2026-10-26, before T2): `docs/DESIGN.md` → Change Process requires a
  new rule to get a new `DS-xxx` id, the same entry in `docs/design.rules.json`, and an aligned
  `frontend-ui` skill. T2 therefore adds `DS-L06` to both files and one reference line to
  `.agents/skills/frontend-ui/SKILL.md`. The whole-branch CODE review covers the skill edit.
- N5 (plan change, user 2026-10-27, after CODE review r4): `branch-finish` §3 needs a UIT document for a change with UI
  scope. T3 writes `docs/testing/sidebar-regroup-fe-uit.md` from the browser check and the existing tests. A fix-only
  CODE review round 5 covers it.
- N6 (plan change, user 2026-10-27): the icon commit `7acd22ee` from `feature/sidebar-icons` (session "Ikon sidebar
  berbeda per menu", Fast tier, own evidence `docs/reviews/2026-10-27-sidebar-icons-fe-security.md`) is merged into this
  branch by fast-forward. User rule: only icons and grouping differ from `main`; no menu is lost and no menu permission
  changes. The CODE review approval at `832bca71` does not cover `7acd22ee`.
  Exception (user 2026-10-27, CODE review r6 F1): the titles "Channel Issuance" (A2) and "Forecast FG" (A1) stay,
  although they are neither icons nor grouping. No further review round (user decision). N8 ends the A2 part.
- N7 (plan change, user 2026-10-27, after the A1/A2 exception): the `Personal` group goes away. Profil Saya and Daftar
  Alamat move to one shared profile menu component, used by the sidebar footer and the topbar avatar; Pengaturan stays
  gated on `SYSTEM_ADMIN_PERMS`. `/me` and `/me/address` keep no permission gate, as before. No icon changes beyond
  dropping the Akun Saya branch. A new CODE review round is needed for T4 and T5.
- N8 (plan change, user 2026-10-27, after CODE review r7): Channel goes back to Inventory › Issuance with the title
  "Channel". Reason: only FG and RM issuance use the channel data, in `inventory/issuance/` of both apps. The Issuance
  branch gets its `main` perm list again, with `inventory:issuance-channel:manage`. The branch and its children then
  equal `main` except the icon, and the A2 title exception ends. "Forecast FG" (A1) stays. This matches DS-L06:
  `Data master` holds reference lists shared across workflows. Jenis Biaya PO is outside N8 and stays in `Data master`.
  CODE review round 8 covers N8 (user decision).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| fe | Claude Code (`claude-opus-5-5`), this session | `feature/sidebar-regroup` in `.claude/worktrees/project-onboarding-exploration-699fe6` | `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/components/layout/{account-menu-items,sidebar,topbar}.tsx` (N7), `apps/web/src/test/layout/` | `apps/api/`, `packages/`, `apps/web/src/features/`, `apps/web/src/app/` |
| docs | plan owner (this session) | `feature/sidebar-regroup`, after T1 | `docs/DESIGN.md`, `docs/design.rules.json`, `.agents/skills/frontend-ui/SKILL.md` (N4), `docs/testing/sidebar-regroup-fe-uit.md` (N5), this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `2` (Step-by-step; user 2026-10-26, plan approved with A1–A3)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: Claude Code (`claude-opus-5-5`), this session
- Doc reviewer: Codex CLI `gpt-6.1-sol`, effort high
- Main executor (contract + be): `n/a` (no contract or backend track)
- Parallel executors: `none`; fe = Claude Code (`claude-opus-5-5`), this session
- Code reviewer: Codex CLI `gpt-6-luna`, effort medium (whole branch)
- Review cap: PLAN 2, whole-branch CODE 2
- Finish: stop before push
- GitHub tracking: `no`
- Team mode: `solo`
- Contract SHA: `n/a` (no contract lock)
- Fork SHA: `n/a` (one worktree)
- Base commit: `a5f3cd07` (last commit before the approval record)
- Environment per track: fe = Vitest only (`test:logic`, `test:ui`); no Postgres, no Redis, no API port

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-PLAN-r1 | plan | codex:gpt-6.1-sol (high) | `a3867b3a` | `codex exec -s read-only` on the plan | REVISE, 2 medium open | `docs/reviews/2026-10-26-sidebar-regroup-plan-r1.md`: F1 rejected with evidence, F2 accepted and fixed in `3d6efdbb`. No lesson |
| review-PLAN-r2 | plan | codex:gpt-6.1-sol (high) | `3d6efdbb` | `codex exec -s read-only` on the r1 fix diff | APPROVED, 0 open | `docs/reviews/2026-10-26-sidebar-regroup-plan-r2.md`. No lesson |
| verify | baseline | claude:claude-opus-5-5 | `b2c3e388` → `b2c3e388` | `bun run --cwd apps/api build`; `bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui src/test/layout/sidebar-nav.test.tsx` | 0; 0; 0 | gate: conventions 0 error 1 warn (F003, `anchor-group-form-dialog.tsx`, pre-existing), arch 4 files 9 tests, tsc clean, logic 251 files 1822 tests passed; UI 1 file 8 tests passed. Bun 1.4.0 on PATH, pin 1.3.14: `bun run check:bun` exit 1 (environment, not the change); no lesson |
| task | T1 | claude:claude-opus-5-5 | `b2c3e388` → `f35d6385` | RED: `bun run --cwd apps/web test:logic src/test/layout src/test/master-unit/rbac.test.ts`; `bun run --cwd apps/web test:ui src/test/layout/sidebar-nav.test.tsx`. GREEN: same two, then `bun run --cwd apps/web typecheck` | RED 1, 1; GREEN 0, 0, 0 | RED: 18 logic tests failed with AssertionError (old group order), 6 UI tests failed (no "Forecast FG" / "Produk Jadi (FG)" trigger). GREEN: 4 files 60 tests, 1 file 8 tests, tsc clean. Browser verification: skipped — not requested yet. Lesson: L008 recurred (block splice by line range without an exact-match assert; boundaries checked by grep afterwards), no new lesson |
| task | T2 plan change (N4) | claude:claude-opus-5-5 | `da9fcfdb` → `3fbdb093` | – | – | N4: T2 `Files` add `docs/design.rules.json` and `.agents/skills/frontend-ui/SKILL.md` (user decision 2026-10-26, `DESIGN.md` Change Process). The PLAN review approval (`3d6efdbb`) predates N4; the whole-branch CODE review covers it |
| task | T2 | claude:claude-opus-5-5 | `3fbdb093` → `62a1acf0` | JSON parse of `docs/design.rules.json`; path check; `bun run --cwd apps/web check:arch` | 0; 0; 0 | 31 rules, `DS-L06` once, no duplicate ids; both cited paths exist; arch 4 files 9 tests passed. No lesson |
| security | fe | claude:claude-opus-5-5 | `62a1acf0` → `d29120fd` | `frontend-security-review` checklist on `a5f3cd07..62a1acf0`; leaf and effective-gate comparison scripts (`/tmp/sidebar-regroup/compare/`); `bun run check:security` | 0 | `docs/reviews/2026-10-26-sidebar-regroup-fe-security.md`: 1 low finding (Satuan UOM now visible with `master:unit:read` alone; matches route guard and backend), accepted by the author pending the user's go-ahead; `security-quality: PASS`. No lesson |
| security | F1 fix | claude:claude-opus-5-5 | `56c8a491` → `dbe11c9d` | `bun run --cwd apps/web test:logic src/test/layout src/test/master-unit/rbac.test.ts` (with a temporary `allOf` break, then reverted) | 1, then 0 | User accepted F1 (2026-10-26). Pinning test failed on the break (`expected [ 'Kurs Valuta' ] to deeply equal [ 'Satuan UOM', 'Kurs Valuta' ]`), then 4 files 61 tests passed. No lesson |
| review-CODE-r1 | branch | codex:gpt-6-luna (medium) | `b3726b20` | `codex exec -s read-only` on `a5f3cd07..b3726b20` | APPROVED, 0 open | no open finding; `docs/reviews/2026-10-26-sidebar-regroup-code-branch-r1.md`. No lesson |
| verify | dev env probe | claude:claude-opus-5-5 | `fb00b61f` | `curl -X POST http://127.0.0.1:3000/api/auth/refresh`; `curl -X POST 'http://[::1]:3000/api/auth/refresh'`; `curl -X POST http://localhost:3021/api/auth/refresh` (twice) and `http://localhost:3001/api/auth/refresh`; `lsof -iTCP:3000 -iTCP:3001 -sTCP:LISTEN`; `grep ^CORS_ORIGINS` in the API `.env` of the `docs/purchase-guide-flow` worktree | 000 (no connection); 401; 404, 404; 404 | 2026-10-27, during the browser check: the API listened on `[::1]:3000` only (bun) and refused `127.0.0.1:3000`; both web dev servers answered `/api/*` with the app's 404 HTML page (`<!DOCTYPE html>…data-tsd-source="/src/app/__root.tsx…`), so the Vite proxy did not serve it; login on :3021 showed "Auth request gagal (500)"; `CORS_ORIGINS=http://localhost:3101` (read again later, same value). `VITE_API_URL` during the failed login on :3021: empty (`apps/web/.env` created from `.env.example` with `VITE_API_URL=`). `apps/web/src/lib/ssr.ts:17,22`: empty means same-origin `/api` (the Vite proxy); unset means `http://localhost:3000`. The :3001 worktree had no `apps/web/.env`. The curl probes call `/api` on the web origin directly, so they test the proxy whatever `VITE_API_URL` is. The servers were stopped afterwards, so the probe cannot be rerun on this head. Lesson L053 |
| verify | browser | claude:claude-opus-5-5 | `fb00b61f` | in-app browser; web `localhost:3101` from this worktree (`VITE_API_URL=http://localhost:3000`); API `:3000` from the `docs/purchase-guide-flow` worktree (backend same as `main`) | pass | Routes: `/purchase/draft/local`, `/outlet/sales`. Account: the existing Developer (System) session in the pane (super-admin). Viewports: 1024x1150 (`lg`, expanded and collapsed), 375x812 (mobile sheet). States: full tree in DS-L06 order with "Rekomendasi" (FG forecast active); active path opens Purchase Draft › Local and Sales › Sales Outlet; collapsed flyout Produk Jadi (FG) lists 3 links and closes with Escape. Limited-user case not run in the browser (it would sign out the existing session); the logic tests cover it. Evidence: screenshots in the session, not saved. Observation: the collapsed rail shows repeated icons (TrendingUp, Boxes, TruckElectric). Lesson L053 (dev proxy 404) |
| review-CODE-r2 | branch | codex:gpt-6-luna (medium) | `8123c00a` | `codex exec -s read-only` on `b3726b20..8123c00a` (scope-limited) | REVISE, 1 medium open | `docs/reviews/2026-10-26-sidebar-regroup-code-branch-r2.md`: F1 medium (L053 evidence not recorded), F2 low (Stage names). Standard cap reached; stops for the user |
| review-CODE-r3 | branch | codex:gpt-6-luna (medium) | `218bf0d8` | `codex exec -s read-only` on `8123c00a..218bf0d8` (fix-only; extra round by user decision 2026-10-27) | REVISE, 1 medium open | `docs/reviews/2026-10-26-sidebar-regroup-code-branch-r3.md`: F1 medium (probe row lacks the `VITE_API_URL` value), F2 closed |
| review-CODE-r4 | branch | codex:gpt-6-luna (medium) | `84116956` | `codex exec -s read-only` on `218bf0d8..84116956` (fix-only; second extra round by user decision 2026-10-27) | APPROVED, 0 open | `docs/reviews/2026-10-26-sidebar-regroup-code-branch-r4.md`. No lesson |
| task | T3 | claude:claude-opus-5-5 | `02df9816` → `dd2b4794` | script: every quoted test name in `docs/testing/sidebar-regroup-fe-uit.md` is searched in the three layout test files | 0 | 16 cited test names, 0 missing. Browser statuses copied from the `verify | browser` row. No lesson |
| review-CODE-r5 | branch | codex:gpt-6-luna (medium) | `832bca71` | `codex exec -s read-only` on `84116956..832bca71` (fix-only; third extra round by user decision 2026-10-27) | APPROVED, 0 open | `docs/reviews/2026-10-26-sidebar-regroup-code-branch-r5.md`. No lesson |
| task | N6 merge | claude:claude-opus-5-5 | `b4414d2c` → `7acd22ee` | `git merge --ff-only refs/heads/feature/sidebar-icons` | 0 | Fast-forward; the icon commit changes 9 `icon` values in `sidebar.config.ts`, adds the test "gives every top-level item its own icon for the collapsed rail", and its evidence file. No lesson |
| verify | N6 menus and gates | claude:claude-opus-5-5 | `7acd22ee` | three-way comparison of `SIDEBAR_GROUPS` with stubbed imports (`origin/main`, `b4414d2c`, `7acd22ee`; script `/tmp/sidebar-regroup/final-compare/compare.ts`) | 0 | Menus 52 in `main` and 52 in the head, none missing, none new; `perm`, `allOf`, `match` identical for 52 of 52; one title changed (`/inventory/issuance/channels`: Channel → Channel Issuance, A2); effective gate different for 1 (`/master/unit`, security F1, accepted 2026-10-26); `b4414d2c` → `7acd22ee`: 0 non-icon differences, 9 icon changes. No lesson |
| verify | N6 gate | claude:claude-opus-5-5 | `7acd22ee` | `bun run --cwd apps/web check` (heap 8192); `test:logic`; `test:ui`; `verify-greps.ts`; route tree status; `bun run check:security`; `bun scripts/check-parity.ts --strict`; `bun run check:bun`; `check-commit-msg.ts --range origin/main..HEAD` | 0 | conventions 0 error 1 warn (pre-existing F003); arch 9 tests; tsc clean; logic 251 files 1829 tests; UI 163 files 1198 tests; greps no hit (536 lines); route tree clean; security PASS (19 files); parity 0 error; Bun 1.3.14; 24 subjects ok. No lesson |
| review-CODE-r6 | branch | codex:gpt-6-luna (medium) | `d7fba91e` | `codex exec -s read-only` on `832bca71..d7fba91e` (extra round by user decision 2026-10-27) | REVISE, 1 medium open | `docs/reviews/2026-10-26-sidebar-regroup-code-branch-r6.md`: F1 medium (title Channel → Channel Issuance breaks the icons-and-grouping-only rule); pending user decision |
| review-CODE-r6 | branch | claude:claude-opus-5-5 | `a76e01f3` | – | accepted, 0 open | User decision 2026-10-27: keep A1 and A2 titles as an exception; r6 F1 closed without another round (`docs/reviews/2026-10-26-sidebar-regroup-code-branch-r6.md`). POLICY item 3 fails without a later APPROVED round. No lesson |
| task | T4 | claude:claude-opus-5-5 | `e31483b8` → `acf061a9` | RED: `bun run --cwd apps/web test:logic src/test/layout src/test/master-unit/rbac.test.ts`; `bun run --cwd apps/web test:ui src/test/layout/account-menu-items.test.tsx`. GREEN: same, `test:ui src/test/layout`, `typecheck` | RED 1, 1; GREEN 0 | RED: 4 logic tests failed (Personal group still present), the UI test failed on the missing `account-menu-items` import. GREEN: 63 logic, 10 UI layout tests, tsc clean. No lesson |
| task | T5 | claude:claude-opus-5-5 | `acf061a9` → `bfcb41b9` | JSON parse of `docs/design.rules.json`; script: quoted test names of the UIT document searched in the four layout test files | 0 | 31 rules; 20 cited test names, 0 missing. No lesson |
| security | N7 | claude:claude-opus-5-5 | `bfcb41b9` | `frontend-security-review` checklist on the N7 diff; grep of added lines; `bun run check:security` | 0 | No finding: `/me` and `/me/address` are self-service (S01); Pengaturan stays on `SYSTEM_ADMIN_PERMS` like the `/settings` guard; `security-quality: PASS (24 changed files)`; evidence `docs/reviews/2026-10-26-sidebar-regroup-fe-security.md`. No lesson |
| verify | N7 gate | claude:claude-opus-5-5 | `bfcb41b9` | `bun run --cwd apps/web check` (heap 8192); `test:logic`; `test:ui`; `verify-greps.ts`; route tree status; `check-parity.ts --strict`; `check-commit-msg.ts --range origin/main..HEAD`; menu comparison script vs `origin/main` | 0 | conventions 0 error 1 warn (pre-existing F003); arch 9; tsc clean; logic 251 files 1830 tests; UI 164 files 1198+2=1200 tests; greps no hit (639 lines); route tree clean; parity 0 error; 29 subjects ok; menus: 50 of 52 stay with identical gates, `/me` and `/me/address` moved to the profile menu. No lesson |
| verify | N7 browser | claude:claude-opus-5-5 | `bfcb41b9` | in-app browser, web `localhost:3101` (this worktree, `VITE_API_URL=http://localhost:3100`), API `:3100` of the main checkout; seeded test account `kepala-purchasing@flamboyan.local`; viewport 1024x760 | pass | Sidebar shows no Personal group; the sidebar footer menu and the topbar avatar menu both list Profil Saya, Daftar Alamat, Keluar Sistem (no Pengaturan for this role); Daftar Alamat opens `/me/address` with `GET /api/app/me/addresses` 200. The 401s in the console are refresh calls before the sign-in. Screenshots in the session, not committed. No lesson |
| review-CODE-r7 | branch | codex:gpt-6-luna (medium) | `f67fcab8` | `codex exec -s read-only` on `d7fba91e..f67fcab8` (extra round by user decision 2026-10-27) | APPROVED, 0 open | `docs/reviews/2026-10-26-sidebar-regroup-code-branch-r7.md`. No lesson |
| task | N8 | claude:claude-opus-5-5 | `86f4e460` → `2a9500dd` | RED and GREEN: `bun run --cwd apps/web test:logic src/test/layout/sidebar.permissions.test.ts`; GREEN also `test:logic src/test/layout`, `test:ui src/test/layout`, `typecheck` | RED 1; GREEN 0 | RED: 4 tests failed (Data master still lists Channel Issuance; no Channel in Issuance). GREEN: logic 3 files 61 tests, UI 2 files 10 tests, tsc clean. No lesson |
| verify | N8 menus and gates | claude:claude-opus-5-5 | `2a9500dd` | menu comparison with stubbed imports (`origin/main`, `86f4e460`, `2a9500dd`; `/tmp/sidebar-regroup/n8-compare/compare.ts`, `issuance-check.ts`) | 0 | Menus 52 in `main`, 50 in the head (`/me`, `/me/address` in the profile menu); `perm`, `allOf`, `match` identical for 50 of 50; titles changed 0; effective gate different for 1 (`/master/unit`, F1, accepted); Issuance branch and children equal `main` without icons. No lesson |
| security | N8 | claude:claude-opus-5-5 | `2a9500dd` | `frontend-security-review` checklist on `86f4e460..2a9500dd`; grep of added lines; `bun run check:security` | 0 | No finding: Channel leaf, route guard, and backend `requirePerm` use `inventory:issuance-channel:manage`; `security-quality: PASS (25 changed files, 1 security scope(s))`; evidence `docs/reviews/2026-10-26-sidebar-regroup-fe-security.md` (N8 re-review). No lesson |
| verify | N8 browser | claude:claude-opus-5-5 | `2a9500dd` | in-app browser, web `localhost:3101` (this worktree, `VITE_API_URL=http://localhost:3100`), API `:3100` of the main checkout; Developer (System) session; viewport 1024x2700; all 10 branches open | pass | Inventory › Issuance lists Finished Good, Raw Material, Channel; Data master has no Channel; 49 sidebar links (Master RM hidden while FG Forecast is active). Screenshots stay out of the repo. No lesson |
| review-CODE-r8 | branch | codex:gpt-6-luna (medium) | `9da34045` | `codex exec -s read-only` on `86f4e460..9da34045` (extra round by user decision 2026-10-27) | REVISE, 1 medium open | `docs/reviews/2026-10-26-sidebar-regroup-code-branch-r8.md`: F1 medium (SBR-18 cites a super-admin browser pass for a channel-manage-only case); fixed by user decision, fix-only r9. Lesson L054 |
| verify | N8 gate | claude:claude-opus-5-5 | `2a9500dd` | `bun run --cwd apps/web check` (heap 8192); `test:logic`; `test:ui`; `verify-greps.ts`; route tree status; `check-parity.ts --strict`; `check:bun` | 0 | conventions 0 error 1 warn (pre-existing F003 in `anchor-group-form-dialog.tsx`); arch 4 files 9 tests; tsc clean; logic 251 files 1830 tests; UI 164 files 1200 tests; greps no hit (638 added lines); route tree clean; parity 0 error 0 warn; Bun 1.3.14. Build, contract, and audit skipped: no route, `packages/shared`, or dependency change. No lesson |
| review-CODE-r9 | branch | codex:gpt-6-luna (medium) | `075c3c8e` | `codex exec -s read-only` on `9da34045..075c3c8e` (fix-only, user decision 2026-10-27) | APPROVED, 0 high or medium open | `docs/reviews/2026-10-26-sidebar-regroup-code-branch-r9.md`: r8 F1 closed; F1 low (L054 title over five words) left open to keep the approved head. No lesson |
