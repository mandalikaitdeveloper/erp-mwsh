# Stock opname — CODE review track fe r1

- Reviewed commit: `bc1c5c45831c569758c1a55d1dfc2c6a5efd4289` (`feature/stock-opname-gudang-fe`, fork `a8445ff8f`)
- Reviewer: Codex CLI 0.169.0, model `gpt-6-luna`, effort `high`, `codex exec -s read-only`, four slices in parallel
- Author: antigravity:gemini-4-neon-high worker (Orca)

## Slice W1

Verdict: REVISE  
Summary: **[Certain]** Lapisan rute dan sidebar memakai izin `warehouse:opname:read`, dan bukti security berstatus PASS. Tes service belum memeriksa jalur ketika API mengembalikan error.

Findings:
- id: F1
  severity: medium
  rule: FQ01, FD03
  path: apps/web/src/test/warehouse/stock-opname/stock-opname.service.test.ts:15
  evidence: Tes service memeriksa panggilan yang berhasil, tetapi tidak memeriksa error yang diteruskan oleh `apiFetch`. Contoh: respons 413 dari preview CSV harus tetap muncul sebagai `ApiClientError` bagi pemanggil.
  fix: Tambahkan tes yang membuat `apiFetch` menolak dengan `ApiClientError` dan memastikan `previewCounts` meneruskan error tersebut.

Coverage: `stock-opname.service.ts` 1–140; `stock-opname.queries.ts` 1–49; `use.stock-opname.ts` 1–537; `stock-opname.schema.ts` 1–142; `stock-opname.labels.ts` 1–33; `sidebar.config.ts` 1–150; `permission-scopes.ts` 1–134; route daftar 1–25; route detail 1–59; kontrak shared 1–253; `ui.md` 1–245; `api.md` permission dan endpoint; tes service 1–201; tes RBAC; diff tersimpan; bukti security 1–77.

Limitations: Implementasi `<Can>` pada komponen dan rute backend tidak ditinjau langsung karena di luar slice ini. Bukti security mencatat PASS; izin backend perlu dicocokkan lagi setelah merge BE.

## Slice W2

Verdict: REVISE  
Summary: **[Certain]** Ada temuan pada pembatasan kontrol, kehilangan hitungan yang belum disimpan, dan cakupan tes. Bukti tes menunjukkan alur idempotensi serta assertion panggilan layanan yang tepat.

Findings:
- id: F1
  severity: high
  rule: FS01
  path: apps/web/src/features/warehouse/stock-opname/components/detail/index.tsx:263
  evidence: Kontrol dibatasi lewat `permissions.has(...)` dan boolean yang diteruskan ke header, bukan `<Can perm={...}>` seperti diwajibkan checklist. Contohnya, tombol Batalkan dirender dari `canCancelStarted` di `header.tsx:143-148`.
  fix: Bungkus setiap kontrol tulis dengan `<Can>` berizin yang sesuai, sambil mempertahankan pemeriksaan aktor PJ dan approver.
- id: F2
  severity: medium
  rule: DS-M03
  path: apps/web/src/features/warehouse/stock-opname/components/detail/header.tsx:143
  evidence: Skenario: PJ mengubah hitungan, lalu memilih Batalkan. Tombol tetap aktif, dialog hanya menjelaskan dampak pembatalan pada saldo dan pembekuan (`note-dialog.tsx:156`), lalu sukses menghapus draft (`index.tsx:217-223`). Pengguna kehilangan hitungan tanpa peringatan.
  fix: Cegah pembatalan saat ada draft, atau jelaskan kehilangan hitungan yang belum disimpan sebelum pengguna mengonfirmasi.
- id: F3
  severity: high
  rule: FQ01
  path: apps/web/src/features/warehouse/stock-opname/components/detail/count-helpers.ts:6
  evidence: Tiga helper murni baru (`extractUncountedMessages`, `buildValidatedCountRows`, `mapCountRowServerErrors`) tidak memiliki tes yang ditemukan. `rg --files apps/web/src/test` tidak menemukan tes helper hitungan.
  fix: Tambahkan tes untuk detail error yang malformed, validasi baris campuran, serta pemetaan error server ke baris.
- id: F4
  severity: medium
  rule: FQ02
  path: apps/web/src/test/warehouse/stock-opname/upload-dialog.test.tsx:31
  evidence: Satu-satunya tes upload memverifikasi preview dan penerapan yang sukses. Jalur error 413 dan kegagalan preview atau penerapan pada `upload-dialog.tsx:45-73` tidak diuji.
  fix: Tambahkan tes komponen untuk error 413, error preview umum, dan kegagalan penerapan; mock hook batas bawah seperti pada tes saat ini.

Coverage: `index.tsx:1-399`; `header.tsx:1-300`; `dialogs.tsx:1-174`; `note-dialog.tsx:1-197`; `upload-dialog.tsx:1-209`; `item-table.tsx:1-241`; `item-columns.tsx:1-244`; `count-helpers.ts:1-78`; `summary-cards.tsx:1-94`; `decisions.tsx:1-65`.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Route backend tidak ditinjau dalam slice ini; pemeriksaan izin backend tetap perlu setelah integrasi BE.

## Slice W3

Verdict: REVISE  
Summary: **[Certain]** Daftar stock opname tidak menampilkan `accuracy_pct` seperti yang ditetapkan di `ui.md`. Penanganan error pada dialog plan dan toleransi juga belum memiliki tes error-path.

Findings:
- id: F1
  severity: medium
  rule: FU10
  path: apps/web/src/features/warehouse/stock-opname/components/list/columns.tsx:130
  evidence: Kolom menampilkan `tolerance_pct` (“Toleransi”), sedangkan `ui.md` menetapkan `accuracy_pct` setelah hitung selesai, atau “–” sebelum itu.
  fix: Tampilkan `accuracy_pct` dengan kondisi sesuai status hasil hitung; sesuaikan kolom “Toleransi” dengan spesifikasi daftar.
- id: F2
  severity: low
  rule: FQ01 / FF06
  path: apps/web/src/test/warehouse/stock-opname/use.stock-opname.test.tsx:242
  evidence: Tes toleransi hanya memeriksa invalidasi saat sukses. Belum ada tes saat API mengembalikan 422 atau error server untuk memastikan pesan field dan pesan server muncul sesuai penanganan di `tolerance-dialog.tsx:67-76`. Tes hook create yang gagal di baris 205–220 hanya memeriksa penggunaan ulang idempotency key.
  fix: Tambahkan tes error-path untuk submit toleransi dan plan, termasuk pemetaan 422 ke field serta tampilan error server.

Coverage: `columns.tsx` 1–151; `list/index.tsx` 1–183; `plan-dialog/index.tsx` 1–338; `tolerance-dialog.tsx` 1–~110; `warehouse/components/detail.tsx` 1–270; `stock-opname.service.test.ts` 1–184; `use.stock-opname.test.tsx` 1–~370.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memverifikasi `requirePerm` backend karena worktree ini hanya FE; lapisan route, `<Can>`, dan sidebar diperiksa dari diff tersimpan.

## Slice W4

Verdict: REVISE  
Summary: **[Certain]** Dua alur error penting belum diuji pada tes daftar dan unggah. Fixture CSV unggah juga tidak memuat kolom `item_id` yang disebutkan dalam target.

Findings:
- id: F1
  severity: medium
  rule: FQ02
  path: apps/web/src/test/warehouse/stock-opname/list.test.tsx:157
  evidence: Tidak ada tes yang mengaktifkan `queryResult.isError`; nilainya selalu `false` (baris 67, 147). Komponen menampilkan Alert dan tombol “Coba lagi” pada error daftar.
  fix: Tambahkan tes yang memicu error, memeriksa pesan error, lalu memastikan “Coba lagi” memanggil `refetch`.
- id: F2
  severity: medium
  rule: FQ02
  path: apps/web/src/test/warehouse/stock-opname/upload-dialog.test.tsx:31
  evidence: Tes hanya memakai `mockResolvedValueOnce` untuk preview dan penerapan. Tidak ada tes penolakan preview atau kegagalan penerapan, padahal komponen menangani error 413, error API, dan kegagalan penerapan.
  fix: Tambahkan tes untuk error preview, termasuk 413, dan error saat “Terapkan”; pastikan pesan tampil dan dialog tetap terbuka.
- id: F3
  severity: low
  rule: FQ02
  path: apps/web/src/test/warehouse/stock-opname/upload-dialog.test.tsx:58
  evidence: Fixture memakai header `code,name,entity_type,counted_qty`, tanpa `item_id`. Mock preview di baris 33 melewati parsing server, sehingga fixture ini tetap lolos walau formatnya tidak sesuai perubahan CSV pada target.
  fix: Perbarui fixture agar menyertakan kolom `item_id` sesuai template yang diunduh.

Coverage: `detail.test.tsx` 1–388; `list.test.tsx` 1–191; `plan-dialog.test.tsx` 1–257; `rbac.test.ts` 1–55; `upload-dialog.test.tsx` 1–82; `navigation-search.test.ts` 1–80; `sidebar.permissions.test.ts` 1–745; `permission-scopes.test.ts` 1–229; `permission-selection.test.ts` 1–334; `warehouse/components/detail.test.tsx` 1–221; `warehouse.schema.test.ts` 1–115.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Backend tidak diperiksa di worktree FE.

## Dispositions

- W1 F1 (medium): accepted. Add a service test where `apiFetch` rejects with `ApiClientError` (413 on preview) and the error reaches the caller (FD03).
- W2 F1 (high → medium): accepted, severity lowered. Gating exists through `permissions.has()` plus the actor checks, a pattern other features use (forecast, safety-stock), and the backend `requirePerm` is the boundary. FS01 (`frontend-dev-flow/references/rules.md:120`) still requires `<Can perm>` around write controls: wrap each header write control in `<Can perm={...}>` and keep the PJ and approver conditions inside.
- W2 F2 (medium): accepted. Batalkan with unsaved counts: the cancel dialog states that unsaved counts are lost (DS-M03), or Batalkan waits until the counts are saved. Choose the warning line in the dialog.
- W2 F3 (high → medium): accepted. FQ01 requires tests for pure helpers: `count-helpers.ts` gets a logic test file. Severity lowered: the helpers are covered indirectly by `detail.test.tsx`, but the rule is a MUST.
- W2 F4 and W4 F2 (medium, same gap): accepted. Upload dialog tests for a 413 preview, a generic preview error, and a failed "Terapkan"; the dialog stays open with the message.
- W3 F1 (medium): accepted. The list shows `accuracy_pct` ("Akurasi") after the first finish, else "–", as `ui.md` → List says; remove the "Toleransi" column.
- W3 F2 (low): accepted. Error-path tests for the tolerance and plan submits (422 to the field, server error message).
- W4 F1 (medium): accepted. List test for `isError`: the Alert and "Coba lagi" calls `refetch`.
- W4 F3 (low): accepted. The upload fixture uses the template header with `item_id`.

Candidate lessons: none new. The FE spec named FQ01 and FS01; the worker missed them. Recorded here for the fold.
