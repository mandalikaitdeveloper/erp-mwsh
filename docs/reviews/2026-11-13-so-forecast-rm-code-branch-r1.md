# CODE review — SO Forecast RM

Reviewed commit: c2f87b3164e3e0b60ddff8d0d8fa993d2fc2e853
Reviewer: AGY 1.5.8, gemini-3.8-flash-high, effort high
Disposition: APPROVED; no findings.

## Original reviewer response

Verdict: APPROVED
Summary: Perubahan pada commit c2f87b3164e3e0b60ddff8d0d8fa993d2fc2e853 solid dan tepat sasaran pada root cause untuk menyembunyikan catatan "Belum SO bulan ini" dan saldo bulan sebelumnya saat paired FG stock bernilai positif [Certain]. Implementasi menjaga baris material tetap utuh di tabel sesuai konfirmasi pengguna dan memverifikasi kasus regresi maupun sibling case melalui unit test [Certain].

Findings:
none

Coverage:
- Files reviewed:
  - `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx` (modifikasi komponen `StockCountNote` dan integrasi prop `fgStock` pada kolom `net_stock`).
  - `apps/web/src/test/forecast/rm/components/recommendation-columns.test.tsx` (pembaruan suite regresi BR9 untuk memverifikasi kondisi paired FG stock > 0, paired FG stock == 0, tanpa paired FG stock, dan tanpa last balance).
  - `docs/reviews/2026-11-13-so-forecast-rm-bug-report.md` (reproduksi bug, identifikasi root cause, mitigasi, sibling cases, dan log verifikasi).
  - `docs/reviews/2026-11-13-so-forecast-rm-fe-security.md` (evidensi frontend security review).
- Rule catalogs & checklists checked:
  - `frontend-code-review` (FT01–FT09, FD01–FD10, FU01–FU10, FA01–FA09): ketiadaan penggunaan `any`, kesesuaian tipe DTO `@erp/shared`, semantic color tokens shadcn/ui (`border-warning/40`, `bg-warning/10`, `text-warning`, `text-muted-foreground`), kepatuhan `meta.label` pada kolom `net_stock`, dan isolasi komponen murni tanpa side effect.
  - `frontend-security-review` (FS01–FS11): ketiadaan XSS, tidak ada manipulasi DOM tidak aman (`dangerouslySetInnerHTML`), dan keamanan evaluasi kondisi tampilan.
  - Testing policy (`docs/conventions/testing-policy.md`, FQ01–FQ03): pengujian berbasis RTL terhadap rendering kondisional, verifikasi kegagalan test sebelum perbaikan dan keberhasilan 23 test pada file target setelah perbaikan.
  - Verifikasi otomatis yang disuplai builder (API declaration build lolos; web gate conventions 0 errors dengan 1 preexisting warning pada `columns.tsx`; arch 10 test lolos; typecheck lolos; logic 2631 test lolos; UI 1789 test lolos; verify-greps bersih; security scan PASS).

### Coverage (owasp.md)
- Idempotency: n/a: tidak ada mutasi atau request penulisan data yang ditambahkan/diubah (perubahan logika tampilan murni) [Certain].
- Race conditions: n/a: tidak ada penulisan state concurrent atau operasi DB; rendering React murni berbasis props [Certain].
- N+1: not found: diperiksa tidak ada query atau pemanggilan API; fgStock dibaca langsung dari properti memori row.original.paired_fg_stock?.fg_stock [Certain].
- A01 Access control / API1 / API5 / API7: n/a: tidak ada endpoint, route guard, otorisasi, atau outbound URL yang diubah; tenant isolation n/a (S09) [Certain].
- A02 Misconfiguration / API8: n/a: tidak ada konfigurasi server, runtime, build, atau security headers yang dimodifikasi [Certain].
- A03 Supply chain: n/a: tidak ada penambahan atau pembaruan dependensi paket [Certain].
- A04 Cryptography: n/a: tidak ada pengelolaan token, rahasia, atau operasi kriptografi yang disentuh [Certain].
- A05 Injection: not found: diperiksa tidak ada dangerouslySetInnerHTML atau manipulasi HTML mentah; rendering menggunakan JSX escaping standar serta formatRmQuantity dan formatPeriodMonthLabel [Certain].
- A06 Insecure design / API6: not found: diperiksa kondisi tampilan mematuhi konfirmasi pengguna; kalkulasi kuantitas stok tetap otoritatif dari backend [Certain].
- A07 Authentication / API2: n/a: alur autentikasi dan token session tidak disentuh [Certain].
- A08 Data integrity: n/a: tidak ada mutasi data atau penulisan database [Certain].
- A09 Logging and alerting: n/a: tidak ada logging atau sistem alerting yang dimodifikasi [Certain].
- A10 Exceptional conditions: not found: diperiksa penanganan safe optional chaining (paired_fg_stock?.fg_stock ?? 0) dan guard !lastBalance mencegah runtime crash pada data kosong atau parsial [Certain].
- API3 Object properties: n/a: skema wire DTO tidak diubah; hanya membaca properti yang sudah terdefinisi pada ResponseForecastRmDTO [Certain].
- API4 Resource consumption: not found: operasi perbandingan numerik sederhana dengan kompleksitas waktu konstan O(1) tanpa blocking loop [Certain].
- API9 Inventory: n/a: tidak ada penambahan atau perubahan rute API [Certain].
- API10 Third-party APIs: n/a: tidak ada integrasi pihak ketiga yang terlibat [Certain].

Limitations:
- Review dibatasi secara statis pada commit c2f87b3164e3e0b60ddff8d0d8fa993d2fc2e853 dan diff yang disediakan [Certain].
- Verifikasi browser interaktif (Playwright/E2E) tidak diminta oleh pengguna dan tidak dijalankan [Certain].
- Eksekusi test suite dan gate checks dijalankan oleh builder (Codex); reviewer melakukan audit bukti log dan verifikasi kode secara read-only [Certain].
