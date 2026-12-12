# CODE review r1 — track fe-s2, slice t2 — termin-tracking S2

- Reviewed SHA: 523eef515 (fork a511567f5)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Builder: claude:sonnet
- Spec: /tmp/purchase-termin-tracking-s2s4/code/fe-s2-r1/spec-t2.txt; diff /tmp/purchase-termin-tracking-s2s4/code/fe-s2-r1/t2.diff; git status before and after: unchanged
- First try ended BLOCKED: the reviewer typed a wrong diff path (/tmp/purchase/...); retried once with the same spec and an explicit path (/tmp/purchase-termin-tracking-s2s4/code/fe-s2-r1/out-t2-try1.txt)

## Reply

```text
Verdict: REVISE  
Summary: **[Certain]** Slice S2 mengubah alur estimasi produksi dan tampilannya sesuai dokumen. Namun, tes AC36 tidak membuktikan badge hilang setelah penyimpanan, dan perubahan tanggal mulai pada data legacy masih dapat menyisakan tanggal selesai yang lebih awal.

Findings:
- id: F1
  severity: medium
  rule: FQ02
  path: [apps/web/src/test/purchase/tracking/tracking-detail.test.tsx:668](</Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Purchase-Flow-s2-fe/apps/web/src/test/purchase/tracking/tracking-detail.test.tsx:668>)
  evidence: Tes menghapus komponen, mengganti fixture menjadi `check_required: false`, lalu memeriksa badge. Tes tidak menyimpan progres atau menguji respons setelah penyimpanan, sehingga klaim AC36 “badge hilang setelah save” belum terbukti.
  fix: Uji penyimpanan melalui dialog produksi, lalu periksa badge setelah detail dimuat ulang dengan `check_required: false`.

- id: F2
  severity: low
  rule: FS10, FF05
  path: [apps/web/src/features/purchase/tracking/tracking-form.schema.ts:84](</Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Purchase-Flow-s2-fe/apps/web/src/features/purchase/tracking/tracking-form.schema.ts:84>)
  evidence: Pada baris legacy tanpa `production_days`, form tidak lagi mengirim atau memvalidasi `planned_finish_date`. Pengguna dapat memajukan `planned_start_date` melewati tanggal selesai tersimpan. Bukti keamanan track juga mencatat risiko ini sebagai temuan terbuka.
  fix: Validasi agar tanggal mulai tidak melewati tanggal selesai tersimpan, atau minta backend menolak kombinasi tersebut dengan error field.

Coverage: `/tmp/purchase-termin-tracking-s2s4/code/fe-s2-r1/t2.diff`; `apps/web/src/features/purchase/tracking/components/tracking-items-table.tsx`; `apps/web/src/features/purchase/tracking/components/tracking-production-dialog.tsx`; `apps/web/src/test/purchase/tracking/tracking-detail.test.tsx`; `apps/web/src/test/purchase/tracking/tracking-production-dialog.test.tsx`; `apps/web/src/test/purchase/tracking/tracking-real-date-picker.test.tsx`; `docs/modules/purchase/termin-tracking/ui.md` (bagian S2); `docs/modules/purchase/termin-tracking/api.md` (bagian S2); `docs/modules/purchase/termin-tracking/flow.md` (bagian S2); `docs/plans/2026-12-11-termin-tracking-s2-s3.md`; aturan frontend, testing policy, checklist CODE/security, `docs/DESIGN.md`, dan bukti keamanan track.

Limitations: Tidak menjalankan tes sesuai instruksi. `bun run team:whoami` gagal karena `origin/main` tidak terjangkau. Output pembacaan `tracking-detail.test.tsx`, `tracking-form.schema.ts`, aturan frontend, dan `api.md` terpotong; saya tidak dapat memastikan setiap isi file tersebut telah terbaca penuh.
```

## Dispositions

- F1 (medium) accepted: the AC36 UI test saves through the production dialog, then the detail reload with `check_required: false` hides the badge.
- F2 (low) rejected — no frontend defect: flow.md → "Slice S2 — Production save with days" writes `planned_finish_date` null when `production_days` is null and the request changes the dates, so a moved start cannot meet the stored finish and `planned_dates_coherent` cannot fail. The be-s2 CODE review checks that the service does this.
