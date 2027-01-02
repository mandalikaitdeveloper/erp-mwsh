# Review CODE r1 slice A: PO date lock

Reviewer: codex:gpt-6-luna high (read-only) · Reviewed commit: `236e2b7be` · Range: `d284b821c..236e2b7be`

Verdict: REVISE  
Summary: **[Certain]** Saya menemukan satu temuan rendah yang sudah dicatat sebagai perilaku diterima dalam bukti security review. Retry create yang melewati deploy dapat menerima 409 `IDEMPOTENCY_CONFLICT`, walau tidak membuat PO duplikat.

Findings:
- id: F1
  severity: low
  rule: S11
  path: apps/api/src/modules/application/purchase/po/po.controller.ts:41
  evidence: Handler mengirim `po_date: undefined` ke service sebelum hash idempotensi dihitung. Retry dengan key dan body yang sama setelah deploy dapat menghasilkan hash berbeda dari hash tersimpan dan menerima 409. Skenario ini juga dicatat di `docs/reviews/2027-01-01-po-date-lock-be-security.md`.
  fix: Normalisasi `po_date` di service setelah hash dihitung, atau pertahankan representasi hash yang kompatibel untuk retry lintas deploy.

Coverage: Read-only review mencakup BR1–BR8 dan tes terkait; seluruh berkas backend/shared yang berubah; aturan backend, security, auth, testing policy, dan SOP decisions. Integritas: idempotency—F1; race—tidak ada perubahan state transition baru, split/merge/move race coverage ditinjau; N+1—perubahan query diperiksa, tidak ada query per baris baru. OWASP: A01/API1/API5/API7 tidak ditemukan—route dan scope tidak berubah, tidak ada URL dari pengguna; A02/API8 n/a—tidak ada perubahan konfigurasi; A03 n/a—tidak ada dependensi; A04 n/a—tidak ada rahasia/token; A05 n/a—tidak ada raw SQL; A06/API6 tidak ditemukan—tanggal draft dihitung server-side dan jalur koreksi tetap dibatasi; A07/API2 n/a—autentikasi tidak berubah; A08 tidak ditemukan—tanggal tersimpan tidak dimigrasi; A09 tidak ditemukan—activity log dan history diperiksa; A10 tidak ditemukan—validasi tanggal tetap memakai `ValidationError`; API3 tidak ditemukan—`po_date` diabaikan pada draft; API4 n/a—tidak ada batas resource atau list baru; API9 n/a—tidak ada route baru; API10 n/a—tidak ada API pihak ketiga.

Limitations: **[Certain]** Saya tidak menjalankan tes atau gate sesuai instruksi. `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau, sehingga posisi tim tidak dapat diverifikasi.