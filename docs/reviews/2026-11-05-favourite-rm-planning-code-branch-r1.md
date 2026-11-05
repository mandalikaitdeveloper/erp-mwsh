# Code review r1: favourite-rm-planning (branch)

Reviewed commit: `3a448160eb857c69dbedb64a1574e6e011e23433`
Diff: `git diff 829b3f7f..3a448160` (saved to /tmp/favourite-rm-planning/review-3a448160eb857c69dbedb64a1574e6e011e23433.diff)
Reviewer: Codex CLI 0.163.0, model `gpt-6-luna`, effort `high`, `codex exec -s read-only`, new session (user choice, 2026-11-05)
Builder: Claude Code (claude-opus-5-5)

## Reviewer reply

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. Satu temuan rendah: tes Work Order FINALIZED belum membuktikan bahwa FG FAVOURITE menghasilkan kebutuhan RM.

Findings:
- id: F1
  severity: low
  rule: T01
  path: apps/api/src/test/forecast/rm/rm-forecast.work-order.service.test.ts:86
  evidence: Tes membuat FG FAVOURITE dan baris resep (baris 88–92), lalu memfinalisasi periode. Tes tidak membuat Forecast untuk FG tersebut, sehingga skenario “FAVOURITE FG now adds RM need” pada nama tes tidak terjadi.
  fix: Buat Forecast untuk FG pada periode yang sama dan pastikan kebutuhan RM muncul sebelum menguji penolakan Work Order dengan `RM_PERIOD_FINALIZED`.

Coverage: File perubahan, persyaratan, dan bagian yang diperiksa: seluruh file pada daftar perubahan; diff tersimpan; plan lengkap termasuk N1–N4 dan Ledger; module docs; security record; status FG di BOM, RM planning, Recommendation, Work Order, dan Purchase candidates; RED/GREEN evidence; aturan backend terkait; testing policy.

### Coverage (owasp.md)
- Idempotency: n/a: tidak ada jalur POST/PUT/PATCH/DELETE produksi yang berubah; tidak ada efek stok, uang, atau dokumen baru.
- Race conditions: not found: perubahan hanya membaca status FG; jalur Work Order tidak berubah. Tes konkurensi dan lock yang sudah ada diperiksa di suite Work Order.
- N+1: not found: perubahan menambah filter dalam query batch dan kalkulasi status di memori; tidak menambah query per baris.
- A01 Access control / API1 / API5 / API7: not found: tidak ada rute atau scope baru; security record menyatakan rute terkait tetap memakai `requirePerm`. Tidak ada URL dari pengguna. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a: tidak ada konfigurasi, CORS, header, atau rute dokumentasi yang berubah.
- A03 Supply chain: n/a: tidak ada perubahan dependensi.
- A04 Cryptography: n/a: tidak ada perubahan secret, token, atau password.
- A05 Injection: not found: SQL baru memakai `Prisma.sql` dan `Prisma.join` untuk konstanta status; tidak ada input pengguna pada filter.
- A06 Insecure design / API6: not found: keputusan FAVOURITE masuk perencanaan dan NEW_LAUNCHING tetap dikecualikan tercatat di plan dan docs; tes status eksklusi tersedia.
- A07 Authentication / API2: n/a: tidak ada perubahan autentikasi.
- A08 Data integrity: not found: tidak ada penulisan data produksi yang berubah; tes lock Work Order FINALIZED diperiksa, dengan cakupan skenario FAVOURITE terbatas seperti F1.
- A09 Logging and alerting: n/a: tidak ada handler mutasi atau logging yang berubah.
- A10 Exceptional conditions: not found: tidak ada jalur error produksi baru.
- API3 Object properties: not found: tidak ada perubahan body, response DTO, atau properti yang digate.
- API4 Resource consumption: not found: daftar status tetap dua nilai; tidak ada query per baris atau kerja tak terbatas baru.
- API9 Inventory: n/a: tidak ada rute ditambah atau dihapus.
- API10 Third-party APIs: n/a: tidak ada panggilan keluar baru.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Hasil verifikasi dan RED/GREEN hanya diperiksa dari Ledger yang disediakan; output tidak dijalankan ulang secara independen.```

## Dispositions

- F1 (low): valid. `rm-forecast.work-order.service.test.ts:86-103` creates the FAVOURITE FG and its recipe line but no Forecast row, so the RM need named in the test title does not exist. Disposition: accepted (user, 2026-11-05). Fixed test-first in the next commit: the test creates the FG Forecast and asserts the RM need (50) before the 409; a mutation run without FAVOURITE fails it. A scope-limited round 2 checks the fix diff.
