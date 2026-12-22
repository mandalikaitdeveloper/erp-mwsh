# CODE review of the QC error focus, round 2

- Reviewed commit: `75d443b2b` (delta of round 1, with `63743280d..75d443b2b` as context)
- Reviewer: codex (Orca worker, detached review worktree), model `gpt-6.3-astra`, effort high
- Builder: Claude Code (claude-opus-5-6)
- This was the last round of the review cap (2)

## Dispositions

| Finding | Severity | Disposition |
|---|---|---|
| F1 `../../` import of the hook in `incoming-receive-dialog.tsx` | high | Accepted, fixed: `@/features/qc/use.focus-first-error` (FA05) |
| F2 an open file preview swallows the focus request | medium | Accepted, fixed: the request waits until the preview gave the focus back, and it ends when Terima Fisik closes. RED, then GREEN. Mutation: 3 of 4 changes failed a test. The fourth (release at the close instead of after the focus return) gives the same result |

The fixes have no review yet: the cap is used. The user decides about one more round on the delta.

## Reply

Verdict: REVISE
Summary: [Certain] Keempat dialog yang dikeluarkan beserta tesnya sudah sesuai dengan 63743280d. Penutupan A-F4 valid karena kelima dialog memblokir Tutup selama pengiriman ulang. Satu pelanggaran FA05 dan satu masalah fokus saat pratinjau terbuka masih perlu diperbaiki.
Findings:
- id: F1
  severity: high
  rule: FA05
  path: apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:21
  evidence: [Certain] outside delta. Saat Terima Fisik memuat hook dari akar qc, impor baru memakai `../../use.focus-first-error`. Diff 63743280d..9fcabe374 menambahkan jalur lintas folder ini. Pelanggarannya sama dengan B-F2 pada Selesaikan Pinjaman.
  fix: Gunakan `@/features/qc/use.focus-first-error` seperti empat dialog lainnya.
- id: F2
  severity: medium
  rule: FU10, DS-O04, N2–N3
  path: apps/web/src/features/qc/use.focus-first-error.ts:33-37
  evidence: [Likely] Pada DIRECT, server menolak gudang saat daftar masih dimuat. Tekan Lihat pada Packing List tersimpan sebelum daftar tersedia. Saat daftar tiba, Pratinjau Lampiran masih menahan fokus. incoming-receive-dialog.tsx:83 tidak memeriksa pratinjau di baris 361–363. Hook menandai permintaan selesai meski fokus gagal berpindah. Setelah pratinjau ditutup, Gudang sesudah QC tetap tidak mendapat fokus.
  fix: Tunda permintaan selama pratinjau terbuka. Batalkan saat sesi Terima Fisik berakhir. Uji daftar yang selesai dimuat selama pratinjau dan periksa fokus setelah pratinjau ditutup.
Coverage: 75d443b2b, delta ronde 2, disposisi ronde 1, lima formulir, onInvalid, shouldFocusError, pemanggil QCFormError, dialog bertumpuk, tes, ledger, dan bukti keamanan.
Limitations: Tinjauan statis sesuai tugas. Saya memakai bukti penulis untuk 276 tes lulus, mutasi, typecheck, dan keamanan. Saya tidak menjalankan tes, build, gate, atau peramban. test:ui lengkap menunggu CI.
