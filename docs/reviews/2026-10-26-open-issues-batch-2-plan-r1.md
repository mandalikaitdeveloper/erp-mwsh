# PLAN review r1 — open issues batch 2

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-fable-5-1). Reviewed commit: `e75c2f0a`.

## Reviewer reply

Verdict: REVISE  
Summary: N2 bisa gagal saat nomor terakhir dialokasikan, dan rollout bisa membuat allocator lama dan baru memilih nomor sama. Keduanya perlu ditangani sebelum implementasi.

Findings:
- id: F1
  severity: medium
  rule: D13
  path: docs/plans/2026-10-26-open-issues-batch-2.md:56-58
  evidence: N2 membatasi `next_value` hingga `100000`, lalu mengembalikan `next_value - 1`. Saat nilai tersimpan `100000`, increment menghasilkan `100001`, melanggar CHECK sebelum kode dapat mengembalikan `STOCK_DOCUMENT_SEQUENCE_EXHAUSTED`. Nilai nomor `100000` tidak dapat dialokasikan dengan pola SQL ini.
  fix: Selaraskan batas CHECK, kondisi `WHERE`, nilai hasil, dan nomor maksimum. Tambahkan verifikasi untuk alokasi terakhir dan permintaan setelah batas habis.
- id: F2
  severity: medium
  rule: D14
  path: docs/plans/2026-10-26-open-issues-batch-2.md:120-129
  evidence: Migration mengisi sequence dari nomor terbesar, sementara allocator lama memakai advisory lock dan membaca tabel dokumen (reject.service.ts:100-112). Selama migration sudah diterapkan tetapi instance lama masih melayani request, allocator lama dan baru dapat memilih nomor yang sama; constraint unik menggagalkan salah satu posting.
  fix: Tentukan rollout yang mencegah allocator lama berjalan bersamaan dengan allocator baru, atau buat transisi yang menjaga koordinasi keduanya. Verifikasi skenario overlap deployment.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, plan lengkap; semua file kode yang diminta; rule catalogs BE/FE, DESIGN, testing policy, discovery; checklist backend/frontend code review, security review, auth; integritas dan OWASP coverage di bawah. Tidak menjalankan test atau gate.

### Coverage (owasp.md)
- Idempotency: found: N2 mempertahankan replay check sebelum dan di dalam transaksi B; test verifikasi belum menyebut parallel replay dengan key sama.
- Race conditions: found: F2; skenario overlap allocator lama dan baru belum ditangani.
- N+1: not found: plan menyebut agregasi/query pattern yang ada; belum menetapkan batas batch purge.
- A01 Access control / API1 / API5 / API7: not found: T5 merencanakan 401/403 dan guard service; tidak ada URL dari input user. Tenant n/a (S09).
- A02 Misconfiguration / API8: n/a: tidak ada perubahan konfigurasi keamanan atau route publik yang direncanakan.
- A03 Supply chain: n/a: tidak ada perubahan dependency.
- A04 Cryptography: n/a: tidak ada perubahan autentikasi, secret, atau kriptografi.
- A05 Injection: not found: SQL backfill ditinjau secara konsep; query ditagihkan sesuai rencana R010.
- A06 Insecure design / API6: found: F1; batas sequence tidak konsisten.
- A07 Authentication / API2: n/a: tidak ada perubahan login atau credential.
- A08 Data integrity: found: F2; rollout dapat bentrok pada nomor dokumen.
- A09 Logging and alerting: not found: rencana job belum menetapkan pemeriksaan logging/alerting; tidak cukup bukti untuk finding.
- A10 Exceptional conditions: found: F1; batas habis dapat menjadi pelanggaran CHECK, bukan error domain yang direncanakan.
- API3 Object properties: not found: T5 memvalidasi actor dan kontrak; pemetaan response perlu diverifikasi saat implementasi.
- API4 Resource consumption: not found: purge belum menyebut batas batch; belum cukup bukti dampak.
- API9 Inventory: n/a: tidak menambah route publik atau integrasi.
- API10 Third-party APIs: n/a: tidak mengubah konsumsi API pihak ketiga.

Limitations: Review terbatas pada rencana dan kode lokal yang diminta. SQL migration, implementasi, hasil test, dan gate belum tersedia.

## Dispositions

- F1 (medium, D13): accepted. The allocator guard is now `WHERE next_value <= 99999`, so the stored value stays inside `CHECK (1..100000)`; the last number of a month is `99999`. T9 verifies the last allocation and the exhausted error. Plan N2 updated.
- F2 (medium, D14): accepted. The deploy order is now in N2 (stop API and worker, `migrate deploy`, start the new build; never both builds at once) and T13 documents it. No code mitigation: the old allocator is removed by the same release.
- Coverage notes (parallel replay, purge batch bound): accepted. T9 adds a same-key parallel replay case; N6 bounds a purge run to 200 rows and T12 tests it.
