# CODE review be r4: QC BA number and defect photos

Date: 2026-12-19
Reviewer: codex `gpt-6.3-astra`, effort high, read-only (`codex exec -s read-only`)
Builder: Claude Code (`claude-opus-5-5`)
Reviewed commit: `c31180708` (delta `2286c6949..c31180708 -- apps/api packages/shared docs/reviews docs/modules docs/lessons`)
Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (track be)
Verdict: REVISE (2 findings: 1 medium, 1 low); F11 and F14 of r3 fixed

## Reply

Verdict: REVISE

Summary: [Certain] F11 sudah diperbaiki. F14 memperbaiki metadata foto dan keputusan Hold, tetapi fixture rute masih mencatat aktor yang salah. Delta juga menghapus pemeriksaan jumlah foto tersimpan setelah replay yang menunggu lock.

Findings:
- id: F15
  severity: medium
  rule: T05, T07, T08, AB26
  path: apps/api/src/test/qc/incoming/incoming.decision-defects.test.ts:534-539
  evidence: [Certain] Delta menghapus `expect(await photoCount(seeded.lot_ids[0]!)).toBe(6)`. Penggantinya memeriksa nama foto pada `answer` yang sudah dibaca sebelum replay. Jika replay menambahkan satu baris foto pada keputusan yang sama, respons tersimpan tetap memuat enam foto dan seluruh assertion dapat lulus. Trigger imutabilitas hanya menolak UPDATE dan DELETE.
  fix: Pertahankan pemeriksaan nama foto. Pulihkan assertion jumlah enam foto langsung dari database setelah replay selesai.

- id: F16
  severity: low
  rule: T06, T08, S11, AB26
  path: apps/api/src/test/qc/incoming/incoming.decision-defects.test.ts:385-398,565-580
  evidence: [Certain] `seedOlderHold` menggunakan scope dari event staf, tetapi mengisi `actor_id` dan `actor_email` dari `SYSTEM_ACTOR`. Token `local` menggunakan `TEST_STAFF_ID` di `incoming.routes.fixture.ts:16-21`. `SYSTEM_ACTOR` menggunakan `TEST_SUPERADMIN_ID` di `incoming.fixture.ts:19-21`. Produksi mengambil scope dan identitas audit dari aktor yang sama. Versi sebelumnya menyalin identitas aktor dari event asal.
  fix: Ambil `idempotency_scope`, `actor_id`, dan `actor_email` bersama dari event asal. Gunakan ketiganya saat membuat event Hold.

Coverage: [Certain] Saya memeriksa delta `2286c6949..c31180708` dan membuka seluruh berkas yang berubah pada rentang Git tersebut.

- `apps/api/src/test/qc/incoming/incoming.decision-defects.test.ts`
- `docs/reviews/2026-12-19-qc-ba-number-photos-code-be-r3.md`
- `docs/reviews/2026-12-19-qc-ba-number-photos-fe-security.md`, yang tersedia dalam rentang Git tetapi tidak tercantum dalam berkas delta sementara.
- `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, rencana lengkap, rekaman r1–r3, README BR48–BR53, AC60–AC74, AB23–AB26, SOP decisions, dan API terkait.
- Katalog backend G/C/A/E/D/H/S/J/T, kebijakan pengujian, serta checklist code review, security review, dan authorization.
- Jalur terkait untuk pembentukan request, hash, scope aktor, audit, penyimpanan hasil pertama, replay, lock, dan trigger imutabilitas.

| Temuan r3 | Hasil pemeriksaan |
|---|---|
| F11 | Diperbaiki. Baris 488–511 dan 564–588 menyimpan hasil pertama masing-masing setelah event tersedia. Replay service dan rute dibandingkan dengan hasilnya sendiri. |
| F14 | Metadata foto keenam, urutan nama, `source_id`, dan jumlah cacat Hold sudah diperbaiki. F16 mencatat ketidaksesuaian identitas aktor yang muncul dalam perubahan fixture. |
| F7 | Tetap ditunda. Delta tidak mengubah jalur terkait. |

### Coverage (owasp.md)
- Idempotency: found — F15 dan F16. Diperiksa key, scope, hash, hasil pertama masing-masing, jumlah keputusan, dan efek replay.
- Race conditions: found — F15. Pemeriksaan lock dan pembersihan objek sementara tetap ada. Pemeriksaan jumlah lampiran tersimpan setelah replay paralel dihapus.
- N+1: not found — pemeriksaan manual menunjukkan pengulangan terbatas pada dua kasus fixture. Tidak ada perubahan query produksi.
- A01 Access control / API1 / API5 / API7: not found — diperiksa izin keputusan, kategori PO, sumber identitas token, dan ketiadaan URL pengguna baru. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a — konfigurasi, middleware, dan batas HTTP tidak berubah.
- A03 Supply chain: n/a — dependensi dan lockfile tidak berubah.
- A04 Cryptography: not found — fixture menghitung SHA-256 dari isi file keenam. Mekanisme kredensial tidak berubah.
- A05 Injection: not found — fixture menggunakan parameter Prisma dan SQL bertag untuk lock.
- A06 Insecure design / API6: found — F15 melemahkan pengujian efek replay AB26. Alur bisnis produksi tidak berubah.
- A07 Authentication / API2: not found — rute memakai token staf `is_system: false`. Mekanisme autentikasi tetap sama.
- A08 Data integrity: found — F15 dan F16 terkait integritas lampiran dan konsistensi aktor audit dalam fixture. Trigger imutabilitas tetap aktif.
- A09 Logging and alerting: not found — handler tetap melewati log aktivitas kedua saat replay. Delta tidak menambahkan log atau alerting produksi.
- A10 Exceptional conditions: not found — diperiksa respons 422, replay 200, serta pembersihan enam objek sementara setelah lock dilepas.
- API3 Object properties: not found — pemeriksaan menggunakan schema bersama dan membandingkan respons JSON dengan hasil tersimpan. DTO produksi tidak berubah.
- API4 Resource consumption: not found — jumlah file dan lot fixture terbatas. Tidak ada pembacaan produksi baru.
- API9 Inventory: n/a — tidak ada perubahan endpoint atau registrasi rute.
- API10 Third-party APIs: n/a — I/O S3 memakai spy eksternal. Tidak ada konsumsi API pihak ketiga baru.

Limitations: Review statis dan baca-saja pada `c31180708`. Saya tidak menjalankan tes atau gate. Bukti pembuat mencatat 603 tes lulus, nol gagal, API gate hijau, dan break-run AB26 gagal sesuai harapan. `team:whoami` tidak dapat menjangkau `origin/main`. Indeks `.codegraph/` tidak tersedia. Implementasi frontend dan QA akhir berada di luar cakupan ronde ini.
## Dispositions (builder)

- F15 (medium): accepted. The lock-wait case checks again, from the database after the replay, that the decision has 6 photos.
- F16 (low): accepted. `senderOf` reads the scope, `actor_id`, and `actor_email` of the sibling event together; `seedOlderHold`
  writes all three. The route test asserts that the Hold event carries the route actor.

Checks after the fixes: `bun run --cwd apps/api test src/test/qc/incoming` 603 pass, 0 fail; api gate exit 0 (conventions 0 error,
arch 74 pass, tsc).
