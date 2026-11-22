# DESIGN review r1 — warehouse access scope

- Reviewed commit: `37e565aca179cbc1e56d9a07a343d2028b09d07a`
- Reviewer: Codex CLI 0.170.0, `gpt-6-luna`, effort `high`, `codex exec -s read-only`
- Author: Claude Code (`claude:fable`)
- Reviewer choice: roster answer of this run (`start-feature` step 4)

## Reply

Verdict: REVISE  
Summary: [Certain] Desain menetapkan row scope dan mengunci race delete/save. Risiko tetap terbuka pada dependency RBAC yang dapat memberi akses semua Warehouse, serta cakupan delegation dan test wildcard.

Findings:
- id: F1
  severity: high
  rule: module-documentation §Rules 2
  path: docs/modules/warehouse/access-scope/ui.md:106
  evidence: UI menyatakan scoped key menggantikan prerequisite `warehouse:read`. Namun dependency map mewajibkan `warehouse:read` untuk `warehouse:create`, `warehouse:update`, `warehouse:delete`, dan `warehouse:restore` (`packages/shared/src/rbac/permission-dependencies.ts:89-92`); RBAC BR3 otomatis menambahkan prerequisite (`docs/modules/rbac/README.md:55`). Role yang memilih `warehouse:update` bersama satu scoped key berisiko mendapat `warehouse:read` dan akses semua Warehouse.
  fix: Catat dependency map dan resolver editor sebagai bagian terdampak. Tetapkan aturan substitusi scoped key untuk prerequisite, lalu tambahkan AC yang memastikan editor tidak menambahkan akses global.
- id: F2
  severity: medium
  rule: module-documentation §Rules 2
  path: docs/modules/warehouse/access-scope/flow.md:67
  evidence: Flow mengizinkan pemegang `warehouse:read` mendelegasikan scoped key apa pun. Implementasi `assertPermissionsDelegable` hanya mengizinkan key yang aktor pegang persis (`apps/api/src/lib/rbac/role-assignment.ts:110-125`). RBAC docs hanya mencatat prerequisite yang tak dapat didelegasikan dan belum memuat pengecualian ini (`docs/modules/rbac/README.md:55-57`); AC16 tidak menyebut otoritas aktor (`README.md:154`).
  fix: Selaraskan aturan delegation di docs RBAC, tambahkan AC positif untuk aktor dengan `warehouse:read` dan AC negatif untuk aktor tanpa akses Warehouse, lalu catat helper delegation sebagai bagian terdampak.
- id: F3
  severity: medium
  rule: module-documentation §Rules 6
  path: docs/modules/warehouse/access-scope/README.md:169
  evidence: AB4 menggabungkan key untuk slug yang tidak ada dan wildcard `warehouse:read:*`, tetapi test hanya menunjuk AC15. AC15 menguji slug yang tidak ada (`README.md:153`), bukan penolakan wildcard.
  fix: Tambahkan AC atau test terpisah untuk wildcard dan pastikan wildcard tidak memberi akses.
- id: F4
  severity: low
  rule: module-documentation §Rules 2
  path: docs/modules/warehouse/access-scope/ui.md:79
  evidence: UI menyebut field `total_good`, `total_hold`, dan `total_reject`; API hanya menyebut “totals per condition” tanpa nama field (`api.md:36-39`). Nama field baris seperti `good_qty`, `hold_qty`, dan `updated_at` juga tidak tercantum di API.
  fix: Cantumkan nama field respons di API tanpa menyalin tipe atau bentuk Zod.
- id: F5
  severity: low
  rule: module-documentation §Rules 2
  path: docs/modules/warehouse/access-scope/api.md:19
  evidence: Endpoint `POST /api/app/warehouse` dan `DELETE /api/app/warehouse/clean` tidak punya consumer row di `ui.md` Elements. Tabel layar menyebut Tambah dan clean (`ui.md:30`), tetapi Elements hanya mencatat filter dan total (`ui.md:48-53`).
  fix: Tambahkan baris Elements untuk Tambah dan Kosongkan Sampah, masing-masing dengan endpoint dan permission.

Coverage: [Certain] Commit cocok dengan HEAD. Diperiksa README, UI, API, flow, ADR 0008, baris rencana RBAC, BR/AC RBAC, SOP decisions, discovery findings, serta sumber permission, auth, warehouse, stock, RBAC, Prisma, frontend, security checker, dan DS Screen Patterns. Ditinjau IDOR slug, route/sidebar gates, delegation, wildcard, delete/save race, dan stale token.
Limitations: Tidak menjalankan test, gate, browser, atau runtime check sesuai instruksi. Review statis dokumen dan kode pada commit tersebut.

## Dispositions (author, fixed in `39775aad8`)

- F1: accepted. README BR14 with AC23 and AC24, the dependency map and its resolver listed under
  Codebase findings → Affected, `ui.md` Prerequisite row, `api.md` Contract changes.
- F2: accepted. README BR15 with AC25–AC27, the delegation helper listed as affected,
  `flow.md` → Delegation of Warehouse keys, `docs/modules/rbac/README.md` BR7.
- F3: accepted. AC21 (wildcard and empty slug refused on save) and AC22 (a literal wildcard key
  grants nothing); AB4 names both.
- F4: accepted. `api.md` lists the response field names.
- F5: accepted. `ui.md` Elements rows for "Tambah Gudang" and "Kosongkan Sampah".
- Author change in the same commit, not from a finding: the route guard is an option of
  `requirePerm`, so BSEC001 does not change (ADR 0008 decision 5, README SOP S01).

Rules touched: no Ready rule (BR1–BR13) changed. BR14 and BR15 are new and came from design
assumptions; the start bundle shows them.

Candidate lesson: a design that adds a second kind of permission key must list the dependency
map, the delegation helper, and a wildcard case before the first review round.
