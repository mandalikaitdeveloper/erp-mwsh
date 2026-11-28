# Item issuance S1b — DESIGN review r1

- Reviewed SHA: 8235c6369 (`docs/modules/item/issuance/` and the S1b delta sections of `docs/modules/item/`)
- Reviewer: Codex (Orca 1.4.277 worker, agent `codex`), model `gpt-6-luna`, effort `high`
- Transport: orca, detached review worktree `../item-issuance-review`; `git status --short` empty before and after
- Run / dispatch: `run_2ab40c0550d8` / `ctx_459807e82ace`
- Author: Claude Code (claude-opus-5-5)
- Verdict: **REVISE** (1 high, 3 medium, 1 low)
- Fix commit: d8d30c678

## Reply (verbatim) with dispositions

Verdict: REVISE
Summary: Desain memenuhi banyak kebutuhan dan endpoint yang dipaparkan memiliki konsumen UI. Namun alur impor historis FG bertentangan dengan kebijakan channel nonaktif, dan ada celah konsistensi pada Clean Trash serta dampak izin yang belum tercakup.

Findings:
- id: F1
  severity: high
  rule: BR8, BR11, BR19
  path: docs/modules/item/issuance/api.md:71-73
  evidence: BR19 dan success signal di README.md:19 mewajibkan impor CSV rekap FG lama tanpa edit. Ekspor lama mengambil seluruh channel master tanpa filter aktif (apps/api/src/modules/application/inventory/issuance/fg/issuance.service.ts:526-528), sedangkan impor baru menolak satu file penuh jika ada header channel nonaktif (api.md:71). Skenario: channel lama nonaktif masih tercantum di ekspor → preview file lama ditolak, termasuk ketika kolom itu kosong.
  fix: Selaraskan aturan impor dengan kebutuhan migrasi tanpa mengubah menu/tabel lama, atau revisi persyaratan dan dokumentasikan langkah konversi historis yang disetujui; tambahkan kasus AC untuk channel nonaktif.
  **Disposition: accepted (requirement clarified by the user).** Confirmed: `fg/issuance.service.ts:526` builds the rekap channels from the whole master, and the design refuses an inactive column. The user chose to keep refusing the whole file (README Clarifications, DESIGN review r1). The success signal, BR19, and AC16 now say the no-edit import holds only while every channel is active; new AC16b covers the refusal; api.md says an all-zero inactive column is also refused.
- id: F2
  severity: medium
  rule: D12, D14
  path: docs/modules/item/issuance/flow.md:71
  evidence: Clean Trash menghitung `skipped`, lalu menghapus pada statement berikutnya, tanpa mengunci baris Trash yang dihitung. Skenario: transaksi menghitung item ber-issuance sebagai skipped; restore paralel mengubah `deleted_at` menjadi null sebelum DELETE; item tetap live tetapi respons tetap melaporkan skipped.
  fix: Kunci set baris Trash yang akan dihitung/dihapus dalam urutan tetap atau hitung skipped dari snapshot baris yang terkunci, lalu uji restore paralel terhadap Clean Trash.
  **Disposition: accepted.** flow.md → Item delete paths: Clean Trash now locks the Trash rows of the type `FOR UPDATE` in id order, computes `skipped` from the locked snapshot, and deletes only the locked ids without issuance; the plan adds a held-lock race test against restore.
- id: F3
  severity: medium
  rule: FS01 (frontend-auth Checklist A)
  path: docs/modules/item/issuance/README.md:67-71,154-163
  evidence: Desain menambah sepuluh key `item:*‑issuance:*` ke registry dan migrasi, tetapi tidak menyebut klasifikasi permission editor. Checklist A mewajibkan setiap key baru masuk `SCOPE_DEFINITIONS`; prefix `item:fg:` dan `item:rm:` yang ada tidak mencakup `item:fg-issuance:` atau `item:rm-issuance:` (apps/web/src/features/rbac/permission/permission-scopes.ts:22-24), dan tes menuntut catalog tidak jatuh ke `unknown` (apps/web/src/test/rbac/permission-scopes.test.ts:55-66).
  fix: Tambahkan perubahan scope editor frontend ke dampak, ownership, dan verifikasi desain/plan untuk kedua prefix issuance.
  **Disposition: accepted.** Confirmed at `apps/web/src/features/rbac/permission/permission-scopes.ts:20-40` (prefix `item:fg:` only) and `apps/web/src/test/rbac/permission-scopes.test.ts:55-66`. data.md names the two new scope definitions; the README affected-modules line names the file.
- id: F4
  severity: medium
  rule: Scope consistency
  path: docs/modules/item/issuance/README.md:74-79,101
  evidence: BR16 mewajibkan menu lama dilabel ulang menjadi “Finished Good (Lama)” dan “Raw Material (Lama)” sekarang; daftar out-of-scope menyebut “Removal or rename of the current issuance menus” sebagai pekerjaan slice terakhir.
  fix: Ubah batas out-of-scope agar mengecualikan relabel transisi S1b, dan batasi yang ditunda pada penghapusan atau perubahan nama akhir.
  **Disposition: accepted.** Out of scope now reads: removal and final rename in the last slice; S1b adds only the transition label "(Lama)" (BR16).
- id: F5
  severity: low
  rule: S02 / BR17
  path: docs/modules/item/issuance/README.md:102,138
  evidence: BR17 mewajibkan log untuk save, lock, unlock, import preview, import execute, print, dan CSV export, tetapi AC26 hanya menguji satu save. Kasus lainnya tidak memiliki kriteria atau cakupan uji log yang ditautkan.
  fix: Perluas AC26 atau tambahkan AC yang menyebut setiap jenis aksi dan assert satu event log per aksi sukses.

  **Disposition: accepted (low, cheap).** AC26 now covers one log row per save, lock, unlock, import preview, import execute, print, and CSV export.

Coverage: Saya membaca AGENTS.md, CLAUDE.md, product context, seluruh lima dokumen `docs/modules/item/issuance/`, empat delta S1b item, BR/AC/abuse/SOP/clarifications, kode sumber Prisma, save/import/bulk/channel/period, trash/retention/reset, permission registry/scopes, sidebar dan tesnya, katalog backend/frontend, checklist review/auth/security, DESIGN.md, serta testing policy. Saya memeriksa consumer endpoint, field sumber, matriks izin, status, idempotency S11, race D12–D14, dan N+1 D09.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi dan tidak memeriksa implementasi S1b karena ini review desain; temuan menilai konsistensi dokumen dengan kode yang tersedia.

## Candidate lessons

- F1: a design that promises "imports without edits" from a current export must check every column source of that export (here the whole channel master, `fg/issuance.service.ts:526`), not only the header shape. Lesson candidate for `lessons-learned` at close-out.
- F3: a new permission key prefix needs a permission editor scope (`frontend-auth` Checklist A); the design checklist did not prompt it.

## Round 2 (delta)

- Reviewed SHA: d8d30c678 (delta `git diff 8235c6369..d8d30c678 -- docs/modules`)
- Reviewer: Codex (Orca 1.4.277 worker), model `gpt-6-luna`, effort `high`; run `run_2ab40c0550d8`, dispatch `ctx_8fa6c360b3e3`
- Review worktree `../item-issuance-review`: `git status --short` empty before and after
- Verdict: **APPROVED** (0 open)

Verdict: APPROVED
Summary: [Certain] Delta memperbaiki F1–F5 sesuai disposisinya. Tidak ada temuan baru dalam delta.

Findings:
- None

Coverage: Memeriksa diff modul dari 8235c6369 ke d8d30c678, disposisi F1–F5 pada review r1, serta sumber kode dan aturan D12/D14 yang ditentukan.
Limitations: Tidak menjalankan tes sesuai instruksi. Tidak meninjau ulang dokumen target di luar delta, selain untuk konteks temuan r1.
