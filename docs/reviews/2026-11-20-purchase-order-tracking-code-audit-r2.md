# Purchase Order Tracking — CODE audit r2 (PR #378)

- Stage: CODE, audit round 2, delta only
- Reviewed commit: `25c41fd9f`; last reviewed: `4541ff4db`; delta `4541ff4db..25c41fd9f` (A1–A6 and their evidence)
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, `codex exec -s read-only`, 4 slices (d1–d4)
- Builder: Claude Code `sonnet`; coordinator Claude Code `opus`

| Slice | Verdict | Round 1 findings | New findings |
|---|---|---|---|
| d1 | APPROVED | s01-F1, s03-F1, s04-F1 (backend) fixed | - |
| d2 | REVISE | s04-F1 (frontend) not fixed | r2-d2-F1 high |
| d3 | REVISE | s07-F1, s06-F1 not fixed | r2-d3-F1 medium, r2-d3-F2 low |
| d4 | APPROVED | s10-F1, s11-F1, s11-F2, s12-F1 fixed | r2-d4-F1 low |

## Reviewer replies and dispositions

### d1

```text
Verdict: APPROVED  
Summary: [Certain] Delta d1 memperbaiki temuan round 1 yang dicakupnya dan tidak menambah defect yang terlihat. Tidak ada temuan high atau medium yang terbuka.

Round 1 findings: s01-F1 — fixed: migration menambahkan CHECK untuk kedua kolom, dan tes migrasi membuktikan nilai di luar kontrak ditolak; s03-F1 — fixed: tes memeriksa 415 untuk PUT, POST, dan PATCH dengan dua media type; s04-F1 — fixed untuk bagian backend A3: respons refresh mengambil `accountId` dari akun pada record token, dan tes memeriksa dua akun melalui cookie masing-masing.

Findings:
- none

Coverage: Membaca bagian disposisi s01-F1, s03-F1, s04-F1 pada catatan round 1; bagian A1–A6 pada plan; seluruh diff d1; dan seluruh isi enam file slice yang disebutkan. Memeriksa konstanta shared, kontrak 415 di `docs/modules/purchase/tracking/api.md`, serta jalur refresh terkait di auth schema, controller, dan route. Memeriksa aturan D13, S05, T01, T03, T04, OWASP integrity classes dan OWASP lines 15–21 serta 23–51, termasuk A06, A07, A08, API2, dan API3. Idempotency, race, dan N+1 tidak berubah pada delta ini; rotasi serta rate limit refresh tetap pada jalur yang ada.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak memeriksa isi database produksi; penilaian migrasi berdasarkan SQL statis, tanpa perubahan atau backfill data.
```


### d2

```text
Verdict: REVISE
Summary: [Certain] A4 menolak token akun lain saat sesi masih tersimpan, tetapi alur `/login` dapat langsung mem-bootstrap cookie yang sama dan masuk sebagai akun tersebut. Jadi s04-F1 belum tertutup.

Round 1 findings: s04-F1 (frontend half, A4): not fixed. Penolakan awal memang membersihkan sesi dan mengarahkan ke `/login`, tetapi login menerima token akun B setelah identitas lokal menjadi `null` ([auth.refresh-lock.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/PO-Tracking/apps/web/src/features/auth/auth.refresh-lock.ts:145), [login.tsx](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/PO-Tracking/apps/web/src/app/(auth)/login.tsx:24)).

Findings:
- id: r2-d2-F1
  severity: high
  rule: FS02; OWASP A07 / API2
  path: apps/web/src/features/auth/auth.refresh-lock.ts:145
  evidence: Skenario: tab masuk sebagai A, cookie refresh menjadi milik B, lalu refresh mengembalikan B. Pemeriksaan menolak B, membersihkan store, dan membuka `/login` ([auth.refresh-lock.ts:145–148](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/PO-Tracking/apps/web/src/features/auth/auth.refresh-lock.ts:145)). Cookie tidak dibatalkan. Di halaman login, akun lokal yang `null` membuat `resolveAuthToken` menerima jawaban refresh tanpa pemeriksaan identitas ([auth.guard.ts:47–50](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/PO-Tracking/apps/web/src/features/auth/auth.guard.ts:47)); login lalu mengarahkan token valid ke `/` ([login.tsx:24–34](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/PO-Tracking/apps/web/src/app/(auth)/login.tsx:24)). Tes hanya memeriksa pemanggilan `assign("/login")` dan peng-bootstrap-an awal tanpa akun, bukan hasil setelah penolakan ([use.auth.refresh-account.test.tsx:101–121](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/PO-Tracking/apps/web/src/test/auth/use.auth.refresh-account.test.tsx:101)).
  fix: Bawa keadaan “akun refresh berbeda” sampai ke guard login agar guard tidak mem-bootstrap cookie itu lagi; atau batalkan cookie dengan semantik lintas tab yang aman. Tambahkan tes yang membuktikan alur berakhir di login tanpa memasang token B, termasuk race redirect shell.

Coverage: Membaca bagian s04-F1 dan disposisinya pada review round 1, plan “Audit fixes (2026-11-20)” termasuk A4, serta bukti security FE. Membaca seluruh file slice: `auth.bridge.ts`, `auth.guard.ts`, `auth.refresh-lock.ts`, `auth.schema.ts`, `auth.store.ts`, `use.auth.ts`, `use.auth.refresh-account.test.tsx`, dan `api.act-as.test.ts`. Menelusuri `api.ts` request refresh, `auth.shell.ts`, route aplikasi, route login, dan `auth.service.ts`. Menerapkan katalog dan checklist `frontend-dev-flow`, `frontend-auth`, `frontend-code-review`, `frontend-security-review`, `backend-dev-flow`, `backend-auth`, `backend-code-review`, `backend-security-review`, serta testing policy. OWASP: Idempotency n/a; Race conditions ditemukan pada alur penolakan lalu bootstrap; N+1 tidak ditemukan. A01/API1/API5/API7 tidak ditemukan; A02/API8 tidak ditemukan; A03 n/a; A04 tidak ditemukan; A05 tidak ditemukan; A06 ditemukan; A07/API2 ditemukan; A08 n/a; A09 tidak ditemukan; A10 tidak ditemukan; API3, API4, API6, API9, dan API10 tidak ditemukan atau n/a karena delta tidak mengubah endpoint, mutasi domain, resource limit, inventaris route, atau konsumsi API pihak ketiga.

Limitations: Tidak menjalankan tes, gate, atau browser sesuai instruksi. Race redirect dan hasil bootstrap ditelusuri dari kode; urutan runtime lintas navigasi tidak diuji langsung.
```

Disposition r2-d2-F1: Accepted (high), with a narrower premise. Confirmed: after A4 clears the session, `/login` `beforeLoad` calls `resolveAuthToken` with no own account, accepts the answer for B, and redirects to `/` (`apps/web/src/app/(auth)/login.tsx:24-34`). The identity mismatch of s04-F1 is closed (the tab reloads and every atom and cache then belongs to B), but the tab silently switches account. User decision 2026-11-20: the tab stops at `/login?notice=account_changed`, does not bootstrap the cookie, and shows a banner. Fix: A7.

### d3

```text
Verdict: REVISE  
Summary: **[Certain]** A5 memperbarui validasi batas teks, tetapi form masih tidak diturunkan dari schema request bersama seperti diwajibkan FF02. Cast kedua di `use.tracking.ts` juga belum memiliki komentar `// reason:`.

Round 1 findings: s07-F1: **not fixed** — `tracking-form.schema.ts` masih membangun kedua schema dengan `z.object()`; penggunaan field dari `.shape` hanya menyelaraskan aturan field tertentu. s06-F1: **not fixed** — cast pada baris 70 belum memiliki komentar `// reason:`.

Findings:
- id: r2-d3-F1
  severity: medium
  rule: FF02
  path: apps/web/src/features/purchase/tracking/tracking-form.schema.ts:63
  evidence: Schema production dan shipment dibangun dengan `z.object()` pada baris 63 dan 115. A5 meminta schema form diturunkan dengan `.extend()` dari request schema bersama. Pengambilan field lewat `.shape` menyelaraskan aturan field tertentu, tetapi perubahan struktur atau refinements kontrak tidak otomatis tercermin pada form.
  fix: Ekspor base request schema tanpa refinement dari `@erp/shared`, lalu turunkan schema form dengan `.omit()` untuk field wire yang tidak dipakai dan `.extend()` untuk nilai input form. Pertahankan converter yang bertipe DTO bersama.

- id: r2-d3-F2
  severity: low
  rule: FT01
  path: apps/web/src/features/purchase/tracking/use.tracking.ts:70
  evidence: Cast `as unknown as T` pada baris 70 tidak memiliki komentar `// reason:`. Baris 58 memuat dua komentar alasan pada satu cast, bukan satu komentar untuk setiap cast.
  fix: Tambahkan alasan tipe yang spesifik pada cast baris 70 dan pisahkan alasan cast baris 58 menjadi satu komentar yang sesuai.

Coverage: Catatan putaran pertama bagian s06-F1 dan s07-F1; plan bagian “Audit fixes (2026-11-20)”; seluruh delapan berkas slice yang disebutkan; `tracking.schema.ts` dan schema `StockReasonSchema`; katalog frontend FF02/FT01, skill `frontend-forms`, checklist `frontend-auth`, `frontend-code-review`, dan `frontend-security-review`; testing policy; bukti keamanan FE berstatus PASS. OWASP: baris 19–21 dan 27–50 diperiksa untuk idempotensi, race, N+1, A01, A05–A08, A10, dan API1–API10 yang relevan. Tidak ada perubahan perilaku backend dalam slice ini.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Dokumen modul dan kode di luar delta tidak dibaca ulang; tidak ditemukan temuan high di luar delta.
```

Disposition r2-d3-F1: Accepted (medium, FF02). Fix: A8 exports base request schemas without refinements from `@erp/shared` (the request schemas keep their refinements and behavior), and the form schemas derive from them with `.omit()` and `.extend()`.
Disposition r2-d3-F2: Accepted (low, FT01). Fix: A8, one specific `// reason:` per cast.

### d4

```text
Verdict: APPROVED  
Summary: [Certain] Empat temuan putaran 1 yang dicakup slice sudah diperbaiki. Saya menemukan satu temuan low: tes submit saat pending di form pengiriman tidak mengisi data valid, sehingga bisa lolos tanpa menguji guard pending.

Round 1 findings:
- s10-F1: fixed — [tracking.queries.test.ts:316](apps/web/src/test/purchase/tracking/tracking.queries.test.ts) memakai fake timers dan memeriksa marker setelah timer GC berjalan.
- s11-F1: fixed — jeda tetap pada tes dialog dan form diganti `quietWindow`; tiap pemanggilan menyebut perilaku yang harus tetap tidak terjadi.
- s11-F2: fixed — [render-with-store.tsx:32](apps/web/src/test/purchase/tracking/render-with-store.tsx) membuat store baru per render; `signInWith` juga membuat store baru.
- s12-F1: fixed — [review-loop.md:50](.agents/skills/orchestrator/references/review-loop.md) kini merujuk L200, yang terdaftar sebagai aturan verifikasi persyaratan teknis.

Findings:
- id: r2-d4-F1
  severity: low
  rule: -
  path: apps/web/src/test/purchase/tracking/tracking-shipment-form.test.tsx:567
  evidence: Tes mengirim form pengiriman baru yang masih kosong saat `pending = true` (baris 568–570). Validasi wajib metode dan kuantitas dapat mencegah mutation, sehingga `expect(createMutate).not.toHaveBeenCalled()` tetap lolos jika guard pending rusak.
  fix: Isi metode dan kuantitas ketika form masih aktif, lalu set pending dan render ulang sebelum submit. Pastikan tes membuktikan command valid tidak terkirim.

Coverage: Membaca seluruh file slice yang disebutkan di prompt pada HEAD; membaca bagian A1–A6 plan, temuan dan disposisi terkait di catatan r1, serta file security evidence FE. Memeriksa setiap pemanggilan `quietWindow`, isolasi store, dan rujukan L200. Katalog yang diperiksa: frontend rules, testing policy, frontend-testing, frontend-code-review, frontend-security-review, dan OWASP. Backend review/auth tidak berlaku karena slice ini tidak mengubah kode backend, route, atau alur autentikasi. OWASP: idempotency (baris 19) dan race conditions (20) diperiksa pada skenario tes UI; N+1 (21) tidak berlaku karena tidak ada perubahan layanan/API. A01/API1/API5/API7 (27, 42–44) hingga A10 (28–36), API3–API4, dan API6/API8–API10 (45–51) tidak berlaku pada perubahan tes dan referensi dokumentasi ini.

Limitations: Tidak menjalankan tes, gate, atau browser sesuai instruksi. HEAD adalah `e028c8832`, sesudah commit tinjauan `25c41fd9f`; commit tambahan hanya mengubah ledger plan, bukan file kode slice yang ditinjau.
```

Disposition r2-d4-F1: Accepted (low). Fix: A9 fills a valid shipment form before the pending state so the test proves the pending guard.

## Candidate lessons

- A fix spec that says "goes to login" must also state what the login route does with a still-valid shared cookie (r2-d2-F1).
- A refactor that cannot use `.omit()` on a refined shared schema needs a base schema export, not a field-by-field copy (r2-d3-F1).

## Approval binding

| Slice | Round | Reviewed commit | Later changes |
|---|---|---|---|
| s01–s12 (r1) | 1 | `4541ff4db` | A1–A6 |
| d1, d4 | 2 | `25c41fd9f` | d4 test file changes again in A9 |
| d2, d3 | 2 | `25c41fd9f` | A7, A8 |
