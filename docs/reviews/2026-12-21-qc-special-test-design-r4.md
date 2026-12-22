# Review — qc special test, DESIGN r4

- Reviewed SHA: e54c486a5 (delta from 2aaae2937)
- Reviewer: codex (Orca 1.4.314, Codex 0.179.0), model gpt-6.3-astra, effort high, detached review worktree `jawfish-review`
- Author: claude-opus-5-5 (this session)
- Verdict: REVISE (3 medium)
- Transport: `worker_done`, SHA match, `git status --short` empty before and after

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Lima temuan r3 sudah diperbaiki. Pemulihan penetapan default dan pembalikan Goods Issue masih memerlukan revisi.

Findings:
- id: F1
  severity: medium
  rule: FS10, FS12, FQ08, ADR 0015 §7
  path: docs/modules/qc/special-test/ui.md:190–192
  evidence: Desain menganggap IDEMPOTENCY_CONFLICT saat Kirim Ulang sebagai penolakan pasti. sampling-standard.service.ts:129–138 menghasilkannya saat memeriksa hash rekaman replay, sebelum pemeriksaan transisi. docs/architecture/0015-mutation-outcome-states.md:46–50 secara eksplisit mempertahankan status belum pasti untuk 409 ini.
  fix: Gunakan hanya tiga kode pascareplay set-default. Uji bahwa IDEMPOTENCY_CONFLICT dan 429 saat Kirim Ulang mempertahankan status belum pasti, kunci, dan isi permintaan.
- id: F2
  severity: medium
  rule: S11, FD05, FS12
  path: docs/modules/qc/special-test/ui.md:190–194
  evidence: Desain menyatakan “A replay success sets the mark”. Penerbit pertama menandai A dan kehilangan jawaban. Penerbit kedua memindahkan tanda ke B. Pengiriman ulang pertama mengembalikan hasil lama A sebelum pemeriksaan versi, sehingga STALE_VERSION tidak terjadi (sampling-standard.service.ts:138–152,539–541). Pesan “sekarang menjadi default” di ui.md:142 bisa salah.
  fix: Nyatakan bahwa replay hanya mengonfirmasi operasi awal. Baca ulang detail setelah sukses dan gunakan special_default_slug terkini untuk tanda aktif. Uji urutan A, B, replay A dengan B tetap aktif.
- id: F3
  severity: medium
  rule: FS10, FS12, FQ08, DS-M07
  path: docs/modules/qc/special-test/ui.md:124,196–198
  evidence: FS12 (frontend-dev-flow/references/rules.md:132) mewajibkan adopsi saat layar lama berubah. Backlog B5 mencakup useQCMutation (docs/plans/2026-11-25-mutation-outcome-states.md:384). Desain mengubah aksi Balik dan penanganan 409. Setelah 13 unit kembali dan jawaban hilang, qc-reason-dialog.tsx:63–73,99 tetap mengizinkan perubahan alasan. qc-mutation.ts:15–18 lalu membuat kunci baru. Penolakan “Goods Issue sudah dibalik” tidak mengonfirmasi percobaan awal.
  fix: Batasi perubahan pada Balik Pengeluaran. Gunakan useQCCommand milik halaman seperti useIssueReturn, teruskan isCurrent, dan kunci alasan, versi, serta kunci selama hasil belum pasti. Uji replay, penolakan pascareplay, pergantian identitas, dan gagal muat ulang setelah sukses.

Fixed check: F1 fixed. F2 fixed. F3 fixed. F4 not fixed (kode baru sudah tercakup, tetapi konflik kunci dan replay setelah pemindahan tanda masih keliru). F5 fixed. F6 not fixed (perilaku lama terkonfirmasi, tetapi pengecualian lingkup bertentangan dengan FS12 untuk layar yang berubah). F7 fixed.
Coverage: [Certain] HEAD e54c486a5. Delta tersimpan identik dengan git diff 2aaae2937..e54c486a5 untuk lima dokumen. Saya memeriksa disposisi r3, jalur DIRECT/HOLD, pemicu item dan saldo, AB12, AC31, pemilihan versi, replay, serta pembalikan. Saya mencocokkannya dengan kode terkait, katalog backend dan frontend, DESIGN.md, ADR 0015, dan testing-policy.md.
Limitations: Tinjauan statis hanya mencakup delta dan rujukan terkait. Sesuai tugas, saya tidak mengubah berkas atau menjalankan fetch, tes, gate, migrasi, atau browser.

## Dispositions

| Finding | Disposition |
|---|---|
| F1 | accepted — ui.md States: `set-special-default` refuses definitely only on the three post-replay codes of `set-default`; 429 and `IDEMPOTENCY_CONFLICT` keep the outcome unknown (ADR 0015 §7) |
| F2 | accepted — ui.md: a replay success confirms only the first send; the page reads the detail again and shows the mark from `special_default_slug`; the toast no longer says "sekarang" |
| F3 | accepted (the r3 F6 rejection did not hold: FS12 asks a touched backlog screen to adopt the rule) — ui.md: "Balik" moves to a page-owned `useQCCommand` as `useIssueReturn`, with `isCurrent`; other reversal hooks stay |
