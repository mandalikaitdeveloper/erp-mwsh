# CODE review fe r2 — item stock S7c2 (delta)

Reviewed commit: d70959eaf (feature/item-stock-s7c2-fe; delta git diff 95196cc0e..d70959eaf -- apps/web, 2217 lines, 33 files)
Reviewer: Codex CLI gpt-6-luna, effort high, `codex exec -s read-only`, 8 slices in parallel in the detached worktree item-stock-s7c2-review-fe (`git status` clean before and after). The reviewer family changed from r1 because the fix author is now claude:sonnet (plan Execution Context, executor change).
Author: Claude Code (claude:sonnet) for the fixes
Verdict: REVISE (2 medium, 1 low); R2, R4, R5, R6, R7, R8 APPROVED

## Dispositions (orchestrator, 2026-12-04)

| Finding | Sev | Disposition |
|---|---|---|
| R1-F1 replay test compares only call 1 with call 2 | low | accepted: assert slug, payload, key, and `isCurrent` on each call |
| R3-F1 "Tutup" while uncertain closes the dialog but keeps the correction mode open | medium | accepted: "Tutup" leaves the correction mode; drafts, reason, and the page-owned attempt stay, and re-entry shows them with "Kirim Ulang" |
| R3-F2 no CorrectionModeBar tests | medium | rejected with evidence: `apps/web/src/test/warehouse/stock-opname/detail-commands.test.tsx:173-211` covers the payload with the shared reason and key, the 422 row mapping, the Buang confirm, and the uncertain close; that file was in slice R4 (APPROVED), not in R3 |

## Raw replies


### R1

Verdict: REVISE
Summary: [Certain] Invalidasi my-tasks, stok item, transfer, detail Gudang, dan `staleTime` sudah ditambahkan. Satu tes hook belum memeriksa payload terhadap input yang diharapkan, sehingga finding FQ07 ronde pertama belum sepenuhnya ditutup.

Findings:
- id: F1
  severity: low
  rule: FQ07
  path: apps/web/src/test/warehouse/stock-opname/use.stock-opname.test.tsx:490
  evidence: Tes hanya membandingkan body panggilan pertama dan kedua. Kedua panggilan dapat memakai payload yang salah dan tes tetap lulus.
  fix: Bandingkan argumen service setiap panggilan dengan slug, payload input yang diharapkan, `idempotency_key`, dan callback `isCurrent`.

Coverage: Memeriksa delta pada kelima berkas yang ditentukan; disposisi finding ronde pertama yang menyentuh berkas tersebut; invalidasi cache; freshness query; tes sort LEGACY, penolakan 4xx, dan replay; serta alur idempotensi FS10/FS12.
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi.

### R2

Verdict: APPROVED  
Summary: **[Certain]** HEAD cocok dengan `d70959eaf`. Perbaikan r1 yang terkait dengan slice ini sudah terlihat, dan saya tidak menemukan defect baru pada delta.

Findings: None.

Coverage: Memeriksa hunks `add-item-dialog.tsx`, `stock-opname.schema.ts`, `add-item-dialog.test.tsx`, dan `stock-opname.service.test.ts`; termasuk skema form, validasi FG/RM, alur slot percobaan, serta risiko panggilan per baris.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Pemeriksaan dibatasi pada delta yang ditentukan.

### R3

Verdict: REVISE
Summary: Commit `d70959eaf` matches the requested hash. The correction history changes address the accepted alignment and loading findings, but uncertain correction mode cannot close, and its required behavior remains untested.

Findings:
- id: F1
  severity: medium
  rule: DS-M07
  path: apps/web/src/features/warehouse/stock-opname/components/detail/correction-bar.tsx:73
  evidence: After the user confirms “Tutup” while the outcome is uncertain, `onConfirm` does not call `onCancel`. The confirmation closes, but correction mode stays open.
  fix: Let the user close correction mode while preserving the page-owned attempt and its drafts. Test confirming “Tutup” during an uncertain outcome.
- id: F2
  severity: medium
  rule: FQ08
  path: apps/web/src/test/warehouse/stock-opname/correction.test.tsx:6
  evidence: The tests cover only `CorrectionBar` and `CorrectionHistory`. They do not exercise `CorrectionModeBar`’s request payload, server field-error mapping, uncertain resend, or cancel confirmation; the accepted r1 test finding remains open.
  fix: Add component tests for those `CorrectionModeBar` paths, including same-key and same-payload resend after an uncertain result.

Coverage: Verified the requested commit hash; read the r1 dispositions; reviewed the specified diffs and file context; checked frontend rules, UI guidance, and code/security review checklists. The correction history now right-aligns quantity cells and shows a loading state.
Limitations: Did not run tests or gates, as instructed. Did not inspect parent call sites, so I could not verify that they pass the shared attempt slot. `team:whoami` could not verify team mode because `origin/staging` was unreachable.

### R4

Verdict: APPROVED  
Summary: [Certain] Perubahan yang ditinjau memperbaiki temuan R1 terkait mode koreksi dan dialog blocker. Slot percobaan tetap dimiliki halaman, dan tes baru memeriksa pengiriman ulang dengan kunci serta payload yang sama.

Findings:
- none

Coverage: Commit `d70959eaf` cocok. Saya meninjau hunks dan konteks tiga file yang ditentukan, termasuk disposisi R1, FS10/FS12, serta perilaku tes.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Pemeriksaan dibatasi pada tiga file yang ditentukan.

### R5

Verdict: APPROVED  
Summary: [Certain] Perbaikan R1 yang tercakup sudah sesuai: mode koreksi tidak kehilangan draf, keputusan `can_act` dari server tidak ditimpa, dan wording ITEM diperbarui. Tes delta juga mencakup kasus negatif dan payload alasan koreksi.

Findings: None

Coverage: Memeriksa delta pada empat file yang ditentukan, konteks komponennya, aturan frontend, checklist CODE dan security, serta aturan UI yang relevan.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau perubahan di luar delta.

### R6

Verdict: APPROVED  
Summary: **[Certain]** HEAD cocok dengan commit `d70959eaf`. Perbaikan r1 yang relevan sudah ada, dan delta yang ditinjau tidak menambahkan temuan.

Findings: none

Coverage: Hunks dan konteks lima file yang diminta; disposisi r1; aturan frontend, pedoman UI, dan bukti security review berstatus PASS.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi.

### R7

Verdict: APPROVED  
Summary: [Certain] Perubahan memperbaiki temuan R1 yang diterima pada irisan ini. Delta juga menambahkan tes untuk aksi saat sisi gudang beku atau transfer ditahan, tanpa menemukan cacat baru.

Findings: None

Coverage: Memverifikasi HEAD `d70959eaf`, disposisi R1, dan delta pada lima file yang ditentukan. Memeriksa aksi edit, persiapan, persetujuan penerimaan, konfirmasi retur, langkah kartu, pemakaian kelas badge bersama, serta bukti tes terhadap perilaku tersebut. Mencocokkan perubahan dengan aturan frontend, checklist CODE dan keamanan frontend, serta pola badge di `docs/DESIGN.md`.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau kode di luar delta, kecuali untuk konteks yang diperlukan.

### R8

Verdict: APPROVED  
Summary: [Certain] Dua temuan ronde 1 yang terkait sudah ditangani: kelas badge ditampilkan bersama, dan tes hook memastikan 409 gudang beku tidak menawarkan kirim ulang. Delta yang ditinjau tidak menambah temuan.

Findings:
- none

Coverage: Commit terverifikasi `d70959eaf`. Saya meninjau hunks dua file tes yang ditugaskan, konteks komponen terkait, aturan frontend, checklist CODE dan security, serta aturan badge di `docs/DESIGN.md`. Tes 409 memeriksa status kegagalan, error, ketiadaan opsi kirim ulang, dan satu panggilan layanan.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. `bun run team:whoami` gagal memeriksa mode tim karena `origin/staging` tidak terjangkau.
