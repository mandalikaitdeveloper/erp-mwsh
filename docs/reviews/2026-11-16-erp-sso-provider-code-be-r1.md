# CODE review be r1 — erp-sso-provider

- Reviewed commit: 0d84d8c8 (branch feature/erp-sso-provider-be), diff 5f1600eb..0d84d8c8, 7 slices of at most 10 files
- Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort medium, `codex exec -s read-only`, one new session per slice
- Builder: Claude Code (claude-sonnet-5-5) worker

## Slice b1

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium pada slice b1. Konfigurasi dan helper OIDC yang ditambahkan sesuai rencana; bukti security review mencatat PASS.

Findings:
- Tidak ada.

Coverage: [Certain] Membaca seluruh file pada diff b1, aturan backend yang relevan, checklist backend-code-review, backend-security-review, backend-auth, dokumentasi modul SSO, plan, serta bukti security review. Memeriksa integrity: idempotency tidak berlaku untuk stok, uang, atau dokumen; pertukaran kode sekali pakai dan counter Redis atomik; tidak ditemukan pola N+1 pada helper slice ini. OWASP: A01/API1/API5/API7 tidak ditemukan pada helper dan mount; A02/API8 konfigurasi issuer, URL authorize, dan signing key divalidasi saat startup; A03 supply chain diperiksa melalui bukti security review; A04 kriptografi menggunakan ES256 dan JWKS publik tanpa private member; A05 injection tidak ditemukan; A06/API6 sesuai alur OIDC yang direncanakan; A07/API2 limiter tersedia; A08 integritas kode sekali pakai dan counter diperiksa; A09 logging tidak ditambahkan helper ini; A10 penanganan kegagalan operasional berada pada caller; API3 tidak berlaku untuk helper; API4 limiter dan batas body token diperiksa pada route terkait; API9 route OIDC terdokumentasi; API10 tidak berlaku karena slice ini tidak menambahkan konsumsi API pihak ketiga. RFC 9700, OIDC Core 1.0, dan Back-Channel Logout 1.0 diperiksa; pembatasan PKCE, issuer, dan logout token konsisten dengan dokumentasi yang ditinjau ([RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html), [OIDC Core 1.0](https://openid.net/specs/openid-connect-core-1_0.html), [Back-Channel Logout 1.0](https://openid.net/specs/openid-connect-backchannel-1_0.html)).


## Slice b2

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan medium atau high. Ada satu temuan low: worker mengulang logout back-channel setelah respons permanen, padahal OIDC menyarankan agar permintaan tidak dikirim ulang kecuali kegagalan mungkin sementara.

Findings:
- id: b2-F1
  severity: low
  rule: -
  path: apps/api/src/modules/oidc/queue/sso-session.service.ts:161
  evidence: Semua respons selain 200/204 memicu error dan retry BullMQ hingga lima kali; konfigurasi retry ada di `apps/api/src/queues/sso-session.queue.ts`. Ini juga mengulang respons 400, yang menunjukkan permintaan tidak valid atau logout gagal. OIDC Back-Channel Logout §2.5 menyarankan pengiriman ulang hanya untuk kegagalan yang mungkin sementara dan melarangnya pada kondisi lain.
  fix: Tandai respons 4xx sebagai gagal permanen tanpa retry. Pertahankan retry untuk timeout, gangguan jaringan, dan respons server sementara.

Coverage: [Certain] Saya membaca diff tersimpan, seluruh berkas yang berubah, jalur layanan yang dipanggil, bukti security review, aturan backend dan testing, serta cakupan OWASP. Saya meninjau otorisasi, aktivitas mutasi, propagasi `fid`, transaksi dan retry pencabutan, idempotensi, kondisi race, N+1, kontrak, serta alur logout terhadap RFC 9700, OIDC Core 1.0, dan OIDC Back-Channel Logout 1.0. Tidak ada endpoint aplikasi baru pada slice ini; rute `/me/sso` tetap berada dalam pengecualian self-service dan pemeriksaan scope.


## Slice b3

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Satu temuan low: daftar aplikasi SSO tidak memiliki batas jumlah hasil.

Findings:
- id: b3-F1
  severity: low
  rule: D10
  path: apps/api/src/modules/application/me/sso/sso.service.ts:116
  evidence: `findMany` mengambil semua client SSO aktif tanpa `take` atau paginasi. Jika jumlah client bertambah, satu permintaan `/apps` membaca dan mengirim seluruh hasil.
  fix: Batasi jumlah client SSO yang dapat didaftarkan, atau tambahkan batas hasil yang jelas pada query.

Coverage: Idempotency: n/a, tidak ada posting dokumen, stok, atau uang. Race conditions: tidak ditemukan; pembuatan secret memakai row lock dan diuji paralel, revoke memakai guard. N+1: tidak ditemukan; `listApps` memakai satu query untuk client. OWASP A01/API1/API5/API7: tidak ditemukan; route admin memakai `requirePerm`, sementara route `/me` memfilter berdasarkan akun dan izin token; tidak ada fetch URL dari input request. A02/API8: tidak ditemukan pada slice. A03: n/a, tidak ada dependency baru pada slice. A04: secret SSO disimpan sebagai hash dan hanya dikirim saat dibuat. A05: query memakai Prisma atau tagged SQL; tidak ditemukan injeksi. A06/API6: tidak ditemukan. A07/API2: route memakai autentikasi ERP dan authorize dibatasi per akun. A08: mutasi mencatat activity log; tidak ditemukan masalah integritas pada slice. A09: tidak ditemukan secret dalam log. A10: kegagalan memakai error terstruktur atau handler aplikasi. API3: DTO memisahkan secret plaintext dari detail client. API4: temuan D10 di atas. API9: endpoint tercantum di `docs/modules/sso/api.md`. API10: n/a, slice ini tidak memanggil API pihak ketiga. RFC 9700: pencocokan `redirect_uri` exact dan PKCE `S256` diterapkan; lihat [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html). OIDC Core: authorize meminta `openid` dan nonce; lihat [OpenID Connect Core 1.0](https://openid.net/specs/openid-connect-core-1_0.html). Back-Channel Logout: tidak disentuh slice ini; lihat [OIDC Back-Channel Logout 1.0](https://openid.net/specs/openid-connect-backchannel-1_0.html).


## Slice b4

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice b4. Satu risiko low pada pembatasan autentikasi per IP sudah dicatat di rollout.

Findings:
- id: b4-F1
  severity: low
  rule: S15, API4
  path: apps/api/src/modules/oidc/token/token.controller.ts:7-12
  evidence: `clientIp` memakai alamat socket dan fallback `127.0.0.1`. Di balik reverse proxy, banyak pemanggil dapat berbagi alamat ini; mereka juga berbagi penghitung gagal autentikasi per IP. Security review mencatat risiko ini sebagai F5 dan rollout menyebut perubahan saat topologi proxy diketahui.
  fix: Saat topologi produksi diketahui, ambil alamat dari header proxy tepercaya dan pastikan proxy menghapus nilai header dari pemanggil.

Coverage:  


## Slice b5

Verdict: REVISE  
Summary: [Certain] Saya menemukan empat celah: dua pada pencabutan sesi, dan dua pada pembatasan tujuan logout. Sesi aplikasi dapat tetap hidup setelah logout ERP, dan pemeriksaan tujuan belum memenuhi S21.

Findings:
- id: b5-F1
  severity: medium
  rule: BR13, D12, T07
  path: apps/api/src/modules/oidc/token/token.service.ts:161
  evidence: Token service memeriksa refresh family pada baris 170–175, lalu membuat `SsoSession` pada baris 177–179 tanpa transaksi yang menyinkronkan kedua langkah itu dengan pencabutan family. Jika logout mencabut family setelah pemeriksaan, lalu job pengakhiran selesai sebelum sesi baru dibuat, sesi tersebut tidak ikut logout dan tetap berstatus aktif.
  fix: Sinkronkan pemeriksaan refresh family dan pembuatan `SsoSession` dengan transaksi pencabutan family. Tambahkan uji race yang mengatur urutan logout dan pertukaran kode, lalu pastikan tidak ada sesi aktif setelah pencabutan.
- id: b5-F2
  severity: medium
  rule: BR4, AB2
  path: apps/api/src/modules/oidc/token/token.service.ts:22, 104–112
  evidence: Pemetaan kode terpakai ke `sid` hanya disimpan selama 600 detik. `recordUse` juga menelan kegagalan Redis dan tetap menerbitkan token. Jika kode yang sama dipakai ulang setelah penanda kedaluwarsa atau gagal tersimpan, `endSessionOfUsedCode` tidak menemukan sesi pertama. Ini melanggar hasil yang diwajibkan AB2 dan rekomendasi pencabutan token pada [RFC 9700 §4.5](https://www.rfc-editor.org/rfc/rfc9700.html#section-4.5).
  fix: Jangan menerbitkan token sebelum pencatatan replay berhasil. Simpan hubungan kode dan sesi selama masa sesi yang relevan, atau gunakan mekanisme pencatatan persisten yang dapat menemukan dan mengakhiri sesi pertama.
- id: b5-F3
  severity: medium
  rule: S21
  path: apps/api/src/modules/oidc/queue/sso-session.service.ts:46–49
  evidence: `isBlockedAddress` memblokir loopback, link-local, alamat tertentu, dan multicast, tetapi mengizinkan rentang privat lain. Komentar menyebut alamat privat dipakai aplikasi internal; uji di `apps/api/src/test/oidc/queue/sso-session.queue.test.ts:317–318, 360–365` mengonfirmasi perilaku itu. S21 mensyaratkan alamat privat diblokir untuk URL dari setting.
  fix: Blokir seluruh rentang privat sesuai S21, atau batasi callback ke host dan alamat yang diizinkan secara eksplisit.
- id: b5-F4
  severity: medium
  rule: S21
  path: apps/api/src/modules/oidc/queue/sso-session.service.ts:77–83, 148–158
  evidence: `assertDeliverableHost` memeriksa hasil DNS, lalu `fetch(uri)` melakukan resolusi dan koneksi sendiri. DNS dapat berubah di antara dua langkah tersebut; komentar kode mengakui celah ini. Penyerang yang mengendalikan DNS untuk host callback dapat mengarahkan koneksi ke alamat terlarang setelah pemeriksaan.
  fix: Ikat koneksi ke alamat yang sudah diperiksa sambil mempertahankan hostname untuk TLS, atau terapkan pembatasan egress yang mencegah koneksi ke rentang terlarang.

Coverage: Idempotency: n/a, tidak ada posting stok, uang, atau dokumen. Race conditions: ditemukan pada pertukaran kode bersamaan dengan pencabutan sesi; pengakhiran berulang memiliki guard `ended_at` dan ID job deterministik. N+1: tidak ditemukan; penghapusan memakai batch dan pengiriman logout memakai `Promise.all` atas sesi yang dipilih. OWASP A01/API1/API5: tidak ada route aplikasi baru pada slice; SSO token memakai autentikasi klien. API7: ditemukan pada alamat privat yang diizinkan dan celah DNS rebinding. A02/API8: tidak ditemukan pada konfigurasi di slice. A03: tidak berlaku, tidak ada dependensi baru. A04: tidak ditemukan pada kode kriptografi yang ditinjau; signing dan secret hashing memakai helper yang ada. A05: tidak ditemukan; tidak ada SQL dinamis atau input ke header. A06/API6: ditemukan pada alur pencabutan sesi dan replay kode. A07/API2: autentikasi klien, pembatasan laju, PKCE, dan `GETDEL` diperiksa; celah replay tercatat di F2. A08: enqueue logout dilakukan setelah commit; kehilangan job saat Redis gagal adalah perilaku yang didokumentasikan di J02. A09: tidak ditemukan rahasia atau token pada log yang ditinjau. A10: ditemukan pada kegagalan pencatatan replay yang tetap mengizinkan token terbit. API3: tidak berlaku, slice ini tidak mengubah skema respons ERP. API4: batas waktu HTTP 5 detik dan konkurensi worker eksplisit; DNS lookup tidak memiliki batas waktu eksplisit. API9: tidak berlaku, slice tidak menambah route. API10: ditemukan pada tujuan HTTP eksternal di F3–F4.


## Slice b6

Verdict: REVISE  
Summary: [Certain] Logout dapat berlomba dengan refresh dan meninggalkan refresh token baru tetap aktif. Satu test keluarga sesi juga tidak membuktikan kasus keluarga milik akun lain.

Findings:
- id: b6-F1
  severity: high
  rule: D14
  path: apps/api/src/modules/auth/auth.service.ts:274
  evidence: `refresh` merotasi token dan membuat token baru dalam transaksi pada baris 175–201. `logout` membaca token lebih dahulu, lalu mencabut keluarga melalui `updateMany` tanpa transaksi atau lock bersama pada baris 260–278. Jika refresh mengunci token lama, membuat token baru, lalu logout menjalankan update saat transaksi refresh belum commit, update logout dapat menunggu dan melanjutkan dengan snapshot yang tidak melihat token baru. Logout kemudian berhasil, tetapi token refresh baru tetap aktif dan dapat membuat sesi ERP atau SSO baru. Test logout di `apps/api/src/test/auth/auth.sso-end.test.ts` hanya menguji operasi berurutan.
  fix: Serialkan rotasi dan pencabutan keluarga dengan lock atau guard keluarga yang sama. Tambahkan test race deterministik untuk refresh berbarengan dengan logout, lalu pastikan tidak ada token keluarga yang masih aktif.

- id: b6-F2
  severity: low
  rule: S05, T11
  path: apps/api/src/test/me/sso/sso.service.test.ts:217
  evidence: Test berjudul “another account's family” memakai nilai `fid` yang tidak pernah dibuat di database. Implementasi yang hanya memeriksa keberadaan keluarga pun akan menolak nilai tersebut, sehingga test tidak membuktikan bahwa `fid` terikat ke akun peminta.
  fix: Buat keluarga aktif untuk akun kedua, lalu pastikan `authorize` akun pertama menolak `fid` tersebut.

Coverage: Saya membaca seluruh delapan file test pada diff dan implementasi terkait authorize, autentikasi, logout, refresh, rate counter, serta antrean sesi. Idempotency: n/a, slice ini tidak mem-posting stok, uang, atau dokumen. Race conditions: ditemukan pada logout dan refresh (b6-F1). N+1: tidak ditemukan; `listApps` memakai query batch. A01 Access control / API1 / API5 / API7: tidak ditemukan pada jalur yang diperiksa; authorize memakai akun dari token dan tidak mengambil URL dari peminta. A02 Misconfiguration / API8: tidak ditemukan pada test yang diubah. A03 Supply chain: n/a, slice ini tidak mengubah dependensi. A04 Cryptography: tidak ditemukan pada secret dan signing tests yang diperiksa. A05 Injection: tidak ditemukan pada slice ini. A06 Insecure design / API6: ditemukan pada race sesi (b6-F1). A07 Authentication / API2: ditemukan pada race revokasi sesi (b6-F1). A08 Data integrity: ditemukan pada race revokasi sesi (b6-F1). A09 Logging and alerting: tidak ditemukan pada test audit dan secret yang diperiksa. A10 Exceptional conditions: tidak ditemukan pada penanganan enqueue gagal dan Redis gagal yang diuji. API3 Object properties: tidak ditemukan pada respons yang diuji. API4 Resource consumption: tidak ditemukan; test memeriksa rate limit dan batas body authorize. API9 Inventory: n/a, slice ini tidak mengubah endpoint. API10 Third-party APIs: n/a, slice ini tidak menambah panggilan keluar.


## Slice b7

Verdict: REVISE  
Summary: **[Certain]** Saya menemukan race saat token exchange bersamaan dengan pencabutan sesi ERP. Dua celah tambahan ada pada tes penjaga call site revocation dan batas fan-out job.

Findings:
- id: b7-F1
  severity: medium
  rule: D14
  path: apps/api/src/modules/oidc/token/token.service.ts:161
  evidence: Kode memeriksa `refreshToken` masih aktif di baris 161–175, lalu membuat `SsoSession` terpisah di baris 177–178. Jika pencabutan commit dan job selesai sebelum sesi dibuat, sesi satelit baru tidak masuk hasil job dan tetap hidup setelah ERP logout atau pencabutan keluarga.
  fix: Lakukan pemeriksaan keluarga aktif dan pembuatan `SsoSession` dalam transaksi yang terserialisasi terhadap pencabutan. Tambahkan tes interleaving yang memastikan sesi tidak terbit setelah pencabutan.
- id: b7-F2
  severity: low
  rule: T06
  path: apps/api/src/test/oidc/revocation-call-sites.test.ts:22
  evidence: Pemindai hanya mengenali pemanggilan bernama persis `refreshToken.updateMany` dengan teks `revoked_at: new Date()`. Penulisan memakai `tx.refreshToken`, `update`, atau nilai waktu dari variabel dapat luput, sehingga tes N5 tetap lolos tanpa enqueue.
  fix: Deteksi seluruh bentuk penulisan `revoked_at` pada model refresh token, lalu pastikan setiap jalur penulisannya mencapai enqueue secara langsung atau melalui helper.
- id: b7-F3
  severity: low
  rule: C05
  path: apps/api/src/modules/oidc/queue/sso-session.service.ts:100
  evidence: `sids` berasal dari `findMany` tanpa batas, lalu semua enqueue dijalankan serentak dengan `Promise.all`. Akun dengan banyak sesi aktif dapat memicu lonjakan operasi Redis saat suspend atau pencabutan massal.
  fix: Enqueue dalam batch terbatas setelah transaksi commit.

Coverage: **[Certain]** Saya membaca diff tersimpan untuk semua berkas slice, AGENTS.md, konteks produk, plan, aturan backend, testing policy, checklist review/auth/security, serta kode token dan worker yang dipanggil. Protokol dibandingkan dengan RFC 9700, OIDC Core 1.0, dan Back-Channel Logout 1.0: PKCE S256, audience, nonce ID token, event logout, `sid`/`sub`, dan larangan nonce pada logout token tercakup. Integritas: idempotensi dokumen tidak berlaku; race tercakup pada F1; N+1 query tidak ditemukan pada jalur yang diperiksa. OWASP: A01/API1/API5/API7—F1 dan F2 SSRF residual yang sudah dicatat; A02, A03, A05, A06/API6, A07/API2, A08, A09, A10, API3, API4—F3; A04 dan API10—tidak ada temuan pada cakupan ini; API9—tidak berlaku karena slice tidak menambah route publik atau katalog integrasi. S09 isolasi tenant tidak berlaku.


## Dispositions

- b6-F1 (high): accepted (user decision 2026-11-16: fix in this branch although the race exists on `main`). `logout` revokes the family with `updateMany` outside a transaction; a concurrent `refresh` inserts the new token in an uncommitted transaction, so the logout statement does not see it (READ COMMITTED). Fix: one transaction-scoped advisory lock per account (D14) in refresh, logout, every refresh revocation by account, and the `SsoSession` insert; deterministic race test.
- b5-F1 = b7-F1 (medium): accepted. Same fix: the token exchange re-checks the live family and inserts `SsoSession` under the account lock.
- b5-F2 (medium): partly accepted. Accepted: the token is not issued when the replay record fails (fail closed, 503). Rejected: the 600 s marker. The code itself lives 60 s and `GETDEL` makes it single use; a replay after 600 s is refused anyway, and RFC 9700 §4.5 says SHOULD revoke.
- b5-F3 (medium, S21): accepted with an S21 exception (user decision 2026-11-16): operator env allowlist `OIDC_BACKCHANNEL_ALLOWED_HOSTS`; only listed hosts may resolve to private addresses; loopback (outside the dev localhost rule), link-local, metadata, and multicast stay blocked; no redirect.
- b5-F4 (medium): accepted. Pin the connection to the checked address (custom `lookup`), keep the hostname for TLS SNI and certificate checks. Removes the rebinding residual risk of ADR 0006.
- b2-F1 (low): accepted. A 4xx answer ends the delivery as FAILED without retry; timeouts, network errors, and 5xx retry.
- b3-F1 (low): accepted. `listApps` takes at most 100 rows.
- b4-F1 (low): rejected as a duplicate of security F5, deferred in the plan Rollout note.
- b6-F2 (low): accepted. The test creates a live family for a second account.
- b7-F2 (low): accepted. The call-site scanner matches every `refreshToken.update`/`updateMany` write of `revoked_at` through any client (`prisma`, `tx`, `db`).
- b7-F3 (low): accepted. Enqueue end jobs in chunks of 100 (C05).

Verdict r1: REVISE (1 high, 4 medium open).

## Candidate lessons

- A design that relies on a revocation (BR13) must check that the revocation itself is atomic against the code that creates new rows (b6-F1).
- An SSRF check must pin the resolved address to the connection; a check-then-fetch leaves DNS rebinding open (b5-F4).
