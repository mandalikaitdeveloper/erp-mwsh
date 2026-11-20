# CODE review r2 (track fe) — arrival-sj-document

Reviewed commit: f5017642f (`feature/purchase-arrival-sj-upload-fe`)
Reviewer: Codex CLI 0.170.0, model gpt-6-luna, effort high, `codex exec -s read-only`, new session
Builder: claude:sonnet
Target: delta `git diff 7f8776ae9..f5017642f -- apps/web/ docs/reviews/`; previous round `2026-11-20-arrival-sj-document-code-fe-r1.md`

## Reply

Verdict: REVISE  
Summary: [Certain] Tiga temuan ronde 1 sudah diperbaiki. Delta menambah dua pelanggaran MUST: izin tulis tanpa `<Can>` dan import relatif lintas folder.

Findings:
- id: F4
  severity: high
  rule: FS01
  path: apps/web/src/features/qc/incoming/components/incoming-detail.tsx:172-179
  evidence: Tombol `Tambah Lampiran` dan aksi hapus memakai kondisi `canWriteAttachment`/`canDelete` berbasis `has()`. Delta menghapus `<Can>`. Checklist FS01 dan `frontend-auth` Checklist B mewajibkan `<Can>` pada kontrol tulis.
  fix: Gunakan `<Can allOf>` pada setiap kontrol tulis, sambil mempertahankan syarat status dan permission kategori Purchase.

- id: F5
  severity: high
  rule: FA05
  path: apps/web/src/features/qc/attachment/components/attachment-upload-dialog.tsx:16
  evidence: Import `../../incoming/incoming-forms` melintasi folder `attachment` ke `incoming` dengan path relatif. FA05 melarang `../../` lintas folder feature.
  fix: Ganti ke alias `@/features/qc/incoming/incoming-forms`; pertimbangkan memindahkan helper pemilihan file ke lokasi QC bersama karena dipakai dua subfitur.

Coverage: Membaca AGENTS.md, CLAUDE.md, product context, semua dokumen modul, plan penuh, catatan ronde 1, seluruh delta, file sumber dan tes yang berubah, serta security evidence yang berubah. Memeriksa T12–T15, aturan frontend, checklist code review/security/auth, `docs/DESIGN.md`, testing policy, dan alur `useQCMutation`. F1 ronde 1: permission kategori kini mengatur tambah, hapus, dan unduh. F2: ID pilihan file membedakan pilihan baru, tetap sama saat retry, dan tidak dikirim ke service. F3: kolom Lampiran kini sesuai `ui.md`.

### Coverage (owasp.md)
- Idempotency: not found: delta memberi ID acak per pilihan file; retry pilihan sama memakai key sama, pilihan baru mendapat key baru; ID tidak dikirim ke service.
- Race conditions: not found in FE delta: tidak ada operasi check-then-act baru; penguncian backend di luar cakupan.
- N+1: not found: tidak ada panggilan API per baris atau dalam loop pada delta.
- A01 Access control / API1 / API5 / API7: found: F4, `<Can>` wajib untuk kontrol tulis tidak digunakan. Route backend dan scope server di luar cakupan.
- A02 Misconfiguration / API8: n/a: delta tidak mengubah konfigurasi keamanan atau transport.
- A03 Supply chain: n/a: delta tidak mengubah dependency.
- A04 Cryptography: not found: ID pilihan hanya untuk fingerprint lokal; tidak ada rahasia atau token baru.
- A05 Injection: not found: nama file dan data lampiran dirender sebagai teks React; tidak ada HTML mentah.
- A06 Insecure design / API6: not found: tidak ada alur bisnis baru di FE delta.
- A07 Authentication / API2: n/a: delta tidak mengubah autentikasi.
- A08 Data integrity: not found: ID pilihan dibuang sebelum service; tidak ada perubahan mutation backend.
- A09 Logging and alerting: n/a: delta tidak mengubah logging.
- A10 Exceptional conditions: not found: tidak ada stack trace atau error mentah baru pada delta.
- API3 Object properties: not found: tidak ada field otoritas baru yang dikirim ke API.
- API4 Resource consumption: not found: tidak ada endpoint atau batas request yang berubah pada FE delta.
- API9 Inventory: n/a: delta tidak menambah endpoint.
- API10 Third-party APIs: n/a: delta tidak menambah integrasi pihak ketiga.

Limitations: Tidak menjalankan test, gate, browser, atau Git sesuai instruksi. Hash commit tidak diverifikasi. Validasi route backend dan hasil gate pada commit yang ditinjau tidak dapat dipastikan.

## Dispositions

- F4: accepted. The r1 fix replaced `<Can>` with `has()` conditions on the write controls
  (FS01, `frontend-auth` Checklist B). Fix dispatch to a fresh fe worker.
- F5: accepted. The r1 fix imported `../../incoming/incoming-forms` from the attachment folder
  (FA05). The helper moves to `apps/web/src/features/qc/qc-file-selection.ts`.

Business rules touched: none.

## Candidate lessons

- L210: a fix dispatch names the rule rows that the touched files must still meet; both r2
  findings came from the r1 fix itself.
