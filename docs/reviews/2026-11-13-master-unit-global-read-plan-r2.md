# PLAN review r2 — master unit list as a global lookup read

- Reviewed commit: bf480516
- Reviewer: codex 0.167.0, gpt-6-luna, effort high, `-s read-only`
- Session: 01a1d313-e08e-7411-a932-7a95b412c60d
- Author: claude:claude-fable-5-2
- Scope: verification of the round 1 fixes

## Reply

Verdict: REVISE  
Summary: [Certain] T1 kini mencakup dokumen yang memuat definisi pengecualian S01. T2 dan T3 masih perlu verifikasi keamanan yang lebih lengkap.

Findings:
- id: F1
  severity: medium
  rule: S01, BSEC001, OWASP A01/API5
  path: /tmp/fg-pin-256/review/plan-bf480516.md:48
  evidence: Verifikasi T2 menguji `GET /` yang diizinkan, write dalam berkas allowlist, dan `GET /` di luar allowlist. N2 menyatakan hanya `.get("/", ...)` yang dikecualikan; verifikasi belum menguji `GET /:id` tanpa permission dalam berkas allowlist.
  fix: Tambahkan kasus uji BSEC001 untuk `GET /:id` tanpa permission dalam berkas allowlist dan pastikan pemindai menolaknya.
- id: F2
  severity: medium
  rule: T02, S01
  path: /tmp/fg-pin-256/review/plan-bf480516.md:49
  evidence: T3 hanya menyebut `401 without a token`. T02 mensyaratkan 401 untuk setiap endpoint terlindungi. Berkas test yang diperiksa belum memiliki kasus 401 untuk `POST /`, `GET /:id`, `PUT /:id`, `DELETE /bulk`, atau `DELETE /:id`.
  fix: Nyatakan dan verifikasi kasus 401 tanpa token untuk setiap endpoint unit, termasuk daftar global dan semua endpoint terlindungi.

Coverage:
- Berkas: record ronde 1, diff, salinan plan, skrip dan test pemeriksaan keamanan, route unit/master/application, test route unit, `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, serta hasil grep S01.
- Aturan: S01 dan T02; discovery §5; testing policy; OWASP; panduan backend endpoint dan auth. Hasil grep menunjukkan definisi pengecualian yang ditemukan tercantum dalam T1.
- Dokumen modul: `docs/modules/master/unit/` belum ada; plan menyebut T4 akan membuatnya. Direktori `docs/modules/rbac/` tersedia sebagai preseden.
- Coverage (owasp.md)
  - Idempotency: n/a — tidak ada perubahan POST stok, uang, atau dokumen.
  - Race conditions: n/a — tidak ada perubahan tulis atau transisi status.
  - N+1: not found — rencana tidak menambah query atau panggilan API per baris.
  - A01 Access control / API1 / API5 / API7: found — F1; API1 dan API7 n/a karena tidak ada perubahan scope objek atau URL outbound.
  - A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi.
  - A03 Supply chain: n/a — tidak ada perubahan dependensi.
  - A04 Cryptography: n/a — tidak ada perubahan token, rahasia, atau kriptografi.
  - A05 Injection: n/a — tidak ada perubahan SQL, input dinamis, atau rendering.
  - A06 Insecure design / API6: n/a — tidak ada perubahan alur bisnis sensitif.
  - A07 Authentication / API2: found — F2; cakupan pengujian 401 belum dinyatakan per endpoint.
  - A08 Data integrity: n/a — tidak ada mutasi atau riwayat data.
  - A09 Logging and alerting: n/a — tidak ada perubahan log atau alert.
  - A10 Exceptional conditions: n/a — tidak ada perubahan penanganan error.
  - API3 Object properties: n/a — tidak ada perubahan kontrak atau DTO.
  - API4 Resource consumption: n/a — tidak ada perubahan batas input atau beban kerja.
  - API9 Inventory: n/a — tidak ada route publik atau integrasi baru.
  - API10 Third-party APIs: n/a — tidak ada perubahan pemanggilan API eksternal.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Implementasi dan berkas T4 yang direncanakan belum tersedia untuk ditinjau.

## Dispositions

- F1: accepted. The T2 Verification adds the case: `GET /:id` without a permission in an
  allowlisted file still fails `BSEC001`.
- F2: accepted. The T3 Verification names the 401 case for each of the six unit endpoints.
