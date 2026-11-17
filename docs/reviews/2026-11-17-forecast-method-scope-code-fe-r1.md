# Forecast method scope — CODE review fe r1

Reviewed commit: eaa9bc58a (feature/forecast-fg-model-label-fe)
Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, `codex exec -s read-only`, two slices

## Slice A (source)

```text
Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan terbuka pada slice A. Perubahan sesuai BR1, BR2, BR4, BR5, BR7–BR9, serta keputusan D3 dan D4.

Findings:
- none

Coverage: File yang ditinjau: `columns.tsx`, `forecast-model-summary.tsx`, `components/index.tsx`, `forecast.service.ts`, `others/components/columns.tsx`, `others/components/index.tsx`, `others/use.others.ts`, `rm/components/index.tsx`, dan `operational-settings-section.tsx`. Saya memeriksa diff terhadap BR1, BR2, BR4, BR5, BR7–BR9, D3, D4, serta tugas T12–T16 dan catatan N1–N3. Saya memeriksa aturan frontend, aturan desain UI terkait, diff penghapusan komponen, dan bukti keamanan berstatus PASS.

### Coverage (owasp.md)
- Idempotency: n/a — slice ini tidak menambah pengiriman mutasi; aksi %Safety dihapus.
- Race conditions: n/a — slice ini tidak menambah operasi tulis.
- N+1: not found — perubahan tidak menambah panggilan API atau panggilan per baris.
- A01 Access control / API1 / API5 / API7: not found — tidak ada perubahan route, permission, redirect, atau URL dari input pengguna; aksi Others dihapus dari UI.
- A02 Misconfiguration / API8: not found — tidak ada perubahan konfigurasi atau header keamanan.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: not found — tidak ada perubahan token, rahasia, atau kriptografi.
- A05 Injection: not found — perubahan tidak menambah HTML mentah, SQL, evaluasi kode, atau input untuk header.
- A06 Insecure design / API6: not found — perubahan hanya mengatur tampilan label, kolom laporan, dan input Settings.
- A07 Authentication / API2: n/a — tidak ada perubahan login atau autentikasi.
- A08 Data integrity: not found — tidak ada perubahan tulis data atau alur pencatatan.
- A09 Logging and alerting: not found — tidak ada perubahan logging atau alert.
- A10 Exceptional conditions: not found — tidak ada perubahan penanganan error.
- API3 Object properties: not found — tidak ada perubahan bentuk request atau response.
- API4 Resource consumption: n/a — tidak ada endpoint atau operasi mahal baru.
- API9 Inventory: n/a — tidak ada perubahan route atau inventaris API.
- API10 Third-party APIs: n/a — tidak ada perubahan integrasi pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak memeriksa implementasi backend maupun bukti visual runtime; review ini terbatas pada sumber FE yang ditentukan dan diff tersimpan.```

## Slice B (tests)

```text
Verdict: REVISE  
Summary: [Certain] Cakupan tes sesuai dengan sebagian besar kebutuhan Slice B, termasuk label Model, kolom laporan, layar Others, dan nilai input tersembunyi. Ada satu pelanggaran aturan wajib FT01 pada fixture tes.

Findings:
- id: F1
  severity: high
  rule: FT01
  path: apps/web/src/test/forecast/others/components/columns-scope.test.tsx:27
  evidence: Fixture memakai `as unknown as ResponseForecastDTO` tanpa komentar `// reason: ...`; FT01 mewajibkan alasan untuk pola cast tersebut.
  fix: Tambahkan komentar alasan tepat sebelum cast atau lengkapi fixture agar memenuhi `ResponseForecastDTO` tanpa cast ganda.

Coverage: Berkas tes yang ditentukan diperiksa; diff tersimpan diperiksa terhadap BR1, BR2, BR4, BR5, BR7–BR9, D3, D4, ui.md, dan tugas T12–T16. Pemeriksaan juga mencakup pemeriksaan PUT untuk nilai input tersembunyi dan referensi berkas yang dihapus; tidak ada impor tersisa pada diff.

### Coverage (owasp.md)
- Idempotency: n/a — Slice ini tidak menambah mutasi.
- Race conditions: n/a — Slice ini tidak mengubah operasi tulis atau alur bersamaan.
- N+1: n/a — Slice ini tidak menambah panggilan API per baris; perubahan layanan menghapus satu mutasi.
- A01 Access control / API1 / API5 / API7: not found — Perubahan tes yang diperiksa tidak mengubah kontrol akses, cakupan objek, atau URL tujuan.
- A02 Misconfiguration / API8: n/a — Tidak ada perubahan konfigurasi transport atau header.
- A03 Supply chain: n/a — Tidak ada perubahan dependensi.
- A04 Cryptography: n/a — Tidak ada perubahan token, rahasia, atau kriptografi.
- A05 Injection: not found — Tes yang diperiksa tidak menambah HTML mentah atau input pengguna ke query, log, atau URL.
- A06 Insecure design / API6: not found — Tes laporan memeriksa penyaringan kolom; aturan bisnis tetap menjadi tanggung jawab API.
- A07 Authentication / API2: n/a — Tidak ada perubahan autentikasi.
- A08 Data integrity: n/a — Tidak ada perubahan mutasi atau pencatatan aktivitas.
- A09 Logging and alerting: n/a — Tidak ada perubahan logging.
- A10 Exceptional conditions: n/a — Tidak ada perubahan penanganan galat.
- API3 Object properties: not found — Tes BR9 memeriksa bahwa nilai input tersembunyi tetap ada di body PUT.
- API4 Resource consumption: n/a — Tidak ada perubahan batas permintaan atau volume kerja.
- API9 Inventory: n/a — Tidak ada perubahan rute atau inventaris API.
- API10 Third-party APIs: n/a — Tidak ada integrasi pihak ketiga yang berubah.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Peninjauan implementasi produksi dan bukti security di luar diff Slice B tidak dilakukan.```

## Dispositions

- B/F1: Accepted (FT01 requires a `// reason:` comment on `as unknown as`). Severity is low in effect (test fixture), fixed anyway. Fix dispatch to the fe worker.

Candidate lessons: none (FT01 is already a machine-readable rule; the convention script does not catch `as unknown as`).
