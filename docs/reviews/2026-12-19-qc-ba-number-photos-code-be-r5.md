# CODE review be r5: QC BA number and defect photos

Date: 2026-12-19
Reviewer: codex `gpt-6.3-astra`, effort high, read-only
Builder: Claude Code (`claude-opus-5-5`)
Reviewed commit: `1de6ac25f` (delta `c31180708..1de6ac25f`)
Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (track be)
Verdict: APPROVED (F15 and F16 of r4 fixed; F7 stays deferred)

## Reply

Verdict: APPROVED

Summary: [Certain] F15 dan F16 sudah diperbaiki pada `1de6ac25f`. Delta putaran 5 tidak menambahkan cacat baru. F7 tetap ditunda sesuai keputusan sebelumnya.

Findings: Tidak ada.

Coverage: [Certain] Saya memeriksa delta `c31180708..1de6ac25f` dan membuka kedua berkas yang berubah. Hash kedua berkas cocok dengan delta.

- `apps/api/src/test/qc/incoming/incoming.decision-defects.test.ts`
- `docs/reviews/2026-12-19-qc-ba-number-photos-code-be-r4.md`
- `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, rencana lengkap, rekaman r1 dan disposisi r2–r4.
- README BR48–BR53, AC60–AC74, AB23–AB26, SOP decisions, dan bagian API terkait.
- Katalog backend G/C/A/E/D/H/S/J/T, kebijakan pengujian, serta checklist code review, security review, dan authorization.
- Jalur terkait untuk pembentukan identitas aktor, audit, replay, transaksi, lock, dan imutabilitas foto.

| Temuan | Hasil pemeriksaan |
|---|---|
| F15 | Diperbaiki. `incoming.decision-defects.test.ts:537–544` memeriksa satu keputusan dan enam foto dari database setelah replay selesai. Pemeriksaan nama foto dan pembersihan objek sementara tetap ada. |
| F16 | Diperbaiki. Baris 385–401, 501, dan 583–587 mengambil `idempotency_scope`, `actor_id`, dan `actor_email` dari event yang sama. Tes rute membandingkan ketiga nilai pada kedua event. |
| F7 | Tetap ditunda. Delta tidak mengubah jalur perhitungan hash tersebut. |

### Coverage (owasp.md)
- Idempotency: not found — key, scope, hash, hasil pertama, jumlah keputusan, dan jumlah foto setelah replay diperiksa.
- Race conditions: not found — tes menunggu lock Incoming, melepasnya, lalu memeriksa satu keputusan, enam foto tersimpan, dan pembersihan enam objek sementara.
- N+1: not found — pemeriksaan manual menunjukkan pembacaan tambahan terbatas pada fixture. Tidak ada perubahan query produksi.
- A01 Access control / API1 / API5 / API7: not found — izin keputusan, kategori PO, identitas aktor, dan ketiadaan URL pengguna baru diperiksa. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a — konfigurasi, middleware, dan batas HTTP tidak berubah.
- A03 Supply chain: n/a — dependensi dan lockfile tidak berubah.
- A04 Cryptography: n/a — mekanisme kredensial dan perhitungan hash tidak berubah.
- A05 Injection: not found — pembacaan aktor memakai parameter Prisma. SQL untuk lock menggunakan tagged template.
- A06 Insecure design / API6: not found — pemeriksaan AB26 kembali mencakup efek replay terhadap lampiran tersimpan.
- A07 Authentication / API2: not found — fixture rute memakai token staf `is_system: false`. Identitas event berasal dari permintaan terautentikasi.
- A08 Data integrity: not found — jumlah foto diperiksa langsung dari database. Scope dan identitas event Hold konsisten. Trigger imutabilitas foto tetap aktif.
- A09 Logging and alerting: not found — replay tetap melewati log aktivitas kedua. Delta tidak menambahkan log sensitif atau mengubah alerting.
- A10 Exceptional conditions: not found — respons 422, replay 200, dan pembersihan objek sementara diperiksa. Semua operasi tambahan menggunakan `await`.
- API3 Object properties: not found — `senderOf` hanya memilih tiga kolom yang diperlukan. Kontrak dan DTO produksi tidak berubah.
- API4 Resource consumption: not found — jumlah permintaan, lot, dan foto dalam fixture terbatas. Tidak ada pembacaan produksi baru.
- API9 Inventory: n/a — tidak ada perubahan endpoint atau registrasi rute.
- API10 Third-party APIs: n/a — I/O S3 menggunakan spy eksternal. Tidak ada konsumsi API pihak ketiga baru.

Limitations: Review statis dan baca-saja pada `1de6ac25f`. Saya tidak menjalankan tes atau gate sesuai instruksi. Bukti pembuat mencatat 603 tes lulus, nol gagal, API gate exit 0, 74 tes arsitektur lulus, dan typecheck sukses. Break-run AB26 gagal sesuai harapan. Bukti keamanan backend sebelumnya berstatus PASS. `team:whoami` tidak dapat menjangkau `origin/main`. Indeks `.codegraph/` tidak tersedia. Frontend dan QA akhir berada di luar cakupan putaran ini.