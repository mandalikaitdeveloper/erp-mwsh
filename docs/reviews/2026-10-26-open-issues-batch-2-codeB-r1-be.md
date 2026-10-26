# CODE review §B r1 slice be — open issues batch 2 Part B

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5). Reviewed commit: `0c90807f`. Diff: `git diff c5f2818a..0c90807f`, slice list in the prompt.

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] `listApprovals` dan `viewer_can_decide` mempercayai `actor.is_system` dari token, sementara aturan mensyaratkan status Position dari database. Token lama setelah penurunan akses dapat membuka seluruh inbox dan menampilkan tombol keputusan; endpoint keputusan tetap memeriksa hierarki dari database.

Findings:
- id: F1
  severity: medium
  rule: S05, S20, BR3, BR5, AC9, AC10
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1903
  evidence: Jika akun diturunkan dari system Position saat token `is_system: true` masih berlaku, inbox melewati `eligibleSubmitterEmails` dan mengembalikan semua PO. Baris 1518 juga menandai detail layak diputuskan tanpa memeriksa Position terkini di database. Ini berbeda dari endpoint keputusan yang memeriksa Position melalui `lockDecisionParties`.
  fix: Gunakan `eligibleSubmitterEmails` untuk seluruh aktor inbox, termasuk system. Untuk detail, tentukan kelayakan system dari data Position di database, bukan klaim token.

Coverage: Idempotency — n/a, tidak ada posting baru. Race conditions — ditemukan dan diuji: lock Division, PO, akun, dan Position; held-lock tests memeriksa perubahan Role dan Division. N+1 — tidak ditemukan: review manual, inbox mengambil daftar eligible sekali per request; detail membaca sekali per PO. A01 Access control / API1 / API5 / API7 — F1 ditemukan; hierarchy keputusan, kategori permission, dan SoD diperiksa; tenant n/a; tidak ada fetch URL pengguna. A02 Misconfiguration / API8 — tidak ditemukan; tidak ada perubahan route, CORS, atau header. A03 Supply chain — n/a, tidak ada dependency baru. A04 Cryptography — n/a, tidak ada perubahan credential atau kriptografi. A05 Injection — tidak ditemukan; SQL bertag, tidak ada sort atau sink HTML baru. A06 Insecure design / API6 — F1 ditemukan; abuse cases dan aturan integritas diperiksa. A07 Authentication / API2 — n/a, autentikasi tidak berubah. A08 Data integrity — tidak ditemukan; keputusan memakai transaksi, status, versi, dan SoD yang ada. A09 Logging and alerting — tidak ditemukan; activity log keputusan tetap ada; alerting di luar perubahan ini. A10 Exceptional conditions — tidak ditemukan; penolakan hierarki memakai `ForbiddenError`. API3 Object properties — tidak ditemukan; hanya boolean opsional ditambahkan. API4 Resource consumption — tidak ditemukan; inbox tetap paged dan daftar email dibatasi data akun. API9 Inventory — n/a, tidak ada route baru. API10 Third-party APIs — n/a, tidak ada panggilan pihak ketiga baru.
Limitations: Tidak menjalankan test atau gate sesuai instruksi. Membaca laporan hasil author dan security evidence sebagai bukti sekunder; tidak memverifikasi ulang hasilnya. Tidak menjalankan browser.



## Dispositions

- F1 (medium, S05/BR5): accepted. `listApprovals` now always calls `eligibleSubmitterEmails`, which reads the system bypass from the approver's Position in the database; the detail flag relies on `canDecide`, which does the same. Test `a stale system claim in the token` failed first (the inbox returned the other Division's PO for a ranked account with `is_system: true` in the token), then passes. `src/test/purchase` + `src/test/rbac` 647 pass.
