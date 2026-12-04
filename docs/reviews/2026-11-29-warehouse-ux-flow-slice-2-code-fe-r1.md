# CODE review r1 — warehouse ux-flow slice 2, track fe

- Reviewed commit: a8a6fb37d (branch hotfix/warehouse-ux-flow-slice-2-fe; diff `git diff cfd9e2d19..a8a6fb37d -- apps/web`, saved at
  `/tmp/warehouse-ux-flow-slice-2/review-fe-a8a6fb37d.diff`)
- Reviewer: codex:gpt-6-luna, effort medium, cli row `codex exec -s read-only` in the review worktree (L343), five slices in parallel;
  every run exit 0; review worktree `git status --short` empty after
- Round: 1 of cap 5 (Full)

## Slice fe-1 — reply (verbatim)

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium pada berkas frontend yang diperiksa. Panel Peran Gudang mengikuti aturan preset, Kustom, cakupan tanpa akses, dan kemampuan menghapus izin yang sudah tersimpan.

Findings:
- none

Coverage: Membaca `AGENTS.md`, aturan frontend, checklist `frontend-code-review`, `frontend-security-review`, `frontend-auth`, dan `docs/DESIGN.md`; membaca README dan bagian terkait pada `ui.md` serta plan; memeriksa bukti security; membaca seluruh berkas komponen, helper, hook, dan tes yang tercantum untuk slice ini. Mencocokkan Peran Gudang dengan BR13–BR15, AC15–AC17, AB5, serta transfer AC51 dan koreksi yang Anda berikan.

Limitations: Berkas diff di `/tmp/warehouse-ux-flow-s2/review-fe-a8a6fb37d.diff` tidak ditemukan, jadi saya tidak dapat memeriksa perubahan baris demi baris atau isi berkas yang dihapus. Saya tidak menjalankan tes atau gate sesuai instruksi. Bukti security yang dibaca mencatat `Status: PASS`, tetapi pemindaian `check:security` tetap gagal karena bukti backend belum tersedia pada worktree tersebut.
## Slice fe-2 — reply (verbatim)

Verdict: APPROVED  
Summary: [Certain] Implementasi slice ini sesuai dengan keputusan N7 dan N8: link menu menentukan tab awal, tab tidak berganti sendiri, dan aksi mengikuti `can_act`. Tidak ada temuan high atau medium.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx:37-50
  evidence: `ui.md` menyebut `timeline[]` dates sebagai data stepper; implementasi hanya memakai status dan `send_approval_required`, tanpa menampilkan tanggal.
  fix: Perbarui baris Stepper di `ui.md` agar sesuai dengan tampilan saat ini.

Coverage: Membaca sampai selesai seluruh file slice yang disebutkan, termasuk kedua tes; membaca AGENTS.md, katalog aturan frontend, skill code review, security review, auth, docs.D​​ESIGN.md, module README dan ui.md beserta permission matrix dan States, plan, security evidence, serta hunks diff terkait navigasi dan stepper. Memeriksa kontrak DTO, query state, invalidasi, izin UI, idempotensi aksi, dan skenario N+1.

Limitations: Tidak menjalankan tes, gate, atau browser sesuai instruksi. Security evidence mencatat pemeriksaan `check:security` gagal karena bukti backend belum tersedia; verifikasi izin backend pada branch ini tidak dilakukan.
## Slice fe-3a — reply (verbatim)

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium pada slice FE-3a. Navigasi dari menu menentukan tab lewat URL saat badge bernilai positif; daftar tidak mengganti tab sendiri, sesuai keputusan terbaru yang Anda berikan.

Findings:
- Tidak ada temuan.

Coverage: SHA `a8a6fb37d` terkonfirmasi. Dibaca AGENTS.md, katalog aturan frontend, checklist code/security/auth, docs DESIGN, README dan bagian UI modul, rencana, bukti keamanan, diff FE yang relevan, serta seluruh kode dan tes slice yang disebutkan. Ditinjau kontrak `@erp/shared`, layanan `apiFetch`, query state dan invalidation, tab dan kolom Stock Opname, akses, UI, panggilan mutasi, idempotensi, risiko N+1, serta tes service yang memeriksa panggilan API secara persis.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Bukti security mencatat scan belum lolos karena bukti backend belum tersedia di worktree; hal itu tidak menunjukkan masalah pada kode slice FE ini. Teks default-tab di `ui.md` masih mencerminkan fork dokumen; keputusan terbaru yang Anda berikan menjadi acuan review.
## Slice fe-3b — reply (verbatim)

Verdict: APPROVED
Summary: [Certain] SHA cocok: `a8a6fb37d`. [Certain] Saya belum dapat menyelesaikan review karena lingkungan hanya mengizinkan akses baca ke root khusus, bukan workspace; sesuai batasan Anda, saya tidak mencoba cara lain untuk membaca berkas.

Findings:
- id: F1
  severity: low
  rule: -
  path: -
  evidence: Berkas review yang diwajibkan tidak dapat dibaca dari workspace dalam lingkungan ini.
  fix: Jalankan review di lingkungan yang memberi akses baca ke workspace.

Coverage: Hanya SHA commit yang diperiksa.

Limitations: Tidak dapat membaca `AGENTS.md`, checklist, aturan desain dan keamanan, dokumen modul dan rencana, bukti keamanan, berkas implementasi, atau tes. Karena itu, status APPROVED tidak didukung; verdict yang tepat adalah BLOCKED.
## Slice fe-4 — reply (verbatim)

Verdict: REVISE
Summary: [Certain] Ada dua temuan medium: efek pathname memanggil `refetch`, dan service badge tidak memiliki uji yang memeriksa panggilan API secara tepat. Satu temuan low menyangkut penyempitan tipe pesan lintas-tab.

Findings:
- id: F1
  severity: medium
  rule: FT05
  path: apps/web/src/features/warehouse/my-tasks/use.my-tasks.ts:17-19
  evidence: Efek memanggil `refetch()` saat pathname berubah. FT05 melarang `useEffect` untuk mengambil data; perpindahan halaman memicu permintaan badge tambahan.
  fix: Pindahkan refresh ke alur navigasi yang sesuai atau gunakan mekanisme query tanpa memanggil `refetch` dari efek.
- id: F2
  severity: medium
  rule: FQ01, FQ07
  path: apps/web/src/features/warehouse/my-tasks/my-tasks.service.ts:7
  evidence: Service baru memanggil `apiFetch` untuk `/warehouse/my-tasks/count`, tetapi berkas tes yang diperiksa hanya mem-mock service dan menguji hook. Tidak ada assertion atas argumen `apiFetch`, sehingga perubahan URL atau opsi request dapat lolos.
  fix: Tambahkan tes service yang memeriksa panggilan `apiFetch` beserta argumennya secara tepat.
- id: F3
  severity: low
  rule: FT03
  path: apps/web/src/features/auth/auth.cross-tab.ts:39
  evidence: `parseAuthSignal` mengubah `unknown` menjadi `Record<string, unknown>` dengan assertion. Pemeriksaan objek sebelumnya tidak memastikan bentuk record sebelum properti dibaca.
  fix: Gunakan `safeParse` Zod atau type guard yang memvalidasi bentuk record dan nilai field.

Coverage: Semua 10 berkas slice yang disebutkan, diff frontend yang relevan, `AGENTS.md`, aturan `frontend-dev-flow`, checklist `frontend-code-review`, `frontend-security-review`, `frontend-auth`, `docs/DESIGN.md`, bagian slice 2 dari `ui.md`, plan T12–T20 dan N5–N10, serta bukti security frontend.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa perilaku runtime di browser.
## Dispositions

- fe-1, fe-2, fe-3a: APPROVED. fe-2 F1 (low, ui.md stepper row names `timeline[]` dates): accepted as a docs correction in T21
  (same item as fe security F5).
- fe-3b: unusable (the reviewer reports that it could not read the files; the coverage names only the SHA). The slice runs again
  (r1b) on the same commit.
- fe-4 F1 (medium, FT05): **accepted**. `use.my-tasks.ts` refetches in a `useEffect` on a pathname change. Fix dispatch: the pathname
  joins the count query key, no effect, `keepPreviousData` against a flicker.
- fe-4 F2 (medium, FQ01/FQ07): **rejected** with evidence: `apps/web/src/test/warehouse/my-tasks/my-tasks.service.test.ts:22`
  asserts `apiFetchMock.mock.calls` toEqual `[["/warehouse/my-tasks/count"]]`. The file was not in the slice list, so the reviewer
  did not open it.
- fe-4 F3 (low, FT03): **rejected**: `parseAuthSignal` is outside the diff (the diff of `auth.cross-tab.ts` adds three
  `removeQueries` lines and their imports only).

Candidate lessons: name every new test file of a slice's source files in the slice list (the F2 rejection shows the cost).
