# CODE review branch r2 — warehouse access scope revision 2026-11-21

- Reviewed commit: `6b5d89622` (delta `958e55104..148bf6e4e`, the fe fix after the O7 baseline)
- Reviewer: Codex CLI 0.169.0, `gpt-6-luna`, effort `medium`, `codex exec -s read-only`, new session
- Builder: Claude Code (`claude:sonnet` worker)

## Reply

Verdict: REVISE  
Summary: [Certain] Delta melengkapi mock `usePermissions` dengan `hasAny` dan `hasAll` yang dipakai komponen, tanpa menghapus atau melemahkan assertion test. Namun, implementasi revisi di luar delta membuat editor otomatis menambahkan `warehouse:read` saat memilih hak master. Ini bertentangan dengan BR14 revisi dan membuat master dapat disimpan bersama cakupan semua gudang, padahal BR17 mensyaratkan editor menjaga aturan cakupan.

Findings:
- id: F1
  severity: high
  rule: BR14 revised, BR17
  path: apps/web/src/features/rbac/role/permission-selection.ts:64
  evidence: `selectWithPrerequisites` memakai `missingPrerequisites`, yang untuk `warehouse:update` tanpa `warehouse:read` mengembalikan `["warehouse:read"]`. Tes baris 93–96 mengunci perilaku itu: ketika `warehouse:read:gfg-sby` sudah dipilih, memilih master key menambahkan `warehouse:read`. Akibatnya panel menampilkan “Semua gudang”, dan backend menerima Role tersebut; pilihan “Gudang tertentu” dengan hak master berubah menjadi akses semua gudang, berlawanan dengan BR17.
  fix: Jangan otomatis menambahkan `warehouse:read` saat editor memilih master key. Pertahankan cakupan yang dipilih dan cegah kombinasi master dengan cakupan selain “Semua gudang”; uji bahwa jalur pemilihan key individual tidak mengubah cakupan menjadi semua.

Coverage: Dibaca AGENTS.md, CLAUDE.md, product context, dokumen modul warehouse dan RBAC, bagian revisi plan, serta diff Round 2. Dicocokkan kontrak shared, guard warehouse backend, penyimpanan Role, panel dan helper editor, komponen list/detail, serta tes terkait dengan matriks `ui.md`. Ditinjau rules backend/frontend, DESIGN.md, testing policy, dan checklist code review, security review, serta auth yang disebutkan.  
OWASP: Idempotency — n/a, tidak ada perubahan POST dokumen/stok/uang. Race — ditinjau; penguncian Role/Warehouse dan penyimpanan transaksional tetap sesuai skenario tambah Role-key berbarengan dengan soft-delete. N+1 — tidak ditemukan pola query per baris pada perubahan yang diperiksa. A01/API1/API5 — F1; guard master dan cakupan detail diperiksa. A02/API8 — n/a, konfigurasi tidak berubah. A03 — n/a, dependensi tidak berubah. A04/API2/A07 — n/a, kriptografi dan autentikasi tidak berubah. A05 — SQL parameterized/tagged; tidak ada injeksi yang ditemukan. A06/API6 — F1, alur pemberian akses master tidak sesuai BR17. A08 — mutasi Role tetap transaksional dan memakai activity log. A09 — logging perubahan tidak ditemukan. A10 — F1, perilaku editor memungkinkan cakupan berubah tanpa pilihan eksplisit. API3 — validasi request dan DTO diperiksa; tidak ditemukan masalah. API4 — n/a, tidak ada endpoint atau batas sumber daya baru. API7 — n/a, tidak ada URL pengguna yang diambil. API9 — n/a, tidak ada rute publik/integrasi baru. API10 — n/a, tidak ada konsumsi API pihak ketiga.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Perilaku UI dan API tidak diverifikasi saat runtime.
## Dispositions (orchestrator)

- Delta: the reviewer confirms the mock fix does not weaken the test. Accepted.
- F1 (high, outside delta): REJECTED with evidence.
  1. Not reachable from the UI. `apps/web/src/features/rbac/permission/permission-scopes.ts:59` puts every `warehouse:` key in one scope with `kind: "warehouse"`. `apps/web/src/features/rbac/role/components/permissions-dialog.tsx:125` renders that scope with `WarehouseAccessPanel`, not with `PermissionScopePanel`, so no master key has its own checkbox and `toggleKey` is never called with a master key from the dialog. The panel offers only the Cakupan radio group, the Warehouse checklist, and the Level radio group; "Kelola master" is disabled for "Gudang tertentu" (`warehouse-access-panel.tsx`, AC34). Live QA on `flamboyan_qa391` (2026-11-22): the Gudang panel snapshot has no master-key checkbox, and "Kelola master" is `disabled` after "Gudang tertentu" (evidence `/private/tmp/warehouse-access-scope/qa/bb-ac34-specific.png`).
  2. The pure-function behavior that `permission-selection.test.ts:93-97` locks is the documented BR14 revision, not a BR17 breach. BR17 (README) refuses a master key *without* `warehouse:read`; `selectWithPrerequisites` adds `warehouse:read` for a master key, which yields "Semua gudang" + "Kelola master", the only state BR17 allows. The panel then shows the Cakupan "Semua gudang" explicitly, so the scope change is visible before Simpan. `ui.md` → Role permission editor → Prerequisite row describes the same add for other modules' keys (AC24).
  3. Defense in depth stays: the save writes `normalizeWarehouseAccess(selected)` (`use.permission-editor.ts` save), and the backend refuses a master key without `warehouse:read` (BR17, `role.service.ts`, AC31; live QA 422).
  No code change. Round 3 sends this disposition on the same SHA.
