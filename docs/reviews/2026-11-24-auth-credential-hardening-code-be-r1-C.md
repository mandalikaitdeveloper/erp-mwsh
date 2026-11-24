# CODE review r1 slice C — auth-credential-hardening (be track)

- Reviewer: Codex CLI 0.172.0, `gpt-6-luna`, effort `high`, `codex exec -s read-only`
- Reviewed commit: 591e4e4aa (diff 5b3c2fa54..591e4e4aa, slice C)
- Verdict: REVISE

## Reviewer reply

```text
Verdict: REVISE  
Summary: [Certain] SQL dan alur rekonsiliasi sesuai sebagian besar BR6, BR6a–BR6d. Namun batas kerja 10.000 sesi per run belum diuji, dan dua klaim tentang log serta lock renewal tidak sepenuhnya sesuai perilaku kode.

Findings:
- id: F1
  severity: medium
  rule: T01, S22, C05
  path: apps/api/src/test/oidc/queue/sso-reconcile.test.ts:293
  evidence: Tes memeriksa registrasi job dan pola jadwal, tetapi tidak menguji BR6b bahwa satu run berhenti setelah 10 batch × 1.000 sesi dan run berikutnya melanjutkan sisanya. Kode membatasi loop di `sso-session.service.ts:289-301`, tetapi batas beban tersebut belum dijaga tes.
  fix: Tambahkan tes integrasi yang membuktikan batas 10 batch per run dan bahwa run berikutnya memproses sesi yang tersisa.

- id: F2
  severity: low
  rule: J01, J03, S22
  path: apps/api/src/modules/oidc/queue/sso-reconcile.worker.ts:35-37
  evidence: Jika worker tertahan lebih dari TTL 120 detik, lock dapat kedaluwarsa. Renewal yang mengembalikan `false` atau melempar error diabaikan, sehingga run kedua dapat mengambil lock sementara run pertama masih berjalan. Update kondisional dan ID job menghindari efek ganda, tetapi kedua run tetap melakukan query dan pekerjaan bersamaan.
  fix: Hentikan atau batalkan pekerjaan saat renewal gagal atau tidak lagi memiliki lock; uji skenario kehilangan lock.

- id: F3
  severity: low
  rule: J05
  path: docs/reviews/2026-11-24-auth-credential-hardening-be-security.md:167
  evidence: Bukti keamanan menyatakan reconciler mencatat hasil melalui `attachWorkerLogging`. Fungsi itu hanya mencatat registrasi worker, error, dan job gagal (`apps/api/src/worker.ts:41-55`); tidak ada log untuk hasil job yang berhasil. Diagram alur SSO juga menyebut log `ended n`.
  fix: Tambahkan log hasil pada event `completed`, atau koreksi klaim bukti dan diagram bila log sukses bukan kebutuhan.

Coverage: Membaca `AGENTS.md`, plan BR6–BR6d, AC11–AC13, AC21–AC22, AC24–AC25, AC27–AC29, catatan N4; bagian rekonsiliasi di `docs/modules/sso/data.md` dan `flow.md`; ADR 0010; seluruh berkas slice C: `config/queue.ts`, `sso-reconcile.worker.ts`, `sso-session.service.ts`, `sso-session.queue.ts`, `worker.ts`, `sso-reconcile.test.ts`, dan security evidence. Mencocokkan katalog aturan backend serta checklist `backend-code-review`, `backend-security-review`, `backend-auth`, termasuk D04, D09, J01–J09, T01, T04, T07–T11 dan semua baris OWASP berikut:
- Idempotency: tidak ditemukan efek bisnis POST; `ended_at IS NULL` dan ID `sid` memberi idempotensi untuk end dan enqueue.
- Race conditions: `UPDATE … WHERE ended_at IS NULL RETURNING sid` serta tes AC13; lock order `lockAccountSessions → RBAC_GRANT` tidak diubah slice ini. Risiko lease hilang tercatat di F2.
- N+1: tidak ditemukan; query dibatasi per batch, loop enqueue memakai chunk.
- A01 / API1 / API5 / API7: tidak berlaku untuk route atau otorisasi baru; worker tidak mengambil URL dari payload. Multi-tenant n/a (S09).
- A02 / API8: tidak ditemukan perubahan konfigurasi route, CORS, atau header.
- A03: tidak ada dependency baru.
- A04: tidak ada perubahan kriptografi atau penyimpanan credential pada slice ini.
- A05: tidak ditemukan; SQL memakai tagged template dan `Prisma.join`.
- A06 / API6: tidak ada alur bisnis baru; jadwal reconciler dan batas batch diperiksa.
- A07 / API2: tidak ada perubahan autentikasi route.
- A08: enqueue tetap setelah commit; reconciler memulihkan enqueue yang hilang. Tidak ada outbox terpisah.
- A09: klaim log hasil sukses dalam security evidence tidak didukung kode; F3.
- A10: lock dilepas dalam `finally`; kesalahan renewal ditelan, seperti dicatat F2.
- API3: tidak ada DTO atau respons route baru.
- API4: batas 10 × 1.000 terlihat di kode, tetapi belum diuji; F1.
- API9: tidak ada route atau inventaris API baru.
- API10: tidak ada pemanggilan pihak ketiga baru; pengiriman back-channel tetap memakai implementasi yang ada.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak menjalankan `git`; hasil EXPLAIN dan verifikasi author tidak direproduksi.```

## Dispositions

| Finding | Severity | Disposition | Change |
|---|---|---|---|
| F1 | medium | Accepted | Test: one run stops after 10 batches of 1,000; the next run ends the rest (BR6b) |
| F2 | low | Accepted | The run stops when a lock renewal fails or no longer holds this run's token; test for the lost-lock case |
| F3 | low | Accepted | The reconciler writes one info log with the ended and redelivered counts after a run, matching `docs/modules/sso/flow.md`; the evidence claim then holds |
