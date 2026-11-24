# CODE review be r1 slice b — data-retention

Reviewed commit: 4b6c80b60 (slice b of git diff 93084acf0..4b6c80b60, `/tmp/data-retention/review-be-b.diff`) · Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort high, read-only

## Reply

Verdict: REVISE  
Summary: [Certain] Kueri baru sesuai BR31 dan perbandingan waktunya memakai bentuk UTC yang direncanakan. Satu tes account revocation sekarang dapat lolos hanya karena keluarga refresh tidak memiliki baris hidup, sehingga tidak lagi memastikan penyebab revokasinya.

Findings:
- id: F1
  severity: medium
  rule: T11
  path: apps/api/src/test/oidc/queue/sso-reconcile.test.ts:142
  evidence: Tes AC11 membuat sesi tanpa baris refresh keluarga sebelum merekonsiliasi. Dengan predikat baru di `sso-session.service.ts:266-270`, sesi itu tetap berakhir meski kondisi `sessions_revoked_at` dihapus, karena keluarga tidak memiliki baris hidup. Tes ini tidak lagi menjaga kasus account revocation yang dimaksud.
  fix: Tambahkan baris refresh hidup untuk keluarga sesi sebelum memberi cap revokasi pada tes AC11. Pastikan tes tetap mengharapkan sesi berakhir dan satu pengiriman logout.

Coverage: Diff tersimpan `/tmp/data-retention/review-be-b.diff`; file lengkap di commit `4b6c80b60`: `apps/api/src/modules/oidc/queue/sso-session.service.ts` dan `apps/api/src/test/oidc/queue/sso-reconcile.test.ts`; `AGENTS.md`, `CLAUDE.md`, plan T10/N3, SSO README dan `data.md`, backend rules, code/security review skills, testing policy, serta security evidence. Saya memeriksa seluruh file berubah, termasuk tes, serta konteks refresh-token dan act-as yang relevan.

- Idempotency: not found; end memakai `ended_at IS NULL`, dan pengiriman memakai ID sesi yang deterministik.
- Race conditions: not found; klaim sesi tetap berupa update bersyarat. Kueri baru membaca keluarga, tanpa pola check-then-act baru.
- N+1: not found; satu kueri SQL memakai `NOT EXISTS` pada indeks `refresh_tokens(family_id)`.
- A01 Access control / API1 / API5 / API7: n/a; tidak ada route atau input pengguna baru.
- A02 Misconfiguration / API8: not found; tidak ada perubahan konfigurasi atau deployment surface.
- A03 Supply chain: n/a; tidak ada perubahan dependensi.
- A04 Cryptography: n/a; tidak ada perubahan kriptografi atau penyimpanan kredensial.
- A05 Injection: not found; SQL memakai tagged template dan `take` terikat.
- A06 Insecure design / API6: not found; perilaku expiry cocok dengan BR31; tes AC12 kini memiliki baris keluarga hidup.
- A07 Authentication / API2: not found; validasi token dan rotasi tidak berubah. Act-as diblokir dari alur otorisasi SSO.
- A08 Data integrity: not found; update akhir sesi tetap idempoten.
- A09 Logging and alerting: n/a; tidak ada perubahan log atau alert.
- A10 Exceptional conditions: not found; tidak ada jalur error atau penanganan respons baru.
- API3 Object properties: n/a; tidak ada perubahan body, DTO, atau respons.
- API4 Resource consumption: not found; batch tetap dibatasi dan subkueri memakai indeks keluarga.
- API9 Inventory: n/a; tidak ada route, worker, atau queue baru di slice ini.
- API10 Third-party APIs: n/a; tidak ada panggilan pihak ketiga baru.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Bukti hasil `EXPLAIN (ANALYZE, BUFFERS)` yang diminta T10 tidak tercantum dalam plan atau security evidence yang diperiksa, jadi performa kueri pada 10.000 sesi belum dapat diverifikasi.
## Dispositions

- F1 (medium): ACCEPTED. `sso-reconcile.test.ts:142` (AC11) passes through the new BR31 cause alone. Fix dispatch: every test whose intent is a non-expiry cause (account revocation, role revocation, revoked family, hard delete stays as is) seeds a live family row first.
