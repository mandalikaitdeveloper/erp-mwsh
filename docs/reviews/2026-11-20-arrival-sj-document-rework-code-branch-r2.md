# Review: arrival SJ document — rework CODE whole branch, round 2

- Stage: CODE (whole branch, delta `ce5e26265..5e8ad34d5`: tasks T38–T42)
- Reviewed commit: `5e8ad34d5`
- Reviewer: `codex:gpt-6-luna` (effort high), read-only
- Builder: `claude:sonnet` workers; merges and docs by `claude:fable`
- Verdict: APPROVED (0 high, 0 medium, 1 low)

## Dispositions

| Finding | Severity | Disposition | Fix |
|---|---|---|---|
| F1 | low | accepted | `api.md` → Order of work lists the Redis lock before the replay lookup and the shipment read, as the code does (docs only; no source change after the approval) |

Lessons: `no lesson` (the orchestrator wrote the order before it read the fix commit; L219 states the rule).

## Reviewer output

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium. F1 low: urutan lock pada implementasi berbeda dari `api.md`.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/src/modules/application/purchase/tracking/tracking.service.ts:816
  evidence: Implementasi mengambil Redis lock sebelum lookup replay dan pembacaan shipment (`tracking.service.ts:816-822`). `api.md:43-51` menempatkan kedua langkah itu sebelum lock.
  fix: Selaraskan urutan kerja di `api.md` dengan implementasi.

Coverage:
- Berkas: migration SQL dan test; `tracking.controller.ts`, `tracking.route.ts`, `tracking.service.ts`, helper file dan lock QC; service/settings serta test Forecast; shared schema dan test; dialog kedatangan, `arrival-files.tsx`, `incoming-forms.ts`; dokumen QC, API, data, dan seluruh plan.
- T38: trigger menolak flag true→false dan arrival tanpa SJ aktif; trigger attachment memeriksa soft delete, perubahan tipe, owner, dan delete. Status saja tidak mengubah invariant. Test memeriksa insert false, perubahan flag, soft delete, retype, delete, dan kondisi deferred event.
- T39: konstanta serta komponen sudah memakai nama baru; `rg` tidak menemukan referensi nama lama.
- T40: akses dan scope PO diperiksa sebelum `parseBody`; lock memakai `SET NX PX`, compare-and-delete di `finally`, TTL 90 detik, fail-open, polling replay, dan 409 setelah batas tunggu. Test mencakup akses, replay, konflik, paralel, release, dan Redis gagal.
- T41: retry P2002 maksimal sekali; test memeriksa retry sukses, P2002 kedua, dan error lain.
- T42: hitungan memakai satu tagged-template query `UNION`; filter setara dengan filter relasi lama. Test mempertahankan cap 50.000, assertions, seed set-based, dan timeout 180 detik.
- Integritas: idempotensi, race, N+1, serta test 401/403 diperiksa. UI key mengikutkan pilihan file.
- OWASP coverage:
  - Idempotency: not found; key, hash, replay, konflik, dan paralel diperiksa.
  - Race conditions: not found; lock transaksi, trigger DB, dan test paralel diperiksa.
  - N+1: not found; batch insert attachment dan satu query hitungan diperiksa.
  - A01 Access control / API1 / API5 / API7: not found; route guard, scope PO, 403/404, dan tidak ada URL dari input pengguna.
  - A02 Misconfiguration / API8: not found pada delta; body limit diperiksa, konfigurasi keamanan tidak berubah. Baseline CSP tetap di luar scope.
  - A03 Supply chain: n/a; tidak ada dependency berubah.
  - A04 Cryptography: not found; hash file dan key storage acak diperiksa; tidak ada secret baru.
  - A05 Injection: not found; SQL tagged template, validasi payload, dan escaping CSV diperiksa.
  - A06 Insecure design / API6: not found; batas file, cap laporan, dan error konflik diperiksa.
  - A07 Authentication / API2: not found; middleware dan test 401/403 diperiksa.
  - A08 Data integrity: not found; activity log, replay, transaksi, dan invariant DB diperiksa.
  - A09 Logging and alerting: not found; log error Redis dan objek yatim tidak memuat body atau token.
  - A10 Exceptional conditions: not found; error aplikasi, cleanup best effort, dan release lock diperiksa.
  - API3 Object properties: not found; schema strict dan hasil DTO diperiksa.
  - API4 Resource consumption: not found; batas 100 MiB, 16 KiB payload, 5 file, dan cap 50.000 diperiksa. Baseline statement timeout tidak berubah.
  - API9 Inventory: not found; tidak ada route publik atau endpoint baru.
  - API10 Third-party APIs: n/a; tidak ada integrasi pihak ketiga berubah.

Limitations: Tidak menjalankan tes, gate, Git, atau browser sesuai instruksi. Hasil verifikasi di ledger plan tidak saya jalankan ulang; review ini statis dan commit-bound sesuai target yang diberikan.


