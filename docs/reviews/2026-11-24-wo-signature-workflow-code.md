# CODE reviews: WO signature workflow change

Branch: `feature/wo-recommendation-signature` · Plan: `docs/plans/2026-11-23-wo-recommendation-signature.md` → "Workflow change (2026-11-24)" · Reviewer: codex gpt-6-luna, effort medium (another model family than the builders, claude sonnet).

Rounds fe r1 and be r1 ran with `codex exec -s read-only` (CLI). From be r2 on, reviewers ran as Orca workers in the detached review worktree `wosig-review` (L273); `git status --short` of the four run worktrees was equal before and after each of those rounds. The verdicts below are the reviewer replies, copied verbatim; the dispositions are in the plan ledger.

| Round | Commit | Verdict | Findings | Disposition |
|---|---|---|---|---|
| fe r1 (fe1, fe2) | `1157b6162` | REVISE | 3 medium | all accepted, fixed in fe round 3 (`64e460090`, `a265363eb`, `93dad1c7c`) |
| fe r2 | `93dad1c7c` | APPROVED | 0 | – |
| be r1 (be1, be2) | `6dbbbf839` | REVISE | 3 medium | be1 F1 and be2 F2 accepted, fixed (`9c059d430`, `d4d9d875e`); be2 F1 rejected (per-unit reads bounded: one bucket is one month and one category) |
| be r2 | `273fb2b97` | APPROVED | 0 | writer claim checked by the orchestrator |
| QA fix round | `17cd13f84` | APPROVED | 0 | – |
| DOCS finish delta | `5f4899b6a` | APPROVED | 0 | docs only after `17cd13f84` |

## fe-r1 fe1

```text
Verdict: REVISE  
Summary: **[Certain]** Dua ketidaksesuaian terbuka: aksi koreksi Prodev tetap aktif pada tahap yang seharusnya terkunci, dan print tidak menampilkan waktu tanda tangan approver. Tidak ada tes atau gate yang dijalankan.

Findings:
- id: F1
  severity: medium
  rule: BR22
  path: apps/web/src/features/prodev/components/recommendation/index.tsx:84
  evidence: Tombol “Bulk koreksi” hanya dinonaktifkan saat tidak ada pilihan. Pada tahap DIAJUKAN atau DIRILIS, koreksi Prodev termasuk perubahan yang dikunci oleh BR22, tetapi tombol tetap aktif dan dialog dapat dibuka.
  fix: Nonaktifkan aksi koreksi saat `locked`, dan tampilkan petunjuk penguncian yang sama.
- id: F2
  severity: medium
  rule: BR15, BR17
  path: apps/web/src/lib/utils/print-signature.ts:119
  evidence: `withTime` hanya benar untuk judul `Dibuat Oleh`. Kotak “Diketahui Oleh” menyimpan `signed_at`, tetapi print memformatnya sebagai tanggal saja; BR15 meminta waktu dan BR17 meminta print menampilkan tanda tangan yang sama dengan layar.
  fix: Format waktu untuk kotak approver sign-off juga, dan tambahkan assertion yang memastikan jam tercetak.

Coverage: Membaca diff, AGENTS.md, task T36–T39 dan baris ledger dalam plan, aturan frontend, checklist CODE dan security, DESIGN.md, serta bagian workflow pada README, ui, api, dan flow modul. Memeriksa alur sign-off, pemetaan izin approver, penguncian RM/Prodev/Discontinue, dan helper print yang diperlukan untuk temuan.
Limitations: Tidak membuka setiap file berubah secara berurutan dalam potongan 150 baris. Tidak menjalankan tes atau gate sesuai instruksi. Security evidence berstatus PASS, tetapi re-review-nya mencatat commit sebelumnya; temuan di atas berasal dari commit yang ditinjau.
```

## fe-r1 fe2

```text
Verdict: REVISE  
Summary: [Certain] Saya menemukan satu kegagalan alur pada dialog tanda tangan approver saat permintaan data unit gagal. Gate per Work Order, pemetaan permission approver, dan sumber tanda tangan cetak sesuai dengan kontrak yang diperiksa.

Findings:
- id: F1
  severity: medium
  rule: FD03, FU04
  path: apps/web/src/features/purchase/po/candidates/components/candidates-units.tsx:56
  evidence: Jika query detail unit gagal, `adapter.view.data` tetap kosong dan `isFetching` menjadi `false`. Tombol konfirmasi lalu aktif; handler mengembalikan `Promise.resolve()` tanpa menandatangani. `ConfirmDialog` menutup dialog setelah promise berhasil, sehingga kegagalan query tampak seperti konfirmasi berhasil.
  fix: Tampilkan status error dan aksi muat ulang untuk query detail. Nonaktifkan konfirmasi tanpa data, dan jangan perlakukan data yang belum tersedia sebagai konfirmasi berhasil.

Coverage: Diff `fe2` dan file slice yang disebutkan; komponen `candidates-units.tsx`, `candidates-list.tsx`, `candidates-card.tsx`, `rm-supplier-compare-dialog.tsx`; helper status dan error; jalur cetak kandidat; tes terkait approver, status unit, gating PO per Work Order, dan cetak. Dicocokkan dengan BR24, BR26–BR28, BR30; AC38, AC43–AC50; T36–T39; fix ronde 1–2; aturan FA02, FA03, FA04, FD03, FU01–FU05, FS01, FS03, FS09–FS10, FQ01, FQ03, FQ07; serta checklist security.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan berhenti pada slice FE2; perubahan backend dan slice FE lain berada di luar cakupan.
```

## fe-r2 fe

```text
Verdict: APPROVED  
Summary: [Certain] Три temuan ronde pertama sudah ditutup, dan diff ronde kedua tidak menunjukkan regresi baru. Setiap perbaikan memiliki tes yang akan gagal jika perilaku yang diperbaiki hilang.

Earlier findings:
- fe1 F1: closed — tombol “Bulk koreksi” dinonaktifkan saat `locked` di [index.tsx](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/wosig-fe/apps/web/src/features/prodev/components/recommendation/index.tsx:84); tes mencakup status DIAJUKAN dan DIRILIS di [recommendation.test.tsx](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/wosig-fe/apps/web/src/test/prodev/ui/recommendation.test.tsx:644).
- fe1 F2: closed — kotak “Diketahui Oleh” kini menyertakan waktu di [print-signature.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/wosig-fe/apps/web/src/lib/utils/print-signature.ts:119); tes memeriksa tanggal dan jam di kedua kotak bertanda tangan di [print-signature.test.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/wosig-fe/apps/web/src/test/lib/print-signature.test.ts:280).
- fe2 F1: closed — dialog menonaktifkan konfirmasi dan menampilkan pesan saat data rekomendasi belum tersedia di [sign-off-dialogs.tsx](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/wosig-fe/apps/web/src/components/signature/sign-off-dialogs.tsx:66); tes memeriksa tombol, pesan, aksi muat ulang, dan perilaku saat data tersedia di [sign-off-dialogs.test.tsx](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/wosig-fe/apps/web/src/test/components/signature/sign-off-dialogs.test.tsx:21).

Findings:
- Tidak ada.

Coverage: Diff FE yang diberikan; perubahan dan pemanggil `ConfirmDialog`/`SignDialog`; tes terkait; aturan frontend dan panduan DS pada `docs/DESIGN.md`.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Repository tidak diubah.
```

## be-r1 be1

```text
Verdict: REVISE  
Summary: [Certain] Ada satu temuan medium pada gate koreksi Prodev. Daftar unit dikumpulkan sebelum lock Projection, sehingga unit baru dapat lolos dari pemeriksaan stage.

Findings:
- id: F1
  severity: medium
  rule: D14, BR22
  path: apps/api/src/modules/application/prodev/recommendation/recommendation.service.ts:186
  evidence: `periods` dibaca sebelum lock unit dan lock Projection. Jika upsert membuat WO untuk periode baru setelah pembacaan itu, koreksi menunggu lock Projection, lalu `assertUnitStage` hanya memeriksa `units` dari daftar lama. Maker dapat mengajukan unit baru sebelum koreksi berjalan; koreksi tetap tersimpan saat unit DIAJUKAN.
  fix: Cegah perubahan koreksi saat ada periode WO yang tidak tercakup oleh unit lock. Pertahankan urutan lock unit lalu Projection; setelah lock Projection, pastikan himpunan periode tetap sama dan batalkan transaksi bila berubah, lalu minta klien mencoba lagi.

Coverage: Membaca AGENTS.md, aturan backend, checklist backend-code-review dan backend-security-review, baris plan T29–T35, serta bagian BR21–BR30 dan flow concurrency. Memeriksa logika stage, approver sign/revoke, gate writer, RM save/reset, koreksi Prodev, serta tes route approver dan writer.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa setiap file dalam slice secara menyeluruh; fokus pada jalur yang diperlukan untuk temuan ini.
```

## be-r1 be2

```text
Verdict: REVISE  
Summary: [Certain] Ditemukan dua masalah pada pemfilteran dan biaya query daftar Kandidat WO. Keduanya melanggar perilaku BR24 dan aturan D09.

Findings:
- id: F1
  severity: medium
  rule: D09
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.units.shared.ts:58
  evidence: `Promise.all([...distinct].map(... computeUnitStage(db, unit)))` menjalankan satu pemeriksaan database per unit. Dengan hingga 500 ID dari `MAX_CANDIDATES`, daftar dapat memicu ratusan pemeriksaan paralel; unit DIAJUKAN atau DIRILIS juga menjalankan hitungan dan pemeriksaan alokasi per unit pada baris 77–86. Daftar kandidat dan respons approvers sama-sama memanggil fungsi ini.
  fix: Batch pembacaan konten, status approval, dan alokasi untuk semua unit; hitung stage dari hasil batch.
- id: F2
  severity: medium
  rule: D10
  path: apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:325
  evidence: `findOpenWorkOrderIds` membatasi hasil menjadi 500 sebelum `classifyOpenWorkOrders` menyaring WO unit DRAFT pada baris 327. Jika 500 WO tersembunyi mendahului WO DIRILIS atau legacy, WO yang boleh dibeli tidak muncul. Respons juga kehilangan informasi unit DRAFT yang terpotong. Ini mengonfirmasi F3 pada bukti keamanan.
  fix: Terapkan batas setelah penyaringan stage, dengan pengambilan bertahap yang tetap dibatasi hingga mendapat 500 WO terlihat.

Coverage: Membaca diff, AGENTS.md, tugas T29–T35, aturan backend, checklist code review dan security review, serta bagian BR21–BR30 dan AC38–AC50 pada dokumen modul. Meninjau empat berkas produksi yang berubah, skema shared, seluruh berkas tes yang tercantum dalam slice, jalur insert alokasi PO, dan tes stage, gate, kebocoran, serta alokasi.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi.
```

## be r2 (Orca worker ctx_3c51d7c96146)

```text
Verdict: APPROVED
Earlier findings: be1 F1 closed (recommendation.service.ts:190-198 locks the unit set, takes the Projection lock, re-reads the set, throws STALE_VERSION if changed); be2 F2 closed (candidates.service.ts:325-354 obtains visible ids before MAX_CANDIDATES; candidates.units.test.ts:175-184 seeds 510 hidden rows).
Findings: none.
```

## QA fix round (Orca worker ctx_9db47ee4f19a)

```text
Verdict: APPROVED
Summary: the diff fixes the natural key per kind in the API response and the dialog title without the repeated period. No high or medium finding.
```

## DOCS finish delta (Orca worker ctx_20ce18d1f91d)

```text
Verdict: APPROVED; docs-only diff, no findings. No apps/ or packages/ path changed; PRD status, QA PASS and sign-off, WF/WFW rows pass, finding ids unique, SA/ARC/BE/FE/QA ledger commits exist.
```
