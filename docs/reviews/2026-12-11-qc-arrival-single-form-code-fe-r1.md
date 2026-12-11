# CODE review fe r1 — qc-arrival-single-form

Reviewed commit: 3d8520bb0 (feature/qc-arrival-single-form-fe) · Reviewer: codex gpt-6-luna, effort medium · cli reviewer row (`codex exec -s read-only`), after 5 Orca reviewer runs ended BLOCKED on output truncation (L333) · Builder: claude-sonnet-5-5

## Slice A1

```text
Verdict: APPROVED
Summary: [Certain] HEAD cocok dengan `3d8520bb0`. Tidak ada temuan pada berkas yang ditinjau; pemanggil lama untuk form dan hook kedatangan tidak ditemukan.

Findings:
- Tidak ada.

Coverage: `AGENTS.md`; `.agents/skills/frontend-dev-flow/references/rules.md`; `docs/DESIGN.md`; `docs/conventions/testing-policy.md`; `docs/modules/purchase/shipment-arrival/README.md`; `ui.md`; `api.md`; `docs/plans/2026-12-11-qc-arrival-single-form.md`; `docs/reviews/2026-12-11-qc-arrival-single-form-fe-security.md`; kelima berkas dalam cakupan yang ditentukan.

Limitations: Saya tidak menjalankan tes atau gate, sesuai instruksi. Saya tidak meninjau komponen di luar cakupan slice ini.
```

## Slice A2

```text
Verdict: APPROVED  
Summary: [Certain] Keenam berkas yang ditugaskan sesuai kontrak bersama dan aturan form yang dirujuk. Tes form mencakup validasi, konversi, perubahan shipment, serta pemulihan attempt; saya tidak menemukan temuan dalam cakupan ini.

Findings:
- id: -
  severity: -
  rule: -
  path: -
  evidence: Tidak ada temuan.
  fix: -

Coverage: `tracking-form.schema.ts`, `tracking-remark-form.schema.ts`, `tracking-change.ts`, `tracking-form.test.ts`, `tracking-remark-form.test.ts`, `tracking-change.test.ts`  
Limitations: Tidak menjalankan tes atau gate. Tidak meninjau berkas implementasi dan backend di luar cakupan slice ini.
```

## Slice B

```text
Verdict: REVISE  
Summary: **[Certain]** Saya menemukan dua ketidaksesuaian: penghapusan dokumen masih tersedia saat form terkunci, dan dialog hapus tidak meminta konfirmasi dalam bentuk pertanyaan.

Findings:
- id: F1
  severity: medium
  rule: FS12
  path: apps/web/src/features/purchase/tracking/components/tracking-shipment-documents.tsx:118
  evidence: Tombol hapus hanya digate dengan `canDelete && !locked && deleting.ready`; kondisi `disabled` tidak diperiksa. Saat form menunggu atau menyimpan hasil yang belum pasti, tombol hapus dokumen tersimpan tetap dapat digunakan, padahal FS12 mensyaratkan form tetap read-only.
  fix: Sertakan `!disabled` pada kondisi `canDelete`, lalu tambahkan tes bahwa tombol hapus tidak tersedia saat penyimpanan atau hasilnya belum pasti.
- id: F2
  severity: low
  rule: DS-W04
  path: apps/web/src/features/purchase/tracking/components/tracking-document-delete-dialog.tsx:39
  evidence: Dialog memakai judul `"Hapus Dokumen"` dan deskripsi yang menyatakan dokumen akan dihapus, tetapi tidak mengajukan konfirmasi sebagai pertanyaan.
  fix: Ubah judul atau deskripsi agar menanyakan tindakan, misalnya `Hapus dokumen <nama file>?`.

Coverage: Membaca seluruh 12 berkas dalam cakupan, `AGENTS.md`, aturan frontend, aturan DS terkait, kebijakan tes, README dan `ui.md`/`api.md` modul, tugas FE pada plan, serta bukti security. Memeriksa caller lama dengan pencarian; tidak ditemukan caller lama di area tracking frontend.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau berkas di luar cakupan, termasuk implementasi hook dan backend.
```

## Slice C

```text
Verdict: REVISE
Summary: [Certain] Saya menemukan dua celah penanganan hasil mutasi yang belum pasti. Keduanya melanggar FS12 dan dapat membuat pengguna mengirim ulang perintah dengan kunci baru.

Findings:
- id: F1
  severity: medium
  rule: FS12
  path: apps/web/src/features/purchase/tracking/components/tracking-remark-dialog.tsx:50
  evidence: Dialog hanya mengunci saat `save.isPending`. Setelah permintaan kehilangan jawaban, dialog tidak masuk status uncertain dan tetap mengizinkan pengeditan serta penyimpanan ulang. Hook `useFormTrackingRemark` memakai `command.send`; payload yang diedit mendapat kunci baru.
  fix: Gunakan outcome layer untuk menyimpan percobaan, mengunci form saat status uncertain, dan mengirim ulang payload serta kunci yang sama.

- id: F2
  severity: medium
  rule: FS12
  path: apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:376
  evidence: Setelah pengguna mengonfirmasi penutupan saat hasil belum pasti, `receive.discard()` melepas percobaan dan mereset kunci. Dialog dapat dibuka lagi dan mengirim penerimaan dengan kunci baru tanpa memastikan hasil pertama.
  fix: Pertahankan kunci dan payload sampai status dipastikan; jangan izinkan discard pada percobaan uncertain.

Coverage: Saya membuka semua 16 file dalam cakupan: `tracking-list.tsx`, `tracking-remark-dialog.tsx`, `tracking-remark-section.tsx`, `tracking-detail.tsx`, `incoming-detail.tsx`, `incoming-list-table.tsx`, `incoming-receive-dialog.tsx`, `incoming-shipment-hint.tsx`, `incoming-status.ts`, `use.incoming.ts`, serta enam file tes yang diminta.
Limitations: Saya tidak menjalankan tes atau gate, sesuai instruksi. Saya membaca dokumen BR/AC, UI, API, rencana T14–T18, dan bukti security; cakupan review dibatasi pada slice ini.
```

## Dispositions

- A1, A2: APPROVED, no findings.
- B-F1 medium FS12: accepted; fix dispatch.
- B-F2 low DS-W04: accepted (cheap); fix dispatch.
- C-F1 medium FS12: accepted; the remark dialog gets the outcome layer of the shipment sheet.
- C-F2 medium FS12: rejected. `incoming-receive-dialog.tsx:376` is pre-existing (8939decbb3, 2026-12-10) and follows the approved close rule of the mutation outcome design: `docs/modules/purchase/tracking/ui.md` → Uncertain save outcome → Close ("`Tutup` closes the sheet and drops the pending save. The next open starts a new draft with a new key."). The track did not change it.

## Round 2 — reviewed commit 28973d91e (delta 3d8520bb0..28973d91e)

```text
Verdict: REVISE  
Summary: [Certain] B-F1 dan B-F2 sudah diperbaiki. Alur hasil tidak pasti pada dialog remark juga ditambahkan, tetapi saat izin tulis hilang, UI menyembunyikan status dan kontrol pemulihan yang diwajibkan FS12.

Findings:
- id: F1
  severity: medium
  rule: FS12
  path: apps/web/src/features/purchase/tracking/components/tracking-remark-dialog.tsx:173
  evidence: Cabang `!writable` mengganti seluruh UI dengan tampilan remark tersimpan dan tombol Tutup. Jika izin berubah ketika hasil penyimpanan tidak pasti, pengguna tidak melihat status tersebut atau bisa mengirim ulang payload yang sama.
  fix: Tampilkan status tidak pasti dan payload terkunci tanpa bergantung pada `writable`. Sediakan Kirim Ulang sesuai aturan izin yang berlaku dan pertahankan konfirmasi sebelum membuang percobaan.

Coverage: `.agents/skills/frontend-dev-flow/references/rules.md` (FS10, FS12); `/private/tmp/qc-arrival-single-form/review-fe-28973d91e.diff`; `apps/web/src/features/purchase/tracking/components/tracking-remark-dialog.tsx`.

Limitations: Tidak menjalankan tes sesuai instruksi. Belum meninjau berkas di luar delta.
```

Disposition: F1 accepted (tracking ui.md → Uncertain save outcome, Access lost); fix dispatch.

## Round 3 — reviewed commit dfe2f1f29 (delta 28973d91e..dfe2f1f29)

```text
Verdict: APPROVED
Summary: **[Certain]** F1 dari putaran sebelumnya sudah diperbaiki. Status tidak pasti, payload terkunci, dan kontrol pemeriksaan tetap tampil tanpa izin tulis; “Kirim Ulang” tetap dibatasi izin, dan konfirmasi tutup tetap tersedia.

Findings:
- none

Coverage: `.agents/skills/frontend-dev-flow/references/rules.md` (FS10, FS12); `apps/web/src/features/purchase/tracking/components/tracking-remark-dialog.tsx`; `apps/web/src/test/purchase/tracking/tracking-remark.test.tsx`
Limitations: Tidak menjalankan tes sesuai instruksi.
```

CODE track fe loop closed: APPROVED at dfe2f1f29 (3 rounds, cap 5).
