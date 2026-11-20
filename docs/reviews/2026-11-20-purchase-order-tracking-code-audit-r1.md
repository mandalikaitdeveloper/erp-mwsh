# Purchase Order Tracking — CODE audit r1 (PR #378)

- Stage: CODE, full-branch audit, security first (user request 2026-11-20)
- Reviewed commit: `4541ff4db` (merge of origin/main `f39047eef` into the branch); diff `f39047eef..4541ff4db` = the PR #378 diff
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, `codex exec -s read-only`, 12 slices of at most 10 files
- Builder: Claude Code `sonnet` (BE, FE). Supplementary read: Claude Code `opus` (this session, same family as the builder, not a gate)
- Inputs: `/tmp/purchase-order-tracking-audit/` (slice lists, slice diffs, specs; not committed)

## Result

| Slice | Verdict | Findings |
|---|---|---|
| s01 | REVISE | s01-F1 medium |
| s02 | APPROVED | - |
| s03 | APPROVED | s03-F1 low |
| s04 | REVISE | s04-F1 high |
| s05 | REVISE | s05-F1 medium |
| s06 | REVISE | s06-F1 medium |
| s07 | REVISE | s07-F1 high |
| s08 | APPROVED | - |
| s09 | APPROVED | - |
| s10 | APPROVED | s10-F1 low |
| s11 | APPROVED | s11-F1 low, s11-F2 low |
| s12 | APPROVED | s12-F1 low |

Open high or medium after dispositions: s01-F1 (medium), s07-F1 (medium), pending fixes.

## Supplementary findings (Claude Opus, this session)

- O1 low: same as s12-F1.
- O2 low: a save that changes nothing still writes an `UPDATE` activity event (`tracking.controller.ts` `setProductionHandler`, `updateShipmentHandler`), while BR21 writes no journal row and no revision. Kept as a note; the activity log records the request, not the change.
- O3 info: about 600 lines of shared auth and session code (`lib/api.ts`, `auth.refresh-lock.ts`, `auth.shell.ts`, `use.auth.ts`) ship in this feature PR. They bind each request to the session generation and drop answers of a replaced session; no weakening found. Every module now fails an in-flight request across a login, logout or act-as change with `Identitas sesi berubah`.

## Reviewer replies and dispositions

### s01

```text
Verdict: REVISE  
Summary: [Certain] Ada satu celah integritas pada journal: database menerima nilai `target` dan `operation` di luar nilai yang ditetapkan kontrak. Model PO, relasi, batas kuantitas, idempotency key, dan grant permission lainnya yang diperiksa konsisten dengan dokumentasi.

Findings:
- id: s01-F1
  severity: medium
  rule: D13, G12
  path: apps/api/prisma/schema.prisma:1859
  evidence: `target` dan `operation` disimpan sebagai `String @db.VarChar`, tanpa enum atau CHECK. Kontrak menetapkan nilai tetap `PRODUCTION`/`SHIPMENT` dan `SET`/`CREATE`/`UPDATE` di `tracking.schema.ts:24-26`. Skenario: penulis database memasukkan `target = 'OTHER'`; baris tersimpan, lalu perubahan itu tidak sesuai kontrak dan dapat membuat pembacaan journal gagal validasi.
  fix: Gunakan enum Prisma yang nilai-nilainya dipasangkan dengan enum shared, atau tambahkan CHECK bernama untuk kedua kolom. Tambahkan uji migrasi yang menolak nilai di luar daftar.

Coverage: Berkas slice yang diperiksa: `schema.prisma`, migration SQL, tracking shared schema, shared enums, permission registry/dependencies/levels, schema tests, dan migration tests. Referensi: `README.md` (BR, AC, abuse cases, SOP decisions), `api.md`, `data.md`, `flow.md`, `ui.md`, plan T4 dan Execution Context, `AGENTS.md`, `CLAUDE.md`, `product-context.md`, backend rules, backend database/schema-design, backend auth/security, dan testing policy.

### Coverage (owasp.md)
- Idempotency: not found: contract mewajibkan UUID key dan migration memberi unique scope PO+actor; replay, transaction, dan parallel tests berada di luar slice.
- Race conditions: not found: revision dan batas unik tersedia; service locking serta parallel tests berada di luar slice.
- N+1: n/a: slice ini tidak mengubah query atau API list.
- A01 Access control / API1 / API5 / API7: not found: key baru bersifat eksplisit, tanpa wildcard; `trackingWrite` bergantung pada `trackingRead`. Tidak ada URL fetch. Pemeriksaan scope dan route berada di luar slice. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: n/a: slice tidak mengubah konfigurasi aplikasi, middleware, CORS, atau routes.
- A03 Supply chain: n/a: slice tidak mengubah dependensi.
- A04 Cryptography: n/a: slice tidak mengubah autentikasi, secret, atau mekanisme kriptografi.
- A05 Injection: not found: migration memakai SQL statis; slice tidak menambah SQL runtime, sorting, logging, atau HTML.
- A06 Insecure design / API6: found: target dan operation journal tidak dibatasi database; temuan s01-F1. Tidak ada flow berbatas laju dalam slice.
- A07 Authentication / API2: n/a: slice tidak mengubah autentikasi atau rate limits.
- A08 Data integrity: found: journal menerima nilai target/operation yang tidak dikenal; temuan s01-F1. Tidak ada mutasi atau endpoint yang diperiksa dalam slice.
- A09 Logging and alerting: n/a: slice tidak mengubah logging atau alerting.
- A10 Exceptional conditions: not found: schema membatasi input yang ditinjau; pemetaan error di service berada di luar slice.
- API3 Object properties: not found: request memakai `strictObject` dan membatasi nilai input yang ditinjau. Pemetaan respons dilakukan di luar slice.
- API4 Resource consumption: not found: paging, string, dan array input dibatasi dalam shared schema. Body limit dan timeout route berada di luar slice.
- API9 Inventory: n/a: slice tidak menambah route atau mengubah dokumentasi endpoint.
- API10 Third-party APIs: n/a: slice tidak menambah konsumsi API pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak meninjau implementasi service dan route di luar slice, sehingga replay transaksi, penguncian PO, otorisasi per request, activity log, body limit, dan N+1 belum diverifikasi.
```

Disposition s01-F1: Accepted (medium, D13). `target` and `operation` hold fixed contract values with no database constraint. Fix: a new additive migration with two named CHECK constraints and a migration test that rejects other values. The released migration file stays unchanged.

### s02

```text
Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan terbuka untuk slice s02. Pemeriksaan mencakup kontrol akses kategori dan anak PO, alur idempotensi, konkurensi, log, serta batas input; tes tidak dijalankan sesuai instruksi.

Findings:
- Tidak ada.

Coverage: File s02 yang diperiksa: `app.ts`, `request.logger.ts`, `app.routes.ts`, `purchase.route.ts`, seluruh file tracking yang tercantum, dan `test/setup.ts`. Saya juga memeriksa docs tracking dan bagian plan T7–T9, BR/AC, abuse cases, SOP decisions, katalog backend, checklist backend-code-review, backend-security-review, backend-auth, model Prisma, helper PO lock, activity logger, dan tes terkait. Rute memakai grant eksplisit dan validasi; service memeriksa kategori PO serta kepemilikan shipment dan item; operasi multi-write, jurnal, dan replay berada dalam transaksi. Daftar serta detail menggunakan jumlah query tetap. Tes yang relevan tersedia; saya hanya membaca tes, tidak menjalankannya.

### Coverage (owasp.md)
- Idempotency: not found: perintah memakai UUID, hash, scope PO/aktor, unique constraint, transaksi, replay, konflik, dan tes replay/konkurensi. No-op tidak memesan key sesuai kontrak.
- Race conditions: not found: penulisan mengunci PO dalam transaksi; constraint mendukung invariant; tes mencakup pemanggilan paralel.
- N+1: not found: hand review menemukan jumlah query tetap; tidak ada query per baris.
- A01 Access control / API1 / API5 / API7: not found: semua rute tracking memiliki grant; service mengembalikan 404 untuk PO/anak di luar scope; tidak ada URL eksternal atau batas tenant baru.
- A02 Misconfiguration / API8: not found: body limit diterapkan pada rute tulis; perubahan tidak mengubah CORS atau secure headers, dan tidak menambah rute debug.
- A03 Supply chain: n/a: slice tidak mengubah dependensi.
- A04 Cryptography: not found: slice tidak menambah rahasia atau token ke schema maupun log; request logger tidak merekam header.
- A05 Injection: not found: tidak ada SQL mentah atau sort dinamis; pencarian memakai filter Prisma; body tracking tidak masuk request log.
- A06 Insecure design / API6: not found: aktor, status, kuantitas, revisi, dan hasil replay dihitung atau diverifikasi server; alasan koreksi diwajibkan.
- A07 Authentication / API2: not found: grup `/api/app` tetap memakai autentikasi dan status akun; tes rute mencakup 401 dan 403.
- A08 Data integrity: not found: perubahan tracking dan jurnal tersimpan bersama; tabel jurnal tidak memiliki jalur update/delete; handler mutasi memanggil `logActivity`.
- A09 Logging and alerting: not found: request ID dan redaksi metadata logger tersedia; body sensitif tracking dikecualikan. Alerting tidak berubah dalam slice ini.
- A10 Exceptional conditions: not found: kegagalan bisnis memakai error aplikasi; error internal ditangani handler umum.
- API3 Object properties: not found: input memakai schema bersama dan respons dipetakan ke DTO.
- API4 Resource consumption: not found: batas body, ukuran array/string, dan pagination diterapkan. Gap timeout database/pool yang tercatat di aturan S22 tidak diubah oleh slice ini.
- API9 Inventory: not found: slice tidak menambah rute publik atau integrasi.
- API10 Third-party APIs: n/a: slice tidak menambah konsumsi API pihak ketiga.

Limitations: Review ini mencakup slice s02; saya tidak menilai seluruh slice s01–s12 atau frontend branch. Saya tidak menjalankan tes, gate, atau pemindaian keamanan sesuai instruksi.
```


### s03

```text
Verdict: APPROVED  
Summary: [Certain] Tes s03 memberi bukti untuk 401, 403 izin, scope kategori, IDOR, replay idempotency, race paralel, batas request, dan sebagian besar jalur error. Satu celah rendah tersisa: tes tidak mencakup media type yang tidak didukung, meski API mendokumentasikan 415.

Findings:
- id: s03-F1
  severity: low
  rule: T01
  path: apps/api/src/test/purchase/tracking/tracking.routes.test.ts:404
  evidence: Kasus input invalid untuk POST mengirim JSON dengan `content-type: application/json`. Saya tidak menemukan tes yang mengirim media type lain untuk ketiga route mutasi. `docs/modules/purchase/tracking/api.md` mencantumkan 415 sebagai respons error.
  fix: Tambahkan tes request dengan media type yang tidak didukung untuk PUT, POST, dan PATCH; pastikan status sesuai kontrak 415.

Coverage: Saya membaca semua delapan berkas s03: `request.logger.test.ts`, `tracking.fixture.ts`, `tracking.read.snapshot.test.ts`, `tracking.read.test.ts`, `tracking.routes.limits.test.ts`, `tracking.routes.test.ts`, `tracking.rpc.types.test.ts`, dan `tracking.write.test.ts`. Saya memeriksa API docs, BR1–BR30, AC1–AC43, AB1–AB7, SOP decisions, tugas T7–T10, Execution Context, testing policy, backend-testing, backend-auth, backend-security-review, backend-code-review, rule index, serta implementasi route dan service terkait.

### Coverage (owasp.md)
- Idempotency: not found — replay, konflik payload, parallel create, perubahan aktor, dan efek/jurnal tunggal diperiksa.
- Race conditions: not found — tes paralel menguji revisi produksi dan shipment; held-lock menguji pembatalan PO saat create dan update shipment.
- N+1: not found — pemeriksaan service menunjukkan jumlah query tetap per halaman dan agregasi terkelompok; tes F2 memeriksa bentuk query secara struktural. Query count dan biaya DB tidak diukur.
- A01 Access control / API1 / API5 / API7: not found — seluruh delapan route diuji 401 dan 403; scope kategori dan resource asing diuji sebagai 404. Tidak ada URL pengguna untuk di-fetch; tenant n/a (S09).
- A02 Misconfiguration / API8: not found — body limit dan urutan guard diuji; konfigurasi CSP/security header di luar slice ini.
- A03 Supply chain: n/a — slice tidak mengubah dependensi.
- A04 Cryptography: n/a — slice tidak mengubah implementasi kriptografi atau penyimpanan kredensial.
- A05 Injection: not found — SQL snapshot memakai parameter terikat; urutan pagination tetap; tidak ada input pengguna dalam SQL produksi yang diperiksa.
- A06 Insecure design / API6: not found — abuse cases AB1–AB7 memiliki cakupan tes yang relevan; tidak ada ekspor atau alur bisnis sensitif baru.
- A07 Authentication / API2: not found — tes memakai PASETO dan membuktikan 401 tanpa token serta 403 tanpa izin.
- A08 Data integrity: not found — tes memeriksa jurnal, rollback transaksi, replay, revision, dan status PO.
- A09 Logging and alerting: not found — tes memastikan body mutasi tidak masuk request log dan activity log tidak memuat catatan, referensi, atau alasan sensitif. Alerting tidak berubah pada slice ini.
- A10 Exceptional conditions: not found — tes mencakup validasi, konflik, resource hilang, lifecycle, batas body, dan kegagalan jurnal; pemetaan HTTP untuk error internal tidak diuji pada kasus data jurnal rusak.
- API3 Object properties: not found — body invalid ditolak; respons jurnal tidak membocorkan `response` atau `request_hash`; respons PO reguler diuji tanpa data tracking.
- API4 Resource consumption: not found — batas body dan paging diuji; ukuran array serta panjang input dibatasi oleh kasus kontrak/service yang diperiksa.
- API9 Inventory: n/a — slice tidak menambah route publik atau integrasi.
- API10 Third-party APIs: n/a — slice tidak menambah konsumsi API pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Review race, scope, dan N+1 berdasarkan kode serta asersi tes; hasil runtime database tidak diverifikasi dalam sesi ini.
```

Disposition s03-F1: Accepted (low, T01). Add one unsupported media type case per mutation route, asserting the status `api.md` states.

### s04

```text
Verdict: REVISE  
Summary: **[Certain]** Ada race lintas tab yang dapat memasang token akun lain ke sesi lokal tanpa memperbarui identitas dan izin di store. Request berikutnya dapat berjalan sebagai akun lain, sementara cache tracking tetap memakai scope akun lama.

Findings:
- id: s04-F1
  severity: high
  rule: FS02; OWASP A07 / API2
  path: apps/web/src/features/auth/auth.refresh-session.ts:12
  evidence: Sesi refresh hanya dikenali lewat `actAsGenerationAtom` lokal per tab. Skenario: Tab A masuk sebagai akun A; Tab B masuk sebagai akun B dan mengganti cookie `REFRESH-TOKEN` bersama di origin yang sama; saat token Tab A kedaluwarsa, refresh Tab A memakai cookie B. `auth.bridge.ts:38-41` menerima token hasil refresh karena generasi lokal A tidak berubah, lalu memperbarui access token tanpa memperbarui `currentUserAtom`. `api.ts:267-270` kemudian dapat mengulang request dengan token B. Cache tracking tetap memakai scope A. Backend mengatur cookie saat login di `apps/api/src/modules/auth/auth.controller.ts:41-46`, dan refresh memakai token cookie di `auth.controller.ts:49-54`.
  fix: Sinkronkan perubahan identitas antar-tab dengan penanda non-rahasia, lalu batalkan sesi lokal yang tergantikan. Sebelum memasang token hasil refresh atau mengulang request, pastikan identitas token cocok dengan pengguna di store.

Coverage: Memeriksa seluruh sepuluh file slice di HEAD, diff s04, dokumen modul dan bagian relevan dari plan, checklist `frontend-auth` dan `frontend-security-review`, katalog aturan frontend, serta aturan redirect, refresh, cache, act-as, dan authorization. Membandingkan perilaku auth utama dengan base `f39047eef`. Tidak menemukan token di Web Storage; cek RBAC act-as menemukan route memakai `requireActAsCapability`. Tidak menjalankan tes atau gate sesuai instruksi.

### Coverage (owasp.md)
- Idempotency: n/a — slice auth tidak membuat mutasi stok, uang, atau dokumen.
- Race conditions: found — refresh lintas tab dapat memakai cookie akun lain sementara generasi dan identitas store tetap lokal.
- N+1: not found — tidak ada API call per baris atau loop request pada slice.
- A01 Access control / API1 / API5 / API7: not found — tidak ada route atau pemeriksaan objek backend baru; route act-as yang diperiksa memakai capability guard; redirect `next` tetap melewati login flow.
- A02 Misconfiguration / API8: not found — perubahan tidak melemahkan kredensial include atau konfigurasi transport.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: not found — token tetap di memori dan cookie refresh dikelola server.
- A05 Injection: not found — slice tidak menambah SQL, HTML, atau interpolasi data.
- A06 Insecure design / API6: found — transisi cookie lintas tab tidak terikat dengan identitas sesi lokal; rinciannya di s04-F1.
- A07 Authentication / API2: found — token refresh akun B dapat dipasang ke sesi lokal A; rinciannya di s04-F1.
- A08 Data integrity: not found — slice tidak mengubah mutasi domain atau jurnal backend.
- A09 Logging and alerting: not found — tidak ada token atau cookie yang dicatat di log.
- A10 Exceptional conditions: not found — penanganan stale session, 429, dan kegagalan refresh diperiksa; tidak ditemukan temuan tambahan.
- API3 Object properties: n/a — slice tidak mengubah body atau DTO API.
- API4 Resource consumption: not found — tidak ada endpoint atau batas resource baru.
- API9 Inventory: n/a — slice tidak mengubah route API atau inventarisnya.
- API10 Third-party APIs: n/a — slice tidak menambah konsumsi API pihak ketiga.

Limitations: Saya tidak menjalankan tes, gate, atau browser karena instruksi review melarangnya. Saya memeriksa perilaku cookie dan rotasi refresh melalui kode lokal; saya tidak menguji skenario lintas tab secara langsung.
```

Disposition s04-F1: Deferred, not introduced by this PR. The base `f39047eef` `auth.bridge.ts` applied refreshed tokens the same way, and `ResponseRefreshDTO` (`auth.schema.ts:40`) carries no identity to compare. The same person holds both logins in one browser, so there is no privilege gain; the risk is a tab that shows account A while it calls the API as B. A fix needs a refresh contract or cross-tab change (auth, Standard trigger). Follow-up: a separate `bugfix/` branch.

### s05

```text
Verdict: REVISE  
Summary: [Certain] Test slice ini membuktikan act-as dibersihkan saat logout dan login identitas baru, respons sesi lama dibuang, serta refresh satu sesi dideduplikasi. Namun, belum ada tes negatif yang membuktikan token tidak pernah ditulis ke Web Storage.

Findings:
- id: s05-F1
  severity: medium
  rule: FS02
  path: apps/web/src/test/auth/use.auth.session-order.test.tsx:253
  evidence: Tes ini hanya memeriksa bahwa token tidak ada di mutation variables dan key (baris 267–272). Tidak ada tes dalam slice yang memeriksa `localStorage` atau `sessionStorage`; jadi regresi yang menyimpan token di sana dapat lolos.
  fix: Tambahkan tes negatif yang menjalankan alur login, refresh, dan act-as, lalu memastikan tidak ada token yang ditulis ke `localStorage` atau `sessionStorage`.

Coverage: Berkas slice yang dibaca: `auth.guard.refresh.test.ts`, `auth.refresh-lock.client.test.ts`, `auth.refresh-lock.test.ts`, `auth.shell.pairing.test.ts`, `auth.shell.test.ts`, `use.auth.logout-act-as.test.tsx`, `use.auth.logout-expired.test.tsx`, `use.auth.session-order.test.tsx`, dan `api.act-as.test.ts`. Saya memeriksa seluruh baris BR/AC dan SOP decisions di README, tugas dan Execution Context di plan, `frontend-testing`, `testing-policy`, `frontend-auth`, katalog aturan frontend, `auth.refresh-lock.ts`, serta auth store dan hook terkait. Tes membuktikan pembersihan act-as saat logout dan login identitas baru, penolakan respons sesi lama, deduplikasi refresh, dan penanganan error; tes tetangga `auth.guard.test.ts` mencakup 401/429.

### Coverage (owasp.md)
- Idempotency: n/a: slice menguji sesi auth dan tidak mengubah POST stok, uang, atau dokumen.
- Race conditions: not found: tes memakai refresh tertahan dan memeriksa urutan antrean serta pergantian sesi.
- N+1: n/a: slice tidak mengubah layanan daftar atau permintaan per baris.
- A01 Access control / API1 / API5 / API7: n/a: slice tidak mengubah route, scope objek, izin fungsi, atau fetch URL pengguna.
- A02 Misconfiguration / API8: n/a: slice tidak mengubah konfigurasi keamanan.
- A03 Supply chain: n/a: slice tidak mengubah dependensi.
- A04 Cryptography: found: s05-F1; tes tidak membuktikan token tetap di luar Web Storage.
- A05 Injection: n/a: slice tidak memproses SQL, HTML, CSV, atau input URL.
- A06 Insecure design / API6: not found: tes memeriksa respons usang, urutan cookie, dan logout act-as.
- A07 Authentication / API2: not found: tes memeriksa refresh, 401/429, dan pergantian identitas.
- A08 Data integrity: n/a: slice tidak mengubah mutasi data bisnis atau jurnal audit.
- A09 Logging and alerting: n/a: slice tidak mengubah logging atau alerting.
- A10 Exceptional conditions: not found: tes mencakup kegagalan refresh, 401, 403, 429, dan kegagalan end act-as.
- API3 Object properties: n/a: slice tidak mengubah kontrak body atau response API.
- API4 Resource consumption: n/a: slice tidak mengubah batas sumber daya atau endpoint mahal.
- API9 Inventory: n/a: slice tidak mengubah route atau inventaris API.
- API10 Third-party APIs: n/a: slice tidak menambah konsumsi API pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Audit ini hanya mencakup slice s05 dan konteks yang disebutkan; saya tidak menilai implementasi backend atau gate keamanan branch secara keseluruhan.
```

Disposition s05-F1: Rejected. The Web Storage token guard is a machine gate, not a unit test: `frontend-verify` step 6f (FS02) and `check:security` FSEC001 scan every change for tokens in Web Storage. No code in this PR writes to Web Storage.

### s06

```text
Verdict: REVISE

Summary: [Certain] Audit read-only pada commit `4541ff4db` menemukan satu pelanggaran tipe frontend. Helper `useAccess` memakai cast ganda ke tipe generik tanpa komentar `// reason:` yang diwajibkan FT01.

Findings:
- id: s06-F1
  severity: medium
  rule: FT01
  path: apps/web/src/features/purchase/tracking/use.tracking.ts:58
  evidence: `useAccess` mengembalikan objek hasil perubahan status melalui `as unknown as T` pada baris 58 dan 70. FT01 mensyaratkan komentar `// reason:` untuk cast tersebut; komentar yang ada tidak menjelaskan alasan cast itu.
  fix: Gunakan tipe hasil diskriminatif yang sesuai untuk status query, atau tambahkan komentar `// reason:` pada setiap cast dengan alasan tipe yang spesifik.

Coverage: File slice yang dibaca: `tracking.service.ts`, `tracking.queries.ts`, `use.tracking.ts`, `tracking-scope.ts`, `tracking-access.ts`, `tracking-search.ts`, `tracking-errors.ts`, `tracking-form-errors.ts`, dan `permission-scopes.ts`. Saya memeriksa kontrak API, BR6/BR11/BR22, AC7/AC8/AC15/AC20, SOP S01/S05/D10/D11/D12–D14/S11/H06/D03, plan T12–T13, helper permission, query scoping, invalidation, error mapping, serta tes layanan, query, akses, dan idempotency. Tes dan gate tidak dijalankan sesuai instruksi.

### Coverage (owasp.md)
- Idempotency: not found: write hook mengirim kunci, mengulang kunci untuk payload yang sama, mengganti kunci saat payload atau revisi berubah, dan melepas kunci setelah sukses atau konflik. Dialog produksi di-unmount saat ditutup.
- Race conditions: not found pada slice FE: request membawa expected revision dan guard identitas; transaksi, constraint, dan tes paralel backend tidak diperiksa.
- N+1: not found: layanan membuat satu panggilan per operasi; tes layanan memeriksa panggilan `apiFetch` secara persis.
- A01 Access control / API1 / API5 / API7: not found: route memakai tracking read dan kategori PO; backend route memakai `requirePerm`, dan pembacaan dibatasi kategori. Tidak ada URL pengguna yang di-fetch atau target redirect dinamis pada slice.
- A02 Misconfiguration / API8: n/a: slice tidak mengubah konfigurasi transport atau deployment.
- A03 Supply chain: n/a: slice tidak mengubah dependensi.
- A04 Cryptography: n/a: slice tidak mengubah kredensial atau mekanisme kriptografi.
- A05 Injection: not found: slug di-encode, query berasal dari schema bersama, dan tidak ada HTML mentah atau SQL di slice.
- A06 Insecure design / API6: not found: klien mengirim input, revisi, dan kunci idempotensi; status dan capability berasal dari respons API.
- A07 Authentication / API2: n/a: slice tidak mengubah autentikasi. Guard `apiFetch` untuk identitas saat request diperiksa.
- A08 Data integrity: not found pada slice FE: kunci idempotensi dan revisi dikirim. Transaksi, jurnal, dan constraint backend tidak diperiksa.
- A09 Logging and alerting: n/a: slice tidak menambah logging atau alerting.
- A10 Exceptional conditions: not found: respons kontrak invalid menjadi error generik; error terminal dan sementara ditangani terpisah.
- API3 Object properties: not found pada slice FE: request memakai DTO bersama dan tidak mengirim owner, role, status, atau total sebagai otoritas. Validasi backend di luar slice.
- API4 Resource consumption: not found: query list memakai parameter bersama; route backend menetapkan batas body. Batas schema backend tidak diaudit.
- API9 Inventory: n/a: slice tidak menambah route atau layanan.
- API10 Third-party APIs: n/a: slice tidak memanggil API pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate. Audit transaksi, constraint, tes paralel, dan validasi backend lengkap berada di luar fokus slice ini.
```

Disposition s06-F1: Accepted (low, FT01). Add a `// reason:` comment to both `as unknown as T` casts in `use.tracking.ts`.

### s07

```text
Verdict: REVISE  
Summary: **[Certain]** Form schema melanggar FF02: schema form dibuat terpisah, bukan diturunkan dari request schema bersama. Saya tidak menemukan celah otorisasi atau masalah idempotensi pada slice ini.

Findings:
- id: s07-F1
  severity: high
  rule: FF02
  path: apps/web/src/features/purchase/tracking/tracking-form.schema.ts:49
  evidence: `productionFormSchema` dan `shipmentFormSchema` pada baris 101 membangun `z.object()` sendiri; keduanya tidak memakai `.extend()` dari schema request bersama. Jika kontrak bersama menambah batas atau aturan field, schema form dapat tidak mengikuti aturan itu.
  fix: Turunkan schema form dari schema request bersama dengan `.extend()` untuk nilai input form, lalu pertahankan konversi ke DTO pada boundary form.

Coverage: File slice yang diperiksa: `tracking-form.schema.ts`, `tracking-change.ts`, `tracking-format.ts`, `tracking.labels.ts`, empat file route tracking, dan `sidebar.config.ts`. Saya memeriksa spesifikasi modul, T15 dan Execution Context pada plan, katalog frontend, route/auth/security checklist, `docs/DESIGN.md` bagian DS-F/G/O/B/M/W, serta test terkait form, akses, search, sidebar, service, dan API tracking.

### Coverage (owasp.md)
- Idempotency: not found: form mutations memakai command key yang dipertahankan untuk payload sama; hook dan backend menyimpan hasil command untuk replay. Test source mencakup replay dan request paralel.
- Race conditions: not found: backend mengunci PO dan menulis dalam transaksi; test source mencakup dua writer serta race dengan pembatalan.
- N+1: not found: loader menjalankan pembacaan independen dengan `Promise.all`; service test menguji panggilan API persis, dan pembacaan backend memakai batch.
- A01 Access control / API1 / API5 / API7: not found: route induk memeriksa grant tracking dan kategori; API memeriksa permission serta scope PO. Tidak ada fetch ke URL pengguna atau redirect dari search param. Isolasi tenant n/a (S09).
- A02 Misconfiguration / API8: n/a: slice tidak mengubah middleware, CORS, security headers, atau konfigurasi server.
- A03 Supply chain: n/a: slice tidak mengubah dependency.
- A04 Cryptography: n/a: slice tidak mengubah token, secret, atau mekanisme kriptografi.
- A05 Injection: not found: slice tidak memakai HTML mentah atau membentuk query SQL; slug dienkode saat request.
- A06 Insecure design / API6: not found: status dan jumlah kirim diputuskan server; alasan dan petunjuk kelebihan kirim di form hanya untuk UX. Tidak ada alur sensitif baru seperti export atau pengiriman pesan.
- A07 Authentication / API2: n/a: slice tidak mengubah login, refresh, atau autentikasi.
- A08 Data integrity: not found: mutation memakai command key dan revision; backend menulis perubahan serta jurnal secara transaksional dan activity log mencatat mutation pertama.
- A09 Logging and alerting: n/a: slice tidak menambah logging atau mekanisme alert.
- A10 Exceptional conditions: not found: error mutation dipetakan ke field atau pesan form; route menyediakan boundary loading dan error.
- API3 Object properties: not found: form tidak mengirim owner, role, status, atau total sebagai otoritas.
- API4 Resource consumption: not found: kontrak membatasi allocation hingga 100 item; API membatasi body hingga 256 KiB.
- API9 Inventory: n/a: slice tidak menambah route publik atau mengubah inventaris API.
- API10 Third-party APIs: n/a: slice tidak memanggil API pihak ketiga.

Limitations: Saya tidak menjalankan tes, gate, atau browser sesuai instruksi review. Saya meninjau kode dan test terkait secara statis; file di luar slice hanya diperiksa saat diperlukan untuk otorisasi dan alur mutation.
```

Disposition s07-F1: Accepted, severity lowered to medium (FF02 is a MUST rule; the backend still validates every body, so it is contract drift, not a vulnerability). The form schemas build their own `z.object` and repeat the 500-character bounds. Fix: derive them from the shared request schemas with `.extend()` and keep the typed converters.

### s08

```text
Verdict: APPROVED  
Summary: **[Certain]** Saya tidak menemukan temuan high atau medium pada slice s08. Data dan kontrol disembunyikan saat akses berakhir; permission UI cocok dengan route API.

Findings: none.

Coverage:

- Komponen yang dibaca: `tracking-detail.tsx`, `tracking-list.tsx`, `tracking-changes-section.tsx`, `tracking-shipments-section.tsx`, `tracking-items-table.tsx`, `tracking-data-table.tsx`, `tracking-route-boundary.tsx`, dan `tracking-layout.tsx`.
- Memeriksa UI spec, plan T14–T15, keputusan SOP, katalog frontend, pola desain, serta checklist frontend-code-review, frontend-security-review, dan frontend-auth.
- Route guard dan sidebar memakai tracking read serta akses kategori PO. Kontrol tulis memakai tracking write dan kapabilitas PO. Route API mewajibkan tracking read; endpoint tulis juga mewajibkan tracking write.
- Komponen memakai primitive shadcn, token semantik, teks React tanpa HTML mentah, label aksesibel, dan status loading, kosong, serta error. Semua komponen di bawah 400 baris.
- Kasus 401/403/404 pada daftar dan detail tercakup dalam sumber tes. Tes query juga memeriksa penolakan akses PO yang merambat ke detail dan daftar.
- Idempotency: **not found** pada komponen slice; tidak ada mutasi langsung. Hook terkait memakai `idempotency_key`; service test memeriksa panggilan API yang persis.
- Race conditions: **n/a** untuk slice; komponen tidak menjalankan mutasi atau transisi state backend.
- N+1: **not found**; tidak ada API call per baris. Assertion panggilan service yang relevan diperiksa.
- ### Coverage (owasp.md)
  - Idempotency: not found: komponen tidak mengirim mutasi; hook terkait memakai kunci idempotensi.
  - Race conditions: n/a: slice tidak memuat operasi tulis atau transisi database.
  - N+1: not found: tidak ada panggilan API di loop; assertion service diperiksa.
  - A01 Access control / API1 / API5 / API7: not found: memeriksa route guard, sidebar, `<Can>`, route API, dan scope kategori PO; tidak ada URL fetch dari pengguna.
  - A02 Misconfiguration / API8: n/a: slice tidak mengubah konfigurasi keamanan atau API.
  - A03 Supply chain: n/a: slice tidak mengubah dependensi.
  - A04 Cryptography: n/a: slice tidak mengelola rahasia atau token.
  - A05 Injection: not found: tidak ada `dangerouslySetInnerHTML`, HTML hasil rakitan, atau URL pengguna.
  - A06 Insecure design / API6: n/a: slice tidak menambah alur bisnis atau endpoint.
  - A07 Authentication / API2: n/a: slice tidak mengubah autentikasi.
  - A08 Data integrity: n/a: slice tidak menulis data atau activity log.
  - A09 Logging and alerting: n/a: slice tidak menambah logging atau alert.
  - A10 Exceptional conditions: not found: error akses menyembunyikan data cache dan kontrol; kegagalan sementara menampilkan retry.
  - API3 Object properties: n/a: slice hanya menampilkan DTO bersama dan tidak membentuk otoritas mutasi.
  - API4 Resource consumption: n/a: slice tidak mengubah batas endpoint atau konsumsi sumber daya.
  - API9 Inventory: n/a: slice tidak mengubah inventaris API publik.
  - API10 Third-party APIs: n/a: slice tidak memanggil API pihak ketiga.

Limitations: Tes, gate, dan browser tidak dijalankan sesuai instruksi. Saya memeriksa sumber tes dan kode; hasil runtime tidak diverifikasi.
```


### s09

```text
Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium pada delapan file slice s09. Form memakai DTO bersama, memetakan validasi server, menjaga pengiriman ganda, dan menyerahkan status serta kuantitas otoritatif kepada API.

Findings:
- none

Coverage: Delapan file slice dibaca lengkap di HEAD `4541ff4db`. Saya cocokkan modul README, API, data, flow, UI, BR/AC terkait, plan Execution Context dan T15, `frontend-forms`, frontend rule catalog, `frontend-auth` Checklist B, `frontend-security-review`, `frontend-code-review`, `docs/DESIGN.md`, serta testing policy. Saya telusuri form → hook → service; memeriksa validasi field, tombol submit ganda, lifecycle kunci idempotensi, nilai yang dikirim ke API, izin route/sidebar, dan keberadaan tes komponen serta assertion service. Pemeriksaan N+1 tidak menemukan panggilan API per baris; tes service mengassert panggilan API secara spesifik. Status, revisi, kuantitas tersisa, dan aturan alasan tetap divalidasi atau dihitung server.

### Coverage (owasp.md)
- Idempotency: not found: key dipakai ulang untuk retry payload sama, berubah saat payload berubah, dan dilepas setelah sukses; guard submit mencegah klik ganda.
- Race conditions: not found in this slice: update mengirim `expected_revision`; kontrak API menetapkan penolakan revisi stale dan pemeriksaan lifecycle.
- N+1: not found in this slice: komponen hanya memetakan data yang sudah dimuat; tes service mengassert panggilan API.
- A01 Access control / API1 / API5 / API7: not found: route tracker memasang guard; sidebar dan kontrol tulis memakai permission; API menegakkan izin. Tidak ada URL dari input pengguna.
- A02 Misconfiguration / API8: n/a: slice tidak mengubah konfigurasi keamanan atau middleware.
- A03 Supply chain: n/a: slice tidak mengubah dependensi.
- A04 Cryptography: not found: tidak ada perubahan pengelolaan secret atau token; UUID dipakai sebagai kunci idempotensi.
- A05 Injection: not found: nilai ditampilkan sebagai teks React; tidak ada HTML mentah, SQL, atau header dari input.
- A06 Insecure design / API6: not found: status dan kuantitas hanya petunjuk UI; API menjadi otoritas untuk write.
- A07 Authentication / API2: n/a: slice tidak mengubah autentikasi atau sesi.
- A08 Data integrity: not found in this slice: mutasi mengirim kunci idempotensi dan revisi; detail transaksi backend berada di luar slice.
- A09 Logging and alerting: n/a: slice tidak mengubah logging atau alerting.
- A10 Mishandling of exceptional conditions: not found: kegagalan validasi diarahkan ke field atau pesan form; kegagalan pemuatan dan konflik memiliki pesan serta tindakan pemulihan.

Limitations: Saya tidak menjalankan tes, gate, build, atau browser sesuai instruksi. Implementasi backend dan slice lain tidak diaudit menyeluruh; bagian backend hanya diperiksa untuk menelusuri otoritas, izin, dan kontrak yang dipakai form.
```


### s10

```text
Verdict: APPROVED  
Summary: [Certain] Tes s10 mengunci daftar panggilan `apiFetch`, cache per identitas, rotasi kunci idempotensi, serta guard dan rute yang diuji. Tidak ada temuan high atau medium; ada satu temuan low tentang jeda tetap dalam tes.

Findings:
- id: s10-F1
  severity: low
  rule: -
  path: apps/web/src/test/purchase/tracking/tracking.queries.test.ts:319
  evidence: `await new Promise((resolve) => setTimeout(resolve, 60));` memakai jeda tetap untuk memeriksa pembersihan cache. Waktu eksekusi yang berbeda dapat membuat tes ini tidak stabil.
  fix: Gunakan fake timer atau `waitFor` yang menunggu kondisi cache yang diharapkan.

Coverage: [Certain] Saya memeriksa sepuluh berkas s10 yang disebutkan, diff s10, referensi `tracking.service.ts`, skill frontend-testing, kebijakan pengujian, katalog frontend, checklist frontend-auth dan frontend-security-review, SOP decisions, serta bagian Execution Context dan T12–T13 pada plan. Tes layanan memeriksa daftar panggilan lengkap; tes hook dan query memeriksa scope cache, transisi identitas, hasil akses yang ditolak, dan rotasi kunci. Tes route mencakup empat URL, respons 401/403, serta pembatasan akses sebelum loader berjalan. SOP decisions selaras dengan cakupan slice. Implementasi backend bukan bagian dari berkas yang diaudit.

### Coverage (owasp.md)
- Idempotency: not found: tes memeriksa format UUID, pemakaian ulang kunci saat retry, serta rotasi setelah payload berubah, sukses, dan konflik; replay backend di luar slice.
- Race conditions: not found: tes memeriksa hasil cache untuk perubahan identitas, penolakan akses, dan respons tertunda; konkurensi tulis backend di luar slice.
- N+1: not found: tes layanan memeriksa panggilan API tepat untuk setiap jenis baca; tidak ada panggilan per baris.
- A01 Access control / API1 / API5 / API7: not found: tes memeriksa guard rute, menu, serta URL tujuan; otorisasi backend di luar slice.
- A02 Misconfiguration / API8: n/a: slice tidak mengubah konfigurasi atau middleware.
- A03 Supply chain: n/a: slice tidak mengubah dependensi.
- A04 Cryptography: n/a: slice tidak mengubah mekanisme kriptografi; tes scope memastikan token tidak menjadi bagian scope cache.
- A05 Injection: not found: tes layanan memeriksa encoding slug; slice tidak mengubah sink HTML atau SQL.
- A06 Insecure design / API6: n/a: slice tidak mengubah alur bisnis atau endpoint.
- A07 Authentication / API2: not found: tes route memeriksa pengalihan pengunjung ke login dan perilaku error 401.
- A08 Data integrity: not found: tes hook memeriksa kunci mutasi dan konflik revisi; transaksi backend di luar slice.
- A09 Logging and alerting: n/a: slice tidak mengubah logging atau alerting.
- A10 Exceptional conditions: not found: tes memeriksa error respons tidak valid, error sementara, dan error 401/403/404.
- API3 Object properties: not found: layanan memakai kontrak `@erp/shared` dan tes memeriksa body mutasi yang dikirim.
- API4 Resource consumption: n/a: slice tidak mengubah batas sumber daya API.
- API9 Inventory: n/a: slice tidak menambah atau mengubah rute API.
- API10 Third-party APIs: n/a: slice tidak memanggil API pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Review backend, hasil verifikasi eksekusi, dan seluruh diff branch di luar konteks s10 tidak diperiksa.
```

Disposition s10-F1: Accepted (low). Replace the fixed delay with `waitFor` on the cache condition.

### s11

```text
Verdict: APPROVED  
Summary: [Certain] Tes s11 mencakup kontrol tulis tersembunyi, submit ganda, pemetaan error field, dan konflik revisi dengan cakupan yang memadai. Ada dua temuan rendah terkait kestabilan dan isolasi tes.

Findings:
- id: s11-F1
  severity: low
  rule: -
  path: apps/web/src/test/purchase/tracking/tracking-production-dialog.test.tsx:243
  evidence: Tes ini dan baris 382 memakai `setTimeout` tetap; pola serupa ada di `tracking-shipment-form.test.tsx:538,571,586`. Skill `frontend-testing` melarang jeda tetap karena membuat tes bergantung pada waktu eksekusi.
  fix: Ganti jeda dengan `waitFor` atau kendalikan penyelesaian mutation secara deterministik.
- id: s11-F2
  severity: low
  rule: -
  path: apps/web/src/test/purchase/tracking/render-with-store.tsx:24
  evidence: `testStore` dibuat sekali di tingkat modul dan dipakai ulang. Skill `frontend-testing` meminta `createStore()` baru agar state Jotai tidak bocor antar tes.
  fix: Buat store baru per render atau tes, lalu arahkan `signInWith` ke store tersebut.

Coverage:
- Berkas slice: `tracking-detail.test.tsx`, `tracking-list.test.tsx`, `tracking-production-dialog.test.tsx`, `tracking-shipment-form.test.tsx`, `tracking-form.test.ts`, `tracking-change.test.ts`, `tracking-real-date-picker.test.tsx`, `fixtures.ts`, `render-with-store.tsx`, dan `date-picker.stub.tsx`.
- Diperiksa: cakupan s11 di plan T14–T15; BR12, BR20–BR23, BR27–BR30; AC8, AC13, AC19, AC24, AC28–AC34, AC37–AC38, AC41–AC42; `ui.md`; aturan frontend dan testing; `docs/DESIGN.md` pola DS-F, DS-O, DS-B, DS-M, dan DS-W; `SOP decisions` README.
- Akses UI: tes memakai permission store nyata untuk menghilangkan kontrol tanpa grant tulis; tes juga memeriksa data dan kontrol tersembunyi pada error terminal 401/403/404. Tes route dan sidebar berada di luar slice.
- Submit dan error: tes memastikan satu mutation untuk submit ganda, menampilkan error pada field terkait, dan menyajikan pesan form untuk path tanpa kontrol.
- Revisi usang: tes menjaga draft dan memblokir simpan sampai reload; tes mencakup reload berhasil dan gagal. Tes detail mem-mock dialog produksi, tetapi berkas dialog diuji terpisah.
- Stub: date picker memiliki tes integrasi dengan komponen asli untuk penghapusan tanggal. Stub menangani input, status disabled, clear, dan error.
- Idempotency: tes hook terkait di luar slice menunjukkan key digunakan ulang saat retry, berubah saat payload berubah, dan diperbarui setelah sukses. API deduplikasi backend tidak dinilai dalam slice ini.
- Race conditions: tes komponen mencakup submit ganda; race transaksi server tidak termasuk slice ini.
- N+1: komponen menggunakan mock hook; pemeriksaan jumlah panggilan layanan/API tidak termasuk slice ini.

### Coverage (owasp.md)
- Idempotency: not found: tes UI menegaskan satu mutation pada submit ganda; tes hook terkait memeriksa penggunaan key pada retry dan payload berubah.
- Race conditions: n/a: slice hanya berisi tes frontend; tidak mengubah transaksi atau operasi database.
- N+1: n/a: slice tidak mengubah layanan/API; tes ini mem-mock hook data.
- A01 Access control / API1 / API5 / API7: not found: tes memeriksa kontrol UI tanpa grant dan cache tersembunyi pada error terminal; route dan scope backend tidak termasuk slice.
- A02 Misconfiguration / API8: n/a: tidak ada konfigurasi transport atau server yang berubah.
- A03 Supply chain: n/a: tidak ada dependensi yang berubah.
- A04 Cryptography: n/a: tidak ada token, secret, atau operasi kriptografi yang berubah.
- A05 Injection: n/a: slice tidak menambah rendering HTML, SQL, log, atau ekspor.
- A06 Insecure design / API6: not found: skenario submit ganda, koreksi beralasan, dan konflik revisi diperiksa pada UI.
- A07 Authentication / API2: n/a: alur autentikasi tidak berubah.
- A08 Data integrity: n/a: tidak ada mutasi produksi atau jurnal backend yang diubah.
- A09 Logging and alerting: n/a: slice tidak mengubah logging atau alerting.
- A10 Exceptional conditions: not found: tes memeriksa error API, retry, kegagalan reload, dan akses terminal pada UI.
- API3 Object properties: n/a: slice tidak mengubah endpoint atau pemetaan DTO backend.
- API4 Resource consumption: not found: tes form mencakup batas 100 item; pembatasan server tidak termasuk slice.
- API9 Inventory: n/a: tidak ada route atau inventaris API yang berubah.
- API10 Third-party APIs: n/a: slice tidak mengubah integrasi pihak ketiga.

Limitations: Tes, gate, dan verifikasi browser tidak dijalankan sesuai instruksi. Audit ini mencakup berkas slice dan bagian referensi yang disebutkan; validasi route/backend, transaksi paralel, dan panggilan API per baris berada di luar cakupan slice.
```

Disposition s11-F1: Accepted (low). Replace the fixed delays with `waitFor` or a controlled promise.
Disposition s11-F2: Accepted (low). Create a new jotai store per render.

### s12

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Satu temuan low: aturan review baru merujuk lesson yang salah; aturan itu sendiri tidak bertentangan dengan flow atau melemahkan gate.

Findings:
- id: s12-F1
  severity: low
  rule: -
  path: .agents/skills/orchestrator/references/review-loop.md:50
  evidence: Baris baru merujuk `L193`, tetapi indeks lesson mencatat `L193` sebagai aturan tes frontend yang sudah dilipat. Aturan verifikasi klaim teknis tercatat sebagai `L202` di `docs/lessons/L202-verify-technical-review-requirements.md:18`.
  fix: Ganti rujukan `(L193)` menjadi `(L202)`.

Coverage: [Certain] Dibaca: seluruh enam berkas slice yang disebut; route files terkait untuk mencocokkan `routeTree.gen.ts`; modul README lengkap dan bagian API, data, flow; bagian Execution Context, tugas terkait, dan ledger plan; `.agents/prompt-review.md`; `docs/ai-development-flow.md` §2.0 dan §7; `.agents/skills/orchestrator/SKILL.md`; katalog aturan frontend/backend yang relevan, testing policy, dan checklist review/auth yang diminta. Tabel SOP cocok dengan katalog: D11/S17 untuk retensi riwayat, D12–D14/S11 untuk lock, revision, dan replay, H06 untuk kontrak terpisah, serta D03 untuk transaksi. Test sidebar memeriksa urutan menu; test scope memeriksa dua permission tracking; perubahan mock kandidat mempertahankan ekspor `@/lib/api`. Empat route tracking di route tree cocok dengan route files yang dibaca. Postman memuat delapan endpoint, memakai variabel token dan slug, dan contoh data; tidak ditemukan token, password, atau secret nyata. Tidak ada tes atau gate yang dijalankan sesuai instruksi.

### Coverage (owasp.md)
- Idempotency: not found — slice tidak mengubah mutation implementation; contoh POST Postman mengirim `idempotency_key`, dan dokumentasi mensyaratkan replay dengan key dan body yang sama.
- Race conditions: not found — slice tidak mengubah write path; kontrak yang dibaca menyebut lock PO dan revision check untuk skenario dua operator mengedit bersamaan.
- N+1: not found — slice tidak mengubah service atau loader; route shipment yang dibaca memuat dua query independen melalui `Promise.all`, dan tidak menambah panggilan per baris.
- A01 Access control / API1 / API5 / API7: not found — route tree hanya mendaftarkan route; layout route memakai `requireTrackingAccess`, dan dokumentasi Postman menyebut tracking grant serta scope kategori. Tidak ada fetch URL pengguna.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan middleware, CORS, header keamanan, atau konfigurasi.
- A03 Supply chain: n/a — tidak ada perubahan dependency atau lockfile.
- A04 Cryptography: not found — nilai token Postman berupa variabel kosong; tidak ada token atau password tertanam.
- A05 Injection: not found — tidak ada perubahan SQL, rendering HTML, log, atau header.
- A06 Insecure design / API6: not found — test dan contoh request tidak mengubah alur bisnis; dokumentasi yang dibaca mencakup abuse case replay, stale revision, dan cancellation.
- A07 Authentication / API2: n/a — autentikasi dan pengelolaan kredensial tidak berubah.
- A08 Data integrity: not found — tidak ada perubahan mutation; dokumentasi menetapkan transaksi dan change journal untuk write.
- A09 Logging and alerting: n/a — tidak ada perubahan logging atau alerting.
- A10 Exceptional conditions: n/a — tidak ada perubahan error handling atau runtime path.
- API3 Object properties: not found — contoh payload berisi field tracking yang dapat dikirim operator; dokumentasi menyatakan actor dan nilai otoritatif dihitung server.
- API4 Resource consumption: not found — tidak ada perubahan route atau query; dokumentasi menyebut batas body 256 KiB dan `take` maksimum 100.
- API9 Inventory: not found — tidak ada route produksi baru pada slice; Postman menambahkan folder dokumentasi untuk endpoint tracking aplikasi.
- API10 Third-party APIs: n/a — tidak ada integrasi atau konsumsi API pihak ketiga yang berubah.

Limitations: Review dibatasi pada slice s12; implementasi backend di slice lain tidak diaudit ulang. Bagian koleksi Postman yang tidak berubah tidak diperiksa. Tes, gate, dan validasi Postman tidak dijalankan sesuai instruksi.
```

Disposition s12-F1: Accepted (low). Replace `(L193)` with `(L202)`; L193 is an unrelated folded lesson.

## Candidate lessons

- A shared rule file in `.agents/` changed inside a feature PR without the workflow-docs review of flow §2.0, and its lesson reference went stale after a renumber (s12-F1).
