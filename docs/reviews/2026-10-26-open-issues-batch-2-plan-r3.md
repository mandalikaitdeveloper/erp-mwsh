# PLAN review r3 — open issues batch 2

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-fable-5-1). Reviewed commit: `4cdc76e7`. Earlier rounds: `…-plan-r1.md`, `…-plan-r2.md`.

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Perbaikan temuan R2 terverifikasi pada commit `4cdc76e7`. Plan belum menjadwalkan gate keamanan FE dan gate akhir backend serta frontend yang diwajibkan repo.

Findings:
- id: F1
  severity: medium
  rule: -
  path: `docs/plans/2026-10-26-open-issues-batch-2.md:98-113`
  evidence: T1–T12 memuat test terpilih, typecheck, dan gate kontrak, tetapi tidak menetapkan `frontend-security-review` untuk perubahan `apps/web`, atau gate akhir `apps/api`, `apps/web`, `check:parity`, dan `check:security`. T13 hanya memvalidasi Postman. Definition of done di `AGENTS.md` mewajibkan gate tersebut; tanpa tugas dan urutan verifikasi, plan belum menjamin syarat selesai.
  fix: Tambahkan langkah verifikasi akhir setelah implementasi dan sebelum CODE review. Tetapkan gate backend, frontend, parity, security, serta bukti security review FE dan BE yang berlaku.

Coverage:

- Plan commit: `4cdc76e7`; perubahan F1–F3 R2 diverifikasi.
- Dibaca: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, plan lengkap, review R1/R2.
- Kode dibaca: router, route error, shell route, DataTable, grid, division schema/route/controller/service, reject route/service, purchase sequence allocator, activity-log processor/queue, Prisma models.
- Checklist/rules dibaca: backend/frontend rule index, OWASP, DESIGN, testing policy, discovery, backend/frontend code review, backend/frontend security review, backend-auth, frontend-auth.
- N2: `99999` dialokasikan saat nilai tersimpan `99999`; panggilan berikutnya tidak mendapat row dan menghasilkan error. Backfill mengambil prefix serta periode dari format `RJF-YYYYMM-NNNNN` dan `RJR-YYYYMM-NNNNN`. Rollout menghentikan API/worker sebelum migrasi; tidak ada overlap versi.
- #114: plan meneruskan actor ke service, menguji `403` tanpa permission dan bypass `is_system`; route tetap memakai `requireAnyPerm`.
- #136: pengecekan total berada setelah lock dokumen yang sudah ada; purger dibatasi batch 200 dan membaca satu batch sebelum operasi per baris.
- N1: rantai `h-dvh`, `min-h-0`, batas tinggi scroll, dan footer sticky ditetapkan; dua ukuran viewport disebut untuk bukti visual.
- Integritas: idempotency memiliki replay paralel; race allocation dan rollout memiliki skenario; N+1 purger memiliki satu batch read serta operasi S3/update per row.
- OWASP coverage:

### Coverage (owasp.md)
- Idempotency: found: N2 mempertahankan replay sebelum dan dalam transaksi; T9 menguji replay paralel dengan key sama, kegagalan setelah alokasi, dan gap.
- Race conditions: found: T9 menguji alokasi paralel; N2 dan T13 menetapkan rollout tanpa dua versi berjalan bersamaan; T11 memakai lock dokumen untuk batas lampiran.
- N+1: not found: N6 menetapkan satu batch read maksimal 200 rows; operasi S3 dan update per row. Implementasi belum tersedia untuk pemeriksaan.
- A01 Access control / API1 / API5 / API7: found: T5 menguji scope visibility dan 401/403; T7 menetapkan gating UI. SSRF n/a: tidak ada URL outbound dari input pengguna. Tenant n/a (S09).
- A02 Misconfiguration / API8: not found: tidak ada perubahan CORS, headers, atau route publik yang direncanakan.
- A03 Supply chain: n/a: tidak ada perubahan dependency.
- A04 Cryptography: n/a: tidak ada perubahan autentikasi atau kriptografi.
- A05 Injection: found: N2 menetapkan SQL backfill dan format regex; implementasi SQL belum tersedia untuk verifikasi.
- A06 Insecure design / API6: found: T9 mencakup replay dan exhausted sequence; T11 mencakup cap total; T12 mencakup kegagalan delete S3 dan retry.
- A07 Authentication / API2: found: T5 menetapkan tes 401 dan 403; tidak ada perubahan login atau refresh.
- A08 Data integrity: found: migrasi sequence mempertahankan prefix dan unik dokumen; purger menandai objek terhapus tanpa menghapus tombstone.
- A09 Logging and alerting: found: N6 mensyaratkan log jumlah purge; alerting tidak memiliki rule repo yang berlaku.
- A10 Exceptional conditions: found: T9 menguji sequence habis dan gap; T12 menguji kegagalan delete S3.
- API3 Object properties: found: T5 mensyaratkan mapped DTO dan actor authorization; implementasi belum tersedia untuk verifikasi.
- API4 Resource consumption: found: N6 membatasi purge 200 rows per run; T12 memakai batas upload yang ada; perubahan API list cap tidak direncanakan.
- API9 Inventory: n/a: tidak ada route publik atau integrasi baru.
- API10 Third-party APIs: found: T12 menguji S3 delete gagal dan retry; konsumsi API pihak ketiga lain tidak berubah.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Implementasi, migration SQL, keamanan runtime, dan bukti visual belum tersedia untuk ditinjau.



## Dispositions

- F1 (medium): accepted in form, with one correction. `feature-plan` rule 6 and flow §7 keep gates out of the task table, so the fix is a `## Gates` section that lists the security reviews, `backend-verify`, `frontend-verify`, parity, `check:security`, the CODE review, and `branch-finish` in order, after the last task of each part. The task table is unchanged.
