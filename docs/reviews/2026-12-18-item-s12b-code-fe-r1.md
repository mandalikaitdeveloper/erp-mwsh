# Item S12b — CODE review fe r1

Reviewed SHA: b3ead4479 (track feature/item-s12b-removal-fe) · Reviewer: codex exec -s read-only, gpt-6-luna, effort high · Diff: git diff 24b23a7ad..b3ead4479 -- apps/web (70 changed files in 7 slices, chunks ≤140 lines; 285 deletions reviewed as a list with rg absence checks in slice f0) · Verdict: REVISE

## Slice f1

Verdict: REVISE  
Summary: **[Certain]** Layanan channel memakai double type assertion tanpa alasan, melanggar FT01. Saya tidak menemukan link ke rute legacy atau ketidaksesuaian permission pada jalur yang diperiksa.

Findings:
- id: F1
  severity: medium
  rule: FT01
  path: apps/web/src/features/item/issuance/channel/channel.service.ts:17
  evidence: `params as unknown as ListParams` memakai double assertion tanpa komentar `// reason: ...`.
  fix: Hapus assertion dan gunakan tipe `QueryIssuanceChannelDTO` untuk parameter pagination, atau petakan parameter secara eksplisit.

Coverage: Membaca AGENTS.md, tugas T20/T21/T22/T24 dan catatan N1/N6, seluruh lima chunk diff sesuai urutan, rules frontend, checklist code review dan security review, serta bukti security. Meninjau rute channel baru, sidebar, pemanggil yang disentuh, serta permission yang relevan.

Limitations: Tidak menjalankan tes atau git sesuai instruksi. Saya tidak memeriksa ulang seluruh 356 berkas yang disebut dalam bukti security; tinjauan dibatasi pada slice dan berkas relevan yang dibaca.

## Slice f2

Verdict: REVISE
Summary: **[Certain]** Tinjauan menemukan satu nit kode: `IssuanceShell` menyimpan blok UI sebagai kode komentar. Pemeriksaan permission frontend konsisten dengan key yang dipertahankan; verifikasi route backend menunggu merge BE.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/web/src/features/item/issuance/channel/issuance-shell.tsx:11
  evidence: Blok JSX header yang dikomentari menyisakan kode mati di file produksi.
  fix: Hapus blok JSX yang dikomentari.

Coverage: Membaca empat chunk diff secara berurutan; aturan AGENTS.md, katalog frontend, checklist code review dan security review, task T20–T22 dan T24, dokumen item release, serta bukti security. Menelusuri referensi route dan permission pada source web.
Limitations: Tidak memeriksa implementasi route backend atau menjalankan tes dan git sesuai instruksi. Pemeriksaan backend `requirePerm` dan akses picker perlu ditutup setelah merge BE.

## Slice f3

Verdict: APPROVED
Summary: [Certain] Tidak ditemukan temuan pada diff slice ini. Pemeriksaan izin backend untuk channel dan kategori RM tetap perlu ditutup setelah merge track BE, sesuai catatan bukti keamanan.

Findings:
- Tidak ada.

Coverage: Membaca kedua chunk diff secara berurutan, aturan frontend AGENTS.md, task T20–T22 dan T24 beserta N1/N6, katalog aturan, serta checklist code dan security review. Memeriksa referensi route dan permission pada `apps/web/src` tanpa menjalankan Git atau tes.
Limitations: Tidak menjalankan tes atau Git sesuai instruksi. Kecocokan akhir `requirePerm` backend belum dapat dipastikan sebelum merge BE; bukti keamanan mencatatnya sebagai verifikasi lanjutan.

## Slice f4

Verdict: REVISE  
Summary: [Certain] Diff ini tidak menunjukkan layar aktif yang masih mengarah ke fitur inventory lama, dan pengujian yang dihapus hanya menguji perilaku fitur FG yang dihapus. [Certain] Bukti security masih menyisakan pemeriksaan parity izin backend yang belum ditutup.

Findings:
- id: F1
  severity: medium
  rule: FS01
  path: docs/reviews/2026-12-18-item-s12b-fe-security.md:9
  evidence: Bukti review menyatakan perlu memeriksa setelah merge BE bahwa GET channel menerima izin baca issuance item, dan endpoint kategori menerima izin baca Forecast. Pemeriksaan itu menentukan apakah picker dan filter aktif tetap berfungsi untuk pengguna terkait.
  fix: Tutup pemeriksaan terhadap route backend hasil merge dan catat hasilnya di bukti security sebelum menyetujui review branch.

Coverage: Membaca tiga chunk diff berurutan, plan, `README` BR14–BR15, `data.md` §5–§6, aturan frontend, checklist frontend-code-review, dan bukti frontend-security-review. Memeriksa perpindahan channel, pemakaian kunci `inventory:issuance-channel:manage`, serta test yang dihapus.
Limitations: Tidak menjalankan Git atau tes sesuai instruksi. Parity izin dengan implementasi backend belum dapat dipastikan dari bukti yang tersedia.

## Slice f5

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan cacat pada slice f5. Perubahan memindahkan fixture uji ke lokasi baru dan memperbarui assertion endpoint serta menu agar sesuai penghapusan jalur lama.

Findings:
- None.

Coverage: Membaca kedua chunk diff secara berurutan, AGENTS.md (aturan frontend dan testing), tugas T20–T22 dan T24 serta catatan N1/N6, README BR14–BR15 dan Q23–Q25, data.md §5–§6, aturan frontend, checklist code/security review, dan bukti security FE. Memeriksa referensi layar aktif terhadap fitur/jalur lama serta permission channel dan issuance pada web dan route API.
Limitations: Tidak menjalankan tes atau perintah git, sesuai instruksi. Tidak memverifikasi perilaku UI di browser.

## Slice f6

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan pada slice ini. Perubahan tes navigasi mengikuti penghapusan fitur legacy dan memakai permission serta rute item yang baru.

Findings:
- None.

Coverage: Membaca kelima chunk sesuai urutan, AGENTS.md, task T20–T22 dan T24 serta note N1 dan N6, aturan frontend, checklist code review dan security review, dan bukti keamanan. Memeriksa perubahan tes sidebar, navigasi, query roots, dan mock PO terhadap kebutuhan penghapusan fitur legacy dan permission `inventory:issuance-channel:manage` serta item issuance.
Limitations: Tidak menjalankan tes atau git sesuai instruksi. Kesesuaian `requirePerm` di backend dan akses GET channel bagi pengguna item issuance masih menunggu verifikasi setelah merge BE, sebagaimana dicatat dalam bukti keamanan.

## Slice f7

Verdict: APPROVED
Summary: [Likely] The reviewed changes remove tests for deleted screens and update surviving tests to cover item stock and permission scopes. The security evidence records the channel permission checks and identifies API checks for the whole-branch review.

Findings:
- None.

Coverage: Read all four diff chunks in order; checked AGENTS.md frontend rules and testing policy, plan tasks T20–T22 and T24, N1 and N6, and the frontend code-review and security-review checklists. Reviewed the security evidence for live references, permission gating, and removed tests.
Limitations: Did not run tests or Git commands, as requested. Whole-branch API permission checks remain for review after the backend merge, as noted in the security evidence.

## Slice f0

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan tautan atau impor aktif ke rute legacy yang dihapus. Bukti keamanan mencatat pemeriksaan izin yang masih perlu diverifikasi setelah merge backend; itu berada di luar cakupan frontend ini.

Findings:
- None.

Coverage: [Certain] Membaca ringkasan aturan frontend dan testing di AGENTS.md, tugas T20–T22 dan T24 serta catatan N1 dan N6 pada plan, BR14–BR15 dan Q23–Q25, daftar penghapusan, aturan frontend, checklist code review dan security review, serta bukti keamanan. Menjalankan `rg` untuk path dan fitur legacy di `apps/web/src`, lalu kontrol positif untuk rute dan izin channel yang masih ada. Referensi yang tersisa hanya impor kontrak `@erp/shared` yang direncanakan dihapus pada T26, komentar, dan pengujian yang memastikan rute lama tidak tersedia. Tes channel baru dan kategori RM item menjadi pengganti yang relevan untuk perilaku aktif.

Limitations: Tidak menjalankan tes atau Git sesuai instruksi. Verifikasi backend untuk izin endpoint channel dan kategori item masih menunggu merge backend, sebagaimana dicatat dalam bukti keamanan.

## Dispositions

- f1-F1 (medium, FT01): accepted; remove the double assertion in `channel.service.ts:17`.
- f2-F1 (low): accepted; remove the commented JSX in `issuance-shell.tsx:11`.
- f4-F1 (medium, FS01): accepted; the orchestrator verified on the be branch (`apps/api/src/modules/application/item/issuance/channel/channel.route.ts:17-50`: GET `requireAnyPerm` of the item issuance read, write, import keys and the manage key; writes `requirePerm(inventory:issuance-channel:manage)`) and on the base (`apps/api/src/modules/application/item/category/category.route.ts:8-9`: no permission, S01 exception); the fe evidence records it with a Re-review line.
