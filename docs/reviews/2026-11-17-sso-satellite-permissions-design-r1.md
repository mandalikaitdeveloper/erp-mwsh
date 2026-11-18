# SSO satellite permissions — DESIGN review r1

- Reviewed commit: 0ca5032bd
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, read-only
- Target: docs/modules/sso/ delta, docs/modules/rbac/ui.md, ADR 0006 addendum

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Desain logout belum menetapkan validasi token dan perlindungan yang cukup untuk endpoint yang mencabut sesi ERP. [Certain] Ada konflik perilaku redirect dan cakupan QA belum mencakup aturan baru.

Findings:
- id: F1
  severity: high
  rule: S01, S05
  path: docs/modules/sso/flow.md:52-56
  evidence: Alur hanya menyebut verifikasi ES256 dan `iss`, lalu memakai `sid` untuk mencabut `erp_family_id`. Desain tidak mensyaratkan `aud` cocok dengan client aktif yang dikenal atau sesi yang ditemukan, tidak membatasi usia token kedaluwarsa, dan tidak menjelaskan penolakan algoritme selain ES256. AC30 hanya menguji tanda tangan dari kunci lain.
  fix: Tetapkan validasi `iss`, `aud` terhadap client yang dikenal dan sesi terkait, `sid`, serta algoritme yang diizinkan. Tentukan batas usia `id_token_hint` kedaluwarsa dan tambahkan AC untuk token dengan `aud` tidak dikenal, token terlalu lama, `sid` tak dikenal, serta sesi yang sudah berakhir.

- id: F2
  severity: medium
  rule: -
  path: docs/modules/sso/README.md:184; docs/modules/sso/api.md:62-64
  evidence: BR20 mengatakan target tidak valid menampilkan halaman logout dan tidak melakukan redirect. API menyebut fallback 302 ke `/login`, sedangkan flow juga menetapkan 302 ke ERP `/login`. Ketiganya menetapkan perilaku berbeda untuk kondisi yang sama.
  fix: Samakan BR20, API, flow, dan AC31 pada satu perilaku fallback. Nyatakan URL fallback dan apakah pengguna melihat halaman logout.

- id: F3
  severity: medium
  rule: S02
  path: docs/modules/sso/api.md:43-48; docs/modules/sso/README.md:224-227
  evidence: Endpoint logout dirancang menulis activity log, tetapi tidak ada AC yang memeriksa log untuk logout berhasil, token tidak valid, atau `sid` tak dikenal. QA scope tetap hanya mencakup AC1–AC22 dan BR1–BR17 (README baris 229).
  fix: Tambahkan AC untuk audit logout dan perluas QA scope agar mencakup BR18–BR20 serta AC23–AC31.

- id: F4
  severity: medium
  rule: -
  path: docs/modules/sso/README.md:182, 219-223; docs/modules/sso/api.md:61-64
  evidence: BR18 mengambil semua kunci Jabatan yang cocok dengan prefix audience. Desain tidak menetapkan apakah kunci harus terdaftar, bagaimana menangani kunci lama atau tak terdaftar dengan prefix `drp:`, atau batas ukuran klaim. AC26 hanya menguji API menolak `drp:unknown`, bukan perilaku klaim. Penanganan `is_system` juga hanya diuji saat tidak memiliki kunci DRP.
  fix: Nyatakan bahwa `app_permissions` hanya memuat kunci terdaftar untuk aplikasi yang cocok. Tetapkan batas jumlah atau ukuran klaim, perilaku `is_system` dengan kunci DRP, serta AC untuk kasus tersebut.

- id: F5
  severity: medium
  rule: -
  path: docs/modules/sso/README.md:330-345; docs/product-context.md:34
  evidence: Klarifikasi Q18 mengganti arti DRP menjadi “Distribution Requirements Planning”, sementara konteks produk kanonis masih mendefinisikannya sebagai “Delivery Resource Planning”. Dokumen desain menyebut penggantian Q6/Q15, tetapi tidak mencatat pembaruan konteks kanonis.
  fix: Selaraskan arti DRP di `docs/product-context.md` dan dokumentasi terkait, atau nyatakan keputusan perubahan istilah pada sumber kanonis.

- id: F6
  severity: medium
  rule: -
  path: docs/modules/sso/README.md:182; docs/modules/rbac/ui.md:5
  evidence: Empat kunci DRP ditampilkan dalam scope tersendiri dengan kontrol level yang sama seperti scope lain. Desain tidak menetapkan level dan dependensi kunci DRP, padahal registry level dan dependensi merupakan data konfigurasi RBAC yang terpisah.
  fix: Catat level dan dependensi untuk empat kunci DRP, termasuk apakah `clean` dan `manage` memerlukan `read`.

Coverage: Diff `/tmp/drp-foundation/erp-design-r1.diff`; `AGENTS.md`; `docs/product-context.md`; bagian BR15, BR18–BR20, AC23–AC31, QA scope, klarifikasi, dan Ready di `docs/modules/sso/README.md`; `docs/modules/sso/api.md`; `docs/modules/sso/flow.md`; baris scope DRP di `docs/modules/rbac/ui.md`; addendum ADR 0006; aturan backend, frontend, security review, dan pola UI; sumber registry, level, dependensi, token service, discovery, route OIDC, sesi dan queue SSO, model Prisma, validasi SSO integration client, permission scopes frontend; serta kontrak logout DRP di `docs/modules/auth/api.md` dan `flow.md`.

Limitations: Saya tidak memeriksa perilaku implementasi baru karena perubahan yang ditinjau adalah desain. Saya tidak membaca bagian lain dari dokumentasi DRP di luar kontrak ERP, dan tidak menjalankan tes atau gate sesuai instruksi.
## Dispositions

- F1 (high): accepted. BR20 lists the hint checks (`ES256` + JWKS `kid`, `iss`, `aud` = known
  client, `iat` ≤ 24 h, `sid` of that client and `sub`); AC30 covers each refusal; api.md and
  flow.md updated. The 24 h limit is [Guessing], recorded in Clarifications.
- F2 (medium): accepted. One fallback in BR20, api.md, flow.md, AC31: 302 to the ERP web `/login`.
- F3 (medium): accepted. AC33 checks the activity log row; AC30 checks that a refused hint writes
  none; QA scope extended to AC23–AC36 and BR18–BR20.
- F4 (medium): accepted. BR18 filters by the registry; AC34 (retired key left out), AC35
  (`is_system` with a DRP key); the claim is bounded by the app's registry module.
- F5 (medium): accepted. A plan task changes `docs/product-context.md:40`; recorded in
  Clarifications.
- F6 (medium): accepted. Levels and dependencies mirror `activity_log:*` and
  `system:integration:*` (`permission-levels.ts:35-48`, `permission-dependencies.ts:11-24`);
  AC36; rbac ui.md row updated.
