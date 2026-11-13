# PLAN review r3 — master unit list as a global lookup read

- Reviewed commit: 693a34dc
- Reviewer: codex 0.167.0, gpt-6-luna, effort high, `-s read-only`
- Session: 01a1d317-d38a-7290-89b2-aadf2bc43c58
- Author: claude:claude-fable-5-2
- Scope: verification of the round 2 fixes

## Reply

Verdict: REVISE  
Summary: [Certain] T2 dan T3 sudah mencakup kedua perbaikan ronde 2. T4 belum menyatakan kriteria untuk keputusan S01 dan abuse case di dokumentasi modul.

Findings:
- id: F1
  severity: medium
  rule: S01, T11, module-documentation
  path: /tmp/fg-pin-256/review/plan-693a34dc.md:50
  evidence: T4 membuat `README.md` untuk perubahan akses, tetapi verifikasinya hanya memeriksa tautan, status, Postman, dan lesson. Aturan dokumentasi mewajibkan SOP decisions saat desain memilih aturan keamanan, serta tabel Abuse cases untuk modul yang menyentuh permission; setiap kasus perlu memiliki test. Lihat `.agents/skills/module-documentation/SKILL.md:50-57`.
  fix: Tambahkan kriteria T4 bahwa README mencatat keputusan S01 dan abuse case global lookup, lalu tautkan kasus itu ke test T3.

- id: F2
  severity: low
  rule: L005
  path: /tmp/fg-pin-256/review/plan-693a34dc.md:47
  evidence: Pencarian T1 mencakup seluruh `.agents/skills/` dan menemukan `.agents/skills/lessons-learned/references/review-lessons.md:45`. Berkas itu membahas pengecualian lama sebagai catatan historis, bukan aturan akses aktif, dan tidak tercantum dalam daftar berkas T1.
  fix: Tandai catatan tersebut sebagai hit historis yang dikecualikan dari perubahan aturan, atau persempit verifikasi T1 ke sumber aturan aktif. Jangan ubah catatan historis.

Coverage: Membaca record ronde 1 dan 2, diff ronde 3, salinan rencana lengkap, `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, route unit/master/application, test route unit, skrip keamanan dan test-nya, aturan S01/T02, OWASP, discovery §5, testing policy, backend-auth, backend-security-review, backend-code-review, module-documentation, lesson review, serta dokumen RBAC sebagai preseden. `docs/modules/master/unit/` belum ada; T4 merencanakan pembuatannya. Grep atas `authenticated-only`, `self-service`, dan `S01` menunjukkan salinan aturan aktif yang ditemukan tercantum di T1; satu hit yang tidak tercantum adalah catatan historis di atas.

### Coverage (owasp.md)
- Idempotency: n/a — tidak ada POST stok, uang, atau dokumen yang berubah.
- Race conditions: n/a — tidak ada mutasi atau transisi status yang berubah.
- N+1: not found — rencana tidak mengubah query list atau menambah panggilan per baris.
- A01 Access control / API1 / API5 / API7: found — F1 mencatat kriteria dokumentasi keamanan yang belum dinyatakan; API1 dan API7 n/a karena scope objek dan URL outbound tidak berubah.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan token atau kriptografi.
- A05 Injection: n/a — tidak ada perubahan SQL, input dinamis, atau rendering.
- A06 Insecure design / API6: found — F1; T4 belum meminta abuse case tertulis untuk keputusan akses global.
- A07 Authentication / API2: not found — autentikasi dan status akun tetap diwajibkan; T3 merencanakan kasus 401 untuk keenam endpoint.
- A08 Data integrity: n/a — tidak ada mutasi atau riwayat data.
- A09 Logging and alerting: n/a — tidak ada perubahan log atau alert.
- A10 Exceptional conditions: n/a — tidak ada perubahan penanganan error.
- API3 Object properties: n/a — tidak ada perubahan kontrak atau DTO.
- API4 Resource consumption: n/a — tidak ada perubahan batas input atau beban kerja.
- API9 Inventory: n/a — tidak ada route publik atau integrasi baru.
- API10 Third-party APIs: n/a — tidak ada perubahan pemanggilan API eksternal.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Implementasi serta dokumen modul yang direncanakan belum tersedia untuk ditinjau.

## Dispositions

- F1: accepted. The T4 Verification requires the `SOP decisions` row for S01 and the
  `Abuse cases` table, each case linked to its T3 test.
- F2: accepted. The T1 Verification marks the hit in `review-lessons.md` as history; T1 does
  not change it.
