# Item issuance S1b — CODE review fe r1

- Reviewed SHA: 57e59069b (`git diff df20e5df4..57e59069b -- apps/web`, 5 slices)
- Reviewer: Codex (Orca workers), `gpt-6-luna`, effort `medium`; run `run_02787c85bb47`; review worktree `../item-issuance-review` clean before and after
- Dispatches: s1 ctx_66b4d333323f, s2 ctx_5364513c5163, s3 ctx_71292fb659e3, s4 ctx_80cbac9cf5cf, s5 ctx_6911483187f4
- Verdicts: s1 APPROVED, s2 APPROVED, s3 APPROVED, s4 REVISE (1 medium), s5 REVISE (3 high, 1 medium)
- Fix commits: 1aaa63181 (s4 F1), 420d7a1a2 (s5 F1–F4), fix dispatch ctx_e2768661272c

## Dispositions

- s4 F1 (medium, DS-O05, FU04): channel inputs stay editable while the save runs; an edit made during the request is lost when the save succeeds and the page leaves. **Accepted:** freeze the channel inputs while busy (fix dispatch).
- s5 F1 (high, FU01): `<input type="file" hidden>` in `import-upload-section.tsx:68`. Confirmed against `.agents/skills/import-pipeline/SKILL.md:167` and FU01 (`frontend-dev-flow/references/rules.md:106`). **Accepted:** use the `@/components/ui/input` primitive. Note: the slice 1 item import page has the same pattern (`apps/web/src/features/item/import/components/import-upload-section.tsx:28-35`); outside this plan, reported to the user.
- s5 F2 (high, FU01): the preview renders with `Table`, not `DataTable`. **Accepted:** `DataTable` with the 200-row steps kept. Slice 1 `features/item/import/components/import-preview-section.tsx:19` has the same pattern (reported to the user).
- s5 F3 (high, FT08): row key with the array index (`import-preview-section.tsx:45`). **Accepted:** key from `source_row` and `channel_code`.
- s5 F4 (medium, FU04): a new file while an old preview shows keeps the old preview executable. **Accepted:** enter the upload state at once, hide or disable the old preview, block execute until the new preview settles.

Severity note: s5 F1–F3 are rule violations without a data effect; they are fixed in this branch as the reviewer asks.

## Replies (verbatim)

## worker_done msg_034902cbf219 ctx_5364513c5163 CODE review approved: fe-s2
Verdict: APPROVED
Summary: [Certain] Tidak ada temuan terbuka pada slice fe-s2. Route guards, validasi search, urutan sidebar, dan scope seluruh sepuluh key sesuai dokumen dan aturan yang diperiksa.

Findings:
- None.

Coverage: AGENTS.md; docs/modules/item/issuance/{README.md,ui.md,api.md,data.md,flow.md}; docs/plans/2026-11-27-item-issuance.md task rows and notes; frontend rule catalog, DESIGN.md screen rule index, testing policy, frontend-auth checklists, frontend-code-review checklist, frontend-security-review checklist; full target diff and all 14 named route/config/test files. Checked idempotency, race-condition, and N+1 scenarios; this slice introduces no writes or data fetching.
Limitations: Did not run tests or gates, as instructed. Backend route behavior and runtime browser behavior were outside this slice.
## worker_done msg_374bd28a6b9a ctx_66b4d333323f CODE review approved: fe-s1
Verdict: APPROVED
Summary: No actionable frontend defects were found in the reviewed API client, item delete messaging, or tests.

Findings:
- None.

Coverage: Read AGENTS.md, all five item issuance module docs, plan rows T12 and T18 and notes N4/N8, frontend rule catalog and referenced review/auth checklists, docs/DESIGN.md DS-M07, and testing policy. Reviewed every listed source and test file plus the requested diff; assessed idempotency (absolute save and lock actions), races (query invalidation and outcomes), N+1 (single request per list/detail and paged channel lookup), auth/contract usage, exact service calls, query keys/invalidation, BR13, AC19, and AC20.
Limitations: Did not run tests or gates as instructed; relied on source and the builder evidence recorded in the plan ledger.
## worker_done msg_4060adaa799a ctx_80cbac9cf5cf REVISE: Catat inputs remain editable during save
Verdict: REVISE
Summary: [Certain] The page meets the reviewed Catat behavior, but channel quantities remain editable while a save is pending. A change made during that interval is discarded when the pending save succeeds and navigates away.

Findings:
- id: F1
  severity: medium
  rule: DS-O05, FU04
  path: apps/web/src/features/item/issuance/catat/catat-page.tsx:197
  evidence: `CatatChannelTable` receives only `frozen={uncertain}`, while `busy` is used to disable the item picker, period picker, and submit buttons. `catat-channel-table.tsx:48` therefore leaves active inputs editable during `save.mutateAsync`; scenario: submit quantity 20 → while request is pending edit to 25 → first request succeeds → `leave()` navigates away, discarding 25.
  fix: Freeze channel inputs while `busy` as well as while `uncertain`, or otherwise preserve and guard changes made after the submitted snapshot.

Coverage: Read AGENTS.md, issuance README/ui/api/data/flow docs, T15/N8 plan rows, all six requested slice files, frontend rule catalog, testing policy, DESIGN.md, and frontend code-review/security-review/auth skills. Checked shared-contract usage, Catat validation/conversion, route/API interaction via the mutation hook, auth relevance, and AC1/6/7/8/10 behavior in source and tests. Integrity scenarios: idempotency—resend retains the original absolute-value request body, so replaying it has the same intended result; race conditions—page sends the loaded item/period and server-side locking is outside this UI slice; N+1—page does not make API calls per channel row. No tests or gates were run, as instructed.
Limitations: Could not execute tests, gates, or browser checks by instruction. This review covers only the assigned Catat FE slice; backend authorization and transaction guarantees were assessed from module docs and plan, not re-reviewed in implementation.
## worker_done msg_2becf201a8ed ctx_71292fb659e3 CODE review approved: FE slice T14
Verdict: APPROVED
Summary: [Certain] Saya meninjau diff FE T14 terhadap dokumentasi modul, rencana, katalog aturan frontend, desain, dan kebijakan tes. Tidak ditemukan temuan berkeparahan tinggi atau sedang pada slice ini.

Findings:
- Tidak ada temuan.

Coverage: Memeriksa 15 file slice yang disebutkan, termasuk komponen daftar FG/RM, tabel dan kolom rekap dari lookup channel, filter dan tab, toolbar laporan, menu baris, panel kunci, state kosong, serta tes UI dan fixture. Memeriksa dokumen modul README/ui/api/data/flow, baris T14 dan catatan rencana, aturan frontend, DESIGN.md, kebijakan testing, dan checklist code review/security/auth. Idempotency: lock/unlock mengirim aksi absolut; pengulangan lock atau unlock menghasilkan status yang sama. Race: komponen daftar tidak menulis data; submit panel memakai useSingleFlight untuk mencegah pengiriman ganda dalam satu interaksi. N+1: pemuatan daftar dan lookup berada pada hook tingkat layar; tidak ada permintaan API per baris yang terlihat pada slice ini.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa perilaku runtime/browser atau implementasi backend di luar konteks yang diperlukan untuk memeriksa kontrak layar.
## worker_done msg_1cb48e742a01 ctx_6911483187f4 CODE review fe-s5: REVISE
Verdict: REVISE
Summary: Empat temuan ditemukan: dua pelanggaran wajib pada kontrol file dan tabel, satu key baris memakai indeks, serta race antara unggah dan eksekusi preview lama.

Findings:
- id: F1
  severity: high
  rule: FU01
  path: apps/web/src/features/item/issuance/import/components/import-upload-section.tsx:68
  evidence: Komponen memakai `<input type="file" hidden>`. Import-pipeline §8 menyebut hidden native file input sebagai anti-pattern dan mengarahkan ke primitive `@/components/ui/input`; FU01 juga melarang raw input dalam fitur. Skenario: pengguna keyboard mengaktifkan tombol Pilih File; kontrol tersembunyi native menjadi jalur input yang tidak mengikuti primitive aksesibilitas standar proyek.
  fix: Gunakan primitive Input yang disediakan proyek untuk memilih file dan pertahankan label serta batasan CSV.
- id: F2
  severity: high
  rule: FU01
  path: apps/web/src/features/item/issuance/import/components/import-preview-section.tsx:33
  evidence: Tabel preview memakai primitive `Table` langsung; FU01 menetapkan DataTable untuk tabel data. Skenario: preview 201 baris dirender lewat tabel buatan sendiri, sehingga perilaku tabel tidak memakai komponen data tabel standar.
  fix: Render preview dengan `DataTable` dan pertahankan pemuatan bertahap 200 baris.
- id: F3
  severity: high
  rule: FT08
  path: apps/web/src/features/item/issuance/import/components/import-preview-section.tsx:45
  evidence: Key baris berisi indeks array: `key={`${row.source_row}-${row.channel_code}-${index}`}`. Skenario: saat daftar baris berubah urutan, indeks berubah dan React mengganti identitas baris meski source_row dan channel_code tetap sama.
  fix: Gunakan identitas data yang stabil, seperti gabungan source_row dan channel_code, tanpa indeks array.
- id: F4
  severity: medium
  rule: FU04
  path: apps/web/src/features/item/issuance/import/components/issuance-import-page.tsx:56
  evidence: Saat `readFileHead` menunggu, `uploaded` lama tetap tampil dan tombol eksekusi tidak dinonaktifkan oleh `preview.isPending` (baris 127 hanya meneruskan `execute.isPending`). Skenario race: pilih file B ketika preview A tampil, lalu eksekusi A sebelum B selesai dibaca; B dapat tampil setelahnya sementara status tetap menunjuk A. Ini dapat membuat operator mengira file B yang dieksekusi.
  fix: Masuk ke status unggah segera saat file dipilih, sembunyikan/nonaktifkan preview lama dan cegah eksekusi sampai preview baru selesai atau gagal.

Coverage: SHA HEAD cocok; membaca AGENTS.md, semua dokumen modul item issuance, task T16–T19 dan notes plan, katalog frontend, DESIGN.md, testing policy, checklist frontend-code-review, frontend-security-review, frontend-auth, import-pipeline; memeriksa semua file slice dan tes yang disebut; menilai idempotensi (execute mengirim import_id; API kontrak idempoten), race (unggah baru versus eksekusi preview lama), serta N+1 (tidak ada panggilan API per baris di FE).
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review hanya mencakup slice FE yang ditentukan; detail perilaku backend dinilai dari kontrak modul dan bukti security yang tersedia.

## Round 2 (delta)

- Reviewed SHA: 420d7a1a2 (delta `git diff 57e59069b..420d7a1a2`, 7 files)
- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `medium`; dispatch `ctx_ceceae3c3442`; review worktree clean before and after
- Verdict: **APPROVED** (0 open)

## worker_done msg_4af5475c8851 ctx_ceceae3c3442 CODE review approved: item issuance FE r2
Verdict: APPROVED
Summary: [Certain] Semua temuan putaran pertama yang diterima telah diperbaiki sesuai disposisinya. Delta tidak menambah temuan tinggi atau sedang.

Findings:
- None.

Coverage: Meninjau delta 57e59069b..420d7a1a2 saja; memverifikasi s4 F1 dan s5 F1–F4 terhadap kode dan tes baru; memeriksa FU01, FU04, FT08, FS*, docs/DESIGN.md, import-pipeline, dan testing policy.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi; tidak melakukan pemeriksaan browser.


## T27 (added task, slice 1 item import page)

- Reviewed SHA: a29e211f1 (delta `git diff a8103a94a..a29e211f1`, 3 files)
- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `medium`; dispatch `ctx_2e2cf567bd3e`; review worktree clean before and after
- Verdict: **APPROVED** (0 open)

## worker_done msg_2f9ba2a2be17 ctx_2e2cf567bd3e CODE review approved: item issuance T27
Verdict: APPROVED
Summary: [Certain] Delta T27 mengganti input file tersembunyi dengan Input berlabel yang terlihat dan tabel preview dengan DataTable. Identitas baris memakai nomor baris file, dan tidak ada temuan terbuka.

Findings:
- None.

Coverage: Memeriksa seluruh delta T27, konteks review s5 r1, FU01, FT08, FU04, FU09, aturan DS terkait kontrol native dan tabel, import-pipeline frontend dan anti-pattern, testing policy, serta BR10/BR23/BR24 dan AC12/AC25/AC26. Memeriksa bahwa unduh template, batas CSV, teks label/mode/hasil, tampilan error preview, dan pemetaan baris tetap ada; tes menguji primitive Input, isi DataTable, identitas DOM untuk baris stabil, dan alignment nomor baris.
Limitations: Tidak menjalankan tes, gate, atau pemeriksaan browser sesuai instruksi; mengandalkan bukti worker yang diberikan untuk test:ui dan web gate.


## QA fixes QF1, QF3 (round 1)

- Reviewed SHA: c59f25b23 (delta `git diff a29e211f1..c59f25b23`)
- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `medium`; dispatch `ctx_5bf77221f868`; review worktree clean before and after
- Verdict: **REVISE** (2 medium, both accepted; fix dispatch ctx_80c99b7adcac with live QA QF1b)

## worker_done msg_8afa9698edc8 ctx_5bf77221f868 CODE review REVISE: item issuance QA fixes
Verdict: REVISE
Summary: [Certain] QF3 memperbaiki format kuantitas di daftar, rekap, dan total Catat, serta mempertahankan format FG. [Certain] QF1 memperbaiki benturan untuk kode ALL yang diuji, tetapi sentinel baru masih dapat berbenturan dengan kode channel valid; tes juga belum membuktikan total Catat.

Findings:
- id: F1
  severity: medium
  rule: BR6, BR7
  path: apps/web/src/features/item/issuance/components/issuance-labels.ts:64
  evidence: ALL_CHANNELS_VALUE adalah "__all__", sementara issuance.schema.ts:27 menerima kode channel string apa pun hingga 40 karakter. Channel berkode "__all__" akan tetap berbenturan dengan opsi Semua Channel di issuance-lock-panel.tsx:105 dan filter-row.tsx:56-61; tes hanya mencakup kode ALL di issuance-qa-fixes.test.tsx:84-118.
  fix: Gunakan representasi opsi semua yang tidak bisa sama dengan channel code, misalnya encode seluruh kode channel dengan prefix terpisah dari sentinel, lalu uji kode "__all__" pada lock dan filter.
- id: F2
  severity: medium
  rule: BR5, FQ02
  path: apps/web/src/test/item/issuance/ui/issuance-qa-fixes.test.tsx:122
  evidence: Tes QF3 hanya memeriksa daftar periode RM, rekap RM, dan jumlah bulat FG (baris 123-149). Perubahan total Catat di catat-channel-table.tsx:60 tidak diuji; tes catat.schema.test.ts:97-103 hanya menguji penjumlahan, bukan tampilan 1,25.
  fix: Tambahkan tes UI Catat RM yang merender total 1,25 dan tes FG total tetap bulat.

Coverage: Memeriksa seluruh delta FE QF1/QF3, pencarian referensi sentinel dan formatter di features/item/issuance, aturan channelCode, BR5-BR7, tes baru, serta konteks review sebelumnya; memastikan apps/web/src/lib/utils.ts tidak berubah.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa behavior browser langsung; bukti UI berasal dari kode dan tes yang ditambahkan.


## QA fixes (round 2, delta)

- Reviewed SHA: e21897468 (delta `git diff c59f25b23..e21897468`; fix commits 0ff29b9be, e21897468; dispatch ctx_80c99b7adcac)
- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `medium`; dispatch `ctx_0eaff30c1b4a`; review worktree clean before and after
- Verdict: **APPROVED** (0 open)

## worker_done msg_988deefe17d3 ctx_0eaff30c1b4a CODE review approved: item issuance FE round 2 delta
Verdict: APPROVED
Summary: [Certain] Round 1 F1 and F2 are fixed, and live QA QF1b is met. The delta adds no actionable defect.

Findings:
- None.

Coverage: Checked the exact delta from c59f25b23 to e21897468, both prior review records, prefixed option value encode/decode behavior in the lock panel and filter row, code/name labels with “Semua Channel” first, and Catat RM/FG total UI tests.
Limitations: Did not run tests, gates, or browser checks, as instructed; relied on the supplied worker evidence for test:ui and web gate.


## T28 (QA QF2, shared month picker)

- Reviewed SHA: fa66a937d (delta `git diff 74bec46be..fa66a937d`, 2 files)
- Reviewer: Codex (Orca worker), `gpt-6-luna`, effort `medium`; dispatch `ctx_6100a76879bf`; review worktree clean before and after
- Verdict: **APPROVED** (0 open)

## worker_done msg_4bb43c085d51 ctx_6100a76879bf CODE review approved: month picker close behavior
Verdict: APPROVED
Summary: [Certain] API publik MonthPicker tidak berubah; pilihan bulan valid menutup popover, sedangkan navigasi tahun dan bulan disabled tetap mempertahankan perilakunya. Tidak ada temuan terbuka.

Findings:
- None

Coverage: [Certain] SHA fa66a937d; diff 74bec46be..fa66a937d; aturan FU01/FU04 dan DS-O02; implementasi dan tes MonthPicker; seluruh pemanggil hasil pencarian tidak memiliki ketergantungan pada popover tetap terbuka.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi; saya mengandalkan bukti worker yang disediakan untuk 7/7 tes picker, 1043 tes caller, web gate hijau, serta grep tanpa hit.

