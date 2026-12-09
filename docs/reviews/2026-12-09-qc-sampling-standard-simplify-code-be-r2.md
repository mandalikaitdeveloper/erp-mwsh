# CODE review r2 (track be) — qc-sampling-standard-simplify

Reviewed SHA: d4196b214 (delta 0203062c6..d4196b214, `cusk-be`)
Reviewer: codex:gpt-6.2-sol, effort high (Orca worker, detached review worktree `cusk-review2`, `git status` clean before and after)
Builder: claude:claude-opus-5-5
Run: run_85b2f10a0210

## Reply (verbatim)

Verdict: APPROVED
Summary: [Certain] Perbaikan F1 bagian draf lama dan F2–F4 ronde pertama terverifikasi pada `d4196b214`. F5–F6 tercatat sesuai disposisi, dan bukti penandaan koreksi pada draf ISO mendukung disposisi F1 bagian ISO. Satu temuan dokumentasi berkeparahan rendah dapat diselesaikan pada T21.

Findings:
- id: F1
  severity: low
  rule: S03, H02
  path: apps/api/src/app.ts:86
  evidence: [Certain] Route keputusan kini mencatat metadata tanpa body. API modul masih mewarisi aturan log di `docs/modules/qc/sampling-standard/api.md:67–73`. Tabel `sampling_reason` juga belum menyebut penolakan NUL yang diterapkan di `packages/shared/src/qc/incoming/incoming.schema.ts:227`.
  fix: Pada T21, perbarui `docs/modules/qc/sampling-standard-simplify/api.md` dengan aturan log keputusan dan respons 422 untuk NUL pada `sampling_reason`.

Coverage: SHA `d4196b214` dan diff kiriman cocok. Saya membaca 10 file delta, dokumen modul dan bagian baseline yang berlaku, SOP decisions, serta rencana lengkap dengan fokus T4 dan T7–T14. Saya memakai AGENTS.md, CLAUDE.md, product-context.md, katalog backend, checklist review, dan kebijakan testing. BR19, AC30, serta disposisi ronde pertama diperiksa pada `066f56128`.

- F1 ronde pertama: simpan draf lama menolak rentang atau sel yang berbeda dari ISO untuk AQL kiriman, setelah replay dan lock. Tes mencakup sel lama, satu koreksi, urutan terbalik, dan penandaan koreksi draf ISO.
- F2–F4 ronde pertama: validator bersama menolak NUL sebelum handler. Tes route membandingkan keadaan keputusan, pergerakan stok, dan plan sebelum serta sesudah 422. Tes log mencakup 201, 422, dan 403 serta activity log. Service memakai `QCIncomingDecisionItemInputDTO`.
- F5–F6 ronde pertama: ledger `066f56128` mencatat penyimpangan T9, pemulihan slot, dan perluasan path T8. Bukti penulis mencatat delapan tes regresi RED lalu GREEN, 1.044 tes track lulus, serta gate shared, parity, dan security PASS. Satu tes arsitektur sempat timeout dan lulus pada pengulangan gate API.

### Coverage (owasp.md)
- Idempotency: not found: replay save masih mendahului guard baru. Scope, key, hash keputusan, dan tes replay permintaan lama diperiksa.
- Race conditions: not found: save mengecek versi dan sel di bawah lock draf setelah lock tabel. Urutan lock keputusan dan bukti held-lock ditinjau.
- N+1: not found: pembandingan matriks berjalan di memori. Pembacaan versi dan unit lot tetap dibatch.
- A01 Access control / API1 / API5 / API7: not found: guard route dan scope kategori PO diperiksa. Pilihan versi memerlukan key khusus. SSRF n/a karena tanpa panggilan outbound. Tenant n/a (S09).
- A02 Misconfiguration / API8: not found: batas body keputusan, CORS, secure headers, dan timeout aplikasi diperiksa.
- A03 Supply chain: n/a: delta tanpa perubahan dependensi.
- A04 Cryptography: n/a: delta tanpa perubahan kredensial, token, atau kriptografi.
- A05 Injection: not found: SQL lock memakai parameter terikat. Teks alasan dikeluarkan dari log body, dan delta tanpa ekspor atau render HTML.
- A06 Insecure design / API6: not found: guard BR19, alasan BR13, izin pilih, dan kalkulasi plan oleh server diperiksa.
- A07 Authentication / API2: not found: keputusan tetap melalui autentikasi aplikasi dan `requireActive`. Bukti tes 401 dan 403 ditinjau.
- A08 Data integrity: not found: tes penolakan membandingkan keadaan tersimpan. Activity log pada keberhasilan dan histori beku diperiksa.
- A09 Logging and alerting: found: F1 mencatat dokumentasi log yang tertinggal. Kode dan tes menunjukkan metadata tercatat tanpa body. Alerting di luar delta.
- A10 Exceptional conditions: not found: guard sel dan validator NUL menghasilkan 422 `VALIDATION_ERROR` dengan path field. Kekurangan dokumentasi tercatat pada F1.
- API3 Object properties: not found: skema keputusan tetap strict. Hasil plan, status, dan aktor ditetapkan server.
- API4 Resource consumption: not found: batas 100 item, 500 karakter, body limit, dan ukuran tetap matriks ISO diperiksa.
- API9 Inventory: not found: delta memakai route privat yang telah terpasang. Pembaruan Postman tercatat pada T21.
- API10 Third-party APIs: n/a: delta tanpa konsumsi API pihak ketiga.

Limitations: Review statis terbatas pada delta dan konteks yang diperlukan untuk memeriksa disposisi. Bukti tes dan gate berasal dari penulis. Pengujian database live dan verifikasi track FE berada di luar lingkup review ini.

## Dispositions

| Finding | Disposition | Reason or fix owner |
|---|---|---|
| F1 | accepted | T21 records: api.md gets the decision log rule (metadata, no body) and the 422 for NUL in `sampling_reason` |
