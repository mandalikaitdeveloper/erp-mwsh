# Review CODE QA fix r1 — item master data guards

Reviewed commit: `0e3b04d1f` (delta `271d99053..0e3b04d1f`, fixes of QA Q1 and Q2) · Reviewer: Codex CLI `codex exec -s read-only`, gpt-6-luna, effort medium

```text
Verdict: REVISE  
Summary: [Certain] Q1 dan Q2 tertangani pada alur yang diuji. Namun, menutup lalu membuka kembali panel saat hasil simpan masih belum pasti mengosongkan nama yang harus tetap terlihat menurut DS-M07.

Findings:
- id: F1
  severity: medium
  rule: FS12, DS-M07
  path: apps/web/src/features/master/unit/components/unit-form-dialog.tsx:69
  evidence: Setelah panel ditutup, `UnitFormPanel` dilepas sementara slot percobaan tetap berada di komponen luar. Saat panel dibuka lagi, efek ini menjalankan `form.reset({ name: isEdit && unit ? unit.name : "" })`. Untuk percobaan create yang masih uncertain, field read-only menjadi kosong, meskipun `attempt.payload.body.name` masih menyimpan nama yang akan dikirim ulang.
  fix: Saat attempt masih uncertain, isi form dengan nama dari payload attempt. Tambahkan uji yang menutup panel dengan “Tutup”, membukanya kembali, lalu memastikan nama tetap tampil dan read-only.

Coverage: Saya membaca diff, berkas komponen dan tes, hook guard dan outcome, serta aturan FS12, FT05, DS-O05, DS-M07, dan dokumentasi UI Unit. Q1 mengizinkan navigasi setelah `allowLeave`; Q2 melepas guard saat panel ditutup dan membuat guard baru saat dibuka lagi; pertanyaan tutup dan reset edit tetap sesuai alur yang diperiksa. Tes Q1 memeriksa predicate guard, bukan navigasi router nyata.  
Limitations: Saya tidak menjalankan tes atau gate, sesuai instruksi.```

## Dispositions

- F1 (medium): accepted. Every close path inside the panel discards the attempt, so the case needs an outside close (open=false from the parent). Still valid; sent to the fe worker: the reopened panel takes the name from the attempt payload.
