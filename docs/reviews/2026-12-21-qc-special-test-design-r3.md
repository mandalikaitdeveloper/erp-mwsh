# Review — qc special test, DESIGN r3

- Reviewed SHA: 2aaae2937 (delta from ff8028711)
- Reviewer: codex (Orca 1.4.314, Codex 0.179.0), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Author: claude-opus-5-5 (this session)
- Verdict: REVISE (1 high, 5 medium, 1 low)
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Jalur posting yang dirujuk masih menolak HOLD untuk DIRECT di Gudang QC. Pengaman saldo dan pemulihan setelah jawaban hilang juga belum lengkap.

Findings:
- id: F1
  severity: high
  rule: BR11, BR12, D14
  path: docs/modules/qc/special-test/api.md:68–70,108–114
  evidence: AC39 mengharuskan DIRECT di Gudang QC memakai HOLD. postGoodsIssueBatch memanggil postGoodsIssues yang menolak semua DIRECT selain GOOD (goods-issue.shared.ts:162–165,235–237). Pengecualian di flow.md:35 hanya melewati assertNoFinalDecisionWaits. Pemeriksaan itu sudah mengecualikan DIRECT pada baris 158.
  fix: Nyatakan pengecualian pada pemeriksaan GOOD khusus untuk posting internal HOLD milik uji merusak di QC_WAREHOUSE. Pertahankan pemeriksaan hitung, saldo, dan pembatasan manual. Uji kedua jalur pada lot DIRECT yang sama.
- id: F2
  severity: medium
  rule: BR11, D13, S12, S13
  path: docs/modules/qc/special-test/data.md:99–106
  evidence: Setelah commit, ubah source_condition satu item dari HOLD ke GOOD. Kuantitas dan lot tetap cocok. Tambahan item GOOD 13 pada dokumen HOLD 13 juga lolos UNIQUE karena kunci mencakup source_condition (schema.prisma:3798). Pembalikan memakai kondisi setiap item (issue.service.ts:524–531).
  fix: Bekukan item pengeluaran khusus setelah pembuatan atau periksa kembali tepat satu item HOLD, lot, jumlah, dan induknya. Cakup penghapusan serta pemindahan item. Uji perubahan kondisi dan penambahan item kedua.
- id: F3
  severity: medium
  rule: BR22, D13, S12
  path: docs/modules/qc/special-test/data.md:107–109
  evidence: Pemeriksaan saldo hanya dipicu UPDATE special_sample_qty atau perubahan status dokumen. INSERT lot dengan accepted_qty 1.000, hold_qty 1.000, dan special_sample_qty 13 lolos tanpa dokumen. CHECK saldo lama tidak membaca kolom baru (20261019090000_qc_incoming/migration.sql:882–885). INSERT pengeluaran POSTED tanpa memperbarui saldo juga tidak memicu pencocokan.
  fix: Periksa saldo saat INSERT lot dan INSERT pengeluaran khusus, serta setiap perubahan yang memengaruhi jumlah POSTED. Tambahkan kedua kasus ke AB12 dan pertahankan pembalikan sah.
- id: F4
  severity: medium
  rule: FS12, FQ08, DS-M07
  path: docs/modules/qc/special-test/ui.md:178–186
  evidence: Saat jawaban penolakan hilang, pengiriman ulang set-special-default dapat menerima STALE_VERSION setelah replay (sampling-standard.service.ts:149–152,203–207,539–541). Daftar baru melewatkannya. Daftar archive juga belum memuat SAMPLING_STANDARD_IS_SPECIAL_DEFAULT dari api.md:136. use-command-outcome.ts:246–249 hanya memastikan penolakan yang terdaftar. Formulir bisa terus terkunci.
  fix: Warisi kode set-default termasuk STALE_VERSION dan SAMPLING_STANDARD_NOT_FOUND. Tambahkan kode arsip baru pada archive. Tetapkan urutan dan klasifikasi QC_SPECIAL_DEFAULT_MISSING serta QC_SPECIAL_TEST_NOT_ALLOWED untuk Simpan. Uji penolakan pasti dan 429. Replay mengonfirmasi hasil lama. Baca ulang tanda aktif jika penerbit lain sudah memindahkannya.
- id: F5
  severity: medium
  rule: BR5, BR7, FD05
  path: docs/modules/qc/special-test/ui.md:76,170,176
  evidence: Kartu dikosongkan saat Simpan menyatakan versi sudah diarsipkan. Namun POST mengembalikan SAMPLING_PLAN_CHANGED umum tanpa identitas kartu (incoming-decision-rules.shared.ts:106–113). GET sampling-plans yang mengembalikan SAMPLING_STANDARD_NOT_PUBLISHED atau 404 (incoming.decision.service.ts:94–101). Aturan gagal baca justru mempertahankan pilihan dan menonaktifkan Simpan.
  fix: Saat memilih atau menyegarkan versi, bedakan versi hilang melalui isSamplingVersionGone dari gangguan sementara. Kosongkan pilihan dan alasan kartu terkait, lalu gunakan default jika ada. Uji dua kartu tanpa default ketika satu versi diarsipkan.
- id: F6
  severity: medium
  rule: FS10, FS12, FQ08, DS-M07
  path: docs/modules/qc/special-test/ui.md:124,178–186
  evidence: Delta mengubah Balik pada detail Goods Issue, tetapi hanya mencakup pemulihan dua perintah lain. use.issue.ts:81–87 memakai useQCMutation. issue.service.ts:19–21,58 mengirim pembalikan tanpa isCurrent. Setelah 13 unit kembali dan jawaban hilang, perubahan alasan menghasilkan kunci baru (qc-mutation.ts:15–18). Penolakan berikutnya tidak memastikan hasil awal.
  fix: Terapkan useCommandOutcome pada Balik yang berubah. Pertahankan identitas, alasan, versi, dan kunci selama hasil belum pasti. Uji replay, penolakan setelah pemeriksaan replay, dan kegagalan muat ulang setelah sukses.
- id: F7
  severity: low
  rule: BR17, BR22
  path: docs/modules/qc/special-test/README.md:186
  evidence: Frasa “every rule that compares with the accepted quantity” mencakup pembanding hasil hitung. incoming-decision-forms.ts:148 dan incoming-final-form.schema.ts:57 meneruskan lot_qty ke rejectedByCount (final-decision-calculation.ts:62). Mengganti 1.000 dengan 987 di sana menampilkan Issue Kuantitas 13 pada AC31 sekalipun hasil hitung tepat.
  fix: Batasi pengurangan ke pembanding penolakan dan status yang disebut api.md:89–91. Pertahankan accepted_qty asli untuk selisih hitung. Tegaskan Issue Kuantitas 0 pada AC31.

Fixed check: F1 fixed, F2 fixed, F3 fixed, F4 fixed, F5 not fixed (kondisi, jumlah item, dan pemicu INSERT belum lengkap), F6 fixed, F7 not fixed (kode penolakan setelah replay belum lengkap), F8 not fixed (pemulihan arsip bergantung pada respons Simpan yang tidak membedakan arsip), F9 fixed, F10 not fixed (keputusan lokasi sudah benar, jalur internal masih terkena pemeriksaan GOOD), F11 fixed, F12 fixed.
Coverage: [Certain] HEAD 2aaae2937. Saya memeriksa delta ff8028711..2aaae2937 pada README.md, api.md, data.md, flow.md, dan ui.md terhadap disposisi r2 F1–F12. Saya mencocokkan posting, kunci, replay foto, saldo, reversal, cetak, pemilihan versi, dan konfirmasi dengan kode rujukan, migrasi, katalog backend dan frontend, DESIGN.md, serta testing-policy.md.
Limitations: Ulasan statis terbatas pada delta dan rujukan terkait. Sesuai tugas, saya tidak mengubah berkas atau menjalankan fetch, tes, gate, migrasi, atau browser.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | accepted — api.md Destructive Goods Issue and flow.md: internal option `specialTestHold` allows source HOLD for a `DIRECT` lot in `QC_WAREHOUSE`; routes never pass it; manual issues keep GOOD only |
| F2 | accepted — data.md: trigger on insert, update, and delete of `qc_issue_items`: exactly one HOLD item, quantity, lot, no move; AB12 extended |
| F3 | accepted — data.md: the balance match also fires on insert of `qc_lots`, insert of a special-test Goods Issue, and item changes; AB12 extended |
| F4 | accepted — ui.md States: `set-special-default` takes the post-replay codes of `set-default` (incl. `STALE_VERSION`, `SAMPLING_STANDARD_NOT_FOUND`); `archive` adds `SAMPLING_STANDARD_IS_SPECIAL_DEFAULT`; Simpan adds `QC_SPECIAL_DEFAULT_MISSING` and `QC_SPECIAL_TEST_NOT_ALLOWED`. Correction found while fixing: Simpan uses `useLotCommandRecovery`, not `useCommandOutcome` directly |
| F5 | accepted — ui.md States: the plan read of each card uses `isSamplingVersionGone`; a gone version clears only that card; "Tampilkan Rencana Terbaru" reads every card |
| F6 | partly accepted — the reversal recovery of `useQCMutation` is pre-existing and the change only adds one refusal and a disabled state; migrating it to `useCommandOutcome` is out of scope (AGENTS.md Coding guidelines 6). ui.md states that the hook keeps its key for the same payload and that the new refusal reloads the detail. Also corrected: `use.issue.ts:35` codes belong to the create hook, not to reversal |
| F7 | accepted — BR22 limits the subtraction to the reject and status rules; api.md: `rejectedByCount` keeps `accepted_qty`; AC31 states Issue Kuantitas 0 |
