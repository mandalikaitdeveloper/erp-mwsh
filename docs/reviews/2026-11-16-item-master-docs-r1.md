# Item master docs and skills review

Reviewer: codex CLI, model gpt-6-luna, effort medium (roster in the plan Execution Context). Read-only, stage CODE (`.agents/prompt-review.md`).

Docs written by the orchestrator (T25 and the finish). All findings fixed in fcc379879 and a38bc5e5b; the last re-review is APPROVED.

### docs and skills slice d1

Reviewed: `30eeff6ad`

Verdict: CHANGES_REQUESTED

Summary: D07 no longer covers movement and document quantities. Added D07 and H06 text also exceeds ASD-STE100 sentence limits. Full slice coverage remains incomplete; no files changed and no git commands run.

Findings:

- id: F1  
  severity: medium  
  rule: D07  
  path: `.agents/skills/backend-dev-flow/references/rules.md:113`  
  evidence: Rule names stock and issuance quantities, but omits movement and document quantities; [`rules/data.md:110–113`](<.agents/skills/backend-dev-flow/references/rules/data.md:110>) explicitly includes both.  
  fix: Include movement and document quantities in D07 and backend-database guidance.

- id: F2  
  severity: medium  
  rule: ASD-STE100  
  path: `.agents/skills/backend-dev-flow/references/rules.md:113,131`  
  evidence: D07 is one procedural sentence over 20 words. H06 also combines several long instructions into single sentences.  
  fix: Split each rule into short sentences while preserving the breaking-change, role, and contract-lock requirements.

- id: F3  
  severity: low  
  rule: ASD-STE100  
  path: `.agents/skills/backend-database/SKILL.md:86`  
  evidence: Added quantity guidance creates a long sentence and splits across lines around “status as a Prisma enum.”  
  fix: Split quantity and status requirements into separate sentences.

- id: F4  
  severity: low  
  rule: -  
  path: `docs/product-context.md:32`  
  evidence: Item and FG/RM entries say implemented; “Peran (role)” says planned, though role rows and role endpoints appear in the plan’s completed ledger.  
  fix: Mark role implemented or clarify which role capability remains planned.

- id: F5  
  severity: low  
  rule: -  
  path: `docs/architecture/0007-item-master.md:3`  
  evidence: ADR says accepted after DESIGN r1–r6; plan records later design changes approved at r9.  
  fix: Record r9 as the approval basis for current ADR content.

Coverage: Read prompt-review, diff, plan, ADR, discovery, lessons L170–L176, rules excerpts, product-context excerpts, and architecture index. Did not read every one of the 20 slice files in full; cannot attest full-slice coverage.

Limitations: No git or tests run. Findings limited to evidence read in this pass.

### docs slice d2a

Reviewed: `30eeff6ad`

Verdict: CHANGES_REQUESTED

Summary: Runbook rollback can continue after restore errors, lalu mengarahkan operator start build lama. Beberapa status dokumen juga bertentangan dengan release yang tercatat.

Findings:

- id: F1
  severity: high
  rule: AC17, rollback safety
  path: `docs/testing/item-master-release-runbook.md:119`
  evidence: Perintah `pg_restore --clean --if-exists --no-owner ...` tidak memakai `--exit-on-error`. Default `pg_restore` meneruskan restore setelah error; baris yang sama mengarahkan operator start build lama. [Dokumentasi PostgreSQL](https://www.postgresql.org/docs/18/app-pgrestore.html)
  fix: Tambahkan `--exit-on-error`. Wajibkan verifikasi restore sukses sebelum start build lama.

- id: F2
  severity: medium
  rule: `docs/modules/README.md` status accuracy
  path: `docs/modules/README.md:23`
  evidence: Item master berstatus `planned`, sementara [README modul](docs/modules/inventory/item-master/README.md:3) menyatakan `implemented` dan plan mencatat T25 selesai.
  fix: Ubah status menjadi `implemented`.

- id: F3
  severity: medium
  rule: IM8, API documentation accuracy
  path: `docs/modules/integration/stock-document/data.md:99`
  evidence: Dokumen menyatakan kuantitas `Int` dan bilangan bulat. Banner baris 3 menyatakan bound terbaru `Decimal(18,2)`; kontrak item master IM8 juga memakai `Decimal(18,2)`.
  fix: Tandai aturan `Int` sebagai kondisi sebelum release, atau ganti dengan bound terbaru.

- id: F4
  severity: low
  rule: release record accuracy
  path: `docs/testing/item-master-release-runbook.md:3`
  evidence: Status menyebut dry run **not run**, tetapi bagian [Dry run record](docs/testing/item-master-release-runbook.md:282) dan ledger plan mencatat rehearsal lulus.
  fix: Tandai dry run lulus dengan tanggal dan hasil ringkas.

- id: F5
  severity: low
  rule: documentation link accuracy
  path: `docs/modules/inventory/item-master/README.md:6`
  evidence: Label ADR `0006` mengarah ke file `0007-item-master.md`.
  fix: Ubah label menjadi `0007`.

- id: F6
  severity: low
  rule: ASD-STE100, writing standard
  path: `docs/modules/inventory/item-master/README.md:10`
  evidence: Kalimat “Today ERP stores such a good twice…” melebihi batas 25 kata. Kalimat baris 12 tentang general item juga melebihi batas deskriptif.
  fix: Pecah tiap kalimat panjang menjadi kalimat maksimal 25 kata.

Coverage: 19 file slice dibaca penuh: `docs/modules/README.md`; `docs/modules/forecast/README.md`; `docs/modules/forecast/anchor-group/{README.md,data.md,flow.md}`; `docs/modules/forecast/paired-fg-stock/{README.md,api.md,flow.md,ui.md}`; `docs/modules/integration/stock-document/{README.md,api.md,data.md,flow.md}`; `docs/modules/inventory/fg/{README.md,api.md,data.md,flow.md,ui.md}`; `docs/modules/inventory/item-master/README.md`. Juga diperiksa plan, API/data/flow/UI item master, ADR, release runbook, UIT, picker route/schema/service, migration BF-P12, serta zero-row dan QC lock-order references.

Limitations: Tidak menjalankan test, gate, rehearsal, atau Git command. Slice berisi 19 file, melewati batas 10 file per slice dalam prompt-review. Browser UIT tercatat belum dijalankan. Review read-only terikat commit `30eeff6ad`.

### docs slice d2b

Reviewed: `30eeff6ad`

Verdict: CHANGES_REQUESTED

Summary: Picker, route Barang Umum, BR6 zero-row rule, and superseded links match cited implementation. Dua ketidakcocokan dokumentasi perlu diperbaiki.

Findings:

- id: F1
  severity: medium
  rule: D14
  path: `docs/modules/inventory/item-master/flow.md:96-97`
  evidence: Dokumen menyatakan lock dokumen atau nomor lebih dulu dan merangkum urutan QC sebagai `document → warehouse → item → balance`. Kode menyatakan issue mengunci incoming dan lot sebelum dokumen issue; handover mengunci lot sebelum dokumen handover (`issue.service.ts:48-49`, `handover.service.ts:59`).
  fix: Dokumentasikan urutan QC berdasarkan jalur aktual, termasuk lock lot/incoming, dokumen, nomor, gudang, item, dan saldo. Cantumkan jalur yang mengambil lock berbeda.

- id: F2
  severity: medium
  rule: AC17
  path: `docs/testing/item-master-release-runbook.md:3`
  evidence: Baris 3 menyatakan dry run **not run** dan meminta dry run sebelum rilis. Catatan baris 282-286 serta ledger plan baris 286 mencatat dry run lokal lulus pada 2026-11-16.
  fix: Perbarui status di baris 3 agar sesuai catatan dry run; pertahankan batasan bahwa rehearsal produksi tetap prasyarat bila itu maksudnya.

Coverage: Baca penuh 18 file dalam `slice-d2b.txt`: `docs/modules/inventory/item-master/{api,data,flow,ui}.md`; `docs/modules/inventory/rm-stock/README.md`; `docs/modules/prodev/{README,api,ui}.md`; `docs/modules/purchase/wo-single-approval/{README,flow}.md`; `docs/modules/qc/handover-to-fg/{README,api,flow}.md`; `docs/testing/{fg-create-group-fe-uit,fg-paired-rm-fe-uit,item-master-fe-uit,item-master-release-runbook,rm-paired-fg-stock-fe-uit}.md`. Cocokkan klaim picker, BR6, route, dan lock QC dengan kode; cek banner superseded dan UIT; baca ASD-STE100. Tidak menjalankan Git, tes, atau gate.

### docs fix-only re-review 1

Reviewed: `fcc379879`

Verdict: CHANGES_REQUESTED

Summary: Mayoritas finding d2 tertutup: rollback, D07, status, dan ADR diperbaiki. Lock QC masih keliru; H06 masih melanggar batas kalimat.

Findings:

- id: F1
  severity: medium
  rule: D14
  path: `docs/modules/inventory/item-master/flow.md:96`
  evidence: Teks menyebut handover mengunci row handover sebelum lot. Kode mengunci lot lalu row handover (`handover.service.ts:243-246`). Klaim issue juga terlalu luas: `lockIssueWithLots` mengunci issue row pada jalur return (`issue.service.ts:227-232`), bukan semua posting.
  fix: Nyatakan urutan sesuai tiap jalur. Untuk handover: lot → handover. Batasi urutan issue row ke jalur yang memakai `lockIssueWithLots`.

- id: F2
  severity: low
  rule: ASD-STE100
  path: `.agents/skills/backend-dev-flow/references/rules.md:131`
  evidence: Kalimat “Never add a key …; add the data …” memuat dua instruksi dan sekitar 22 kata. Batas prosedural 20 kata; satu instruksi per kalimat.
  fix: Pisahkan larangan menambah key dari instruksi menambah field.

Ledger mencatat fix2 G2 residual sebagai rejected dengan bukti `fix-r4.out`. D07, status modul, status dry run, dan rujukan ADR sudah diperbaiki. Finding lock QC belum punya disposition tertulis di ledger.

Coverage: Baca 10 file dalam `slice-dfix.txt`, diff, plan ledger, temuan putaran sebelumnya, serta kode lock QC yang dirujuk. Tidak menjalankan Git, tes, atau gate. Daftar slice memuat 10 file, meski permintaan menyebut 18.

Limitations: Pemeriksaan hanya mencakup slice dan kode rujukan, bukan seluruh branch.

### docs fix-only re-review 2 (APPROVED)

Reviewed: `a38bc5e5b`

Verdict: APPROVED

Tidak ada finding terbuka. H06 kini memenuhi batas ASD-STE100. Urutan lock QC sesuai kode: issue mengunci incoming → lot → issue; handover mengunci lot → handover. Ledger mencatat disposisi G2 sebagai rejected dengan bukti, serta finding QC dan H06 sebagai diperbaiki.

Coverage: Baca penuh tiga file dalam `slice-dfix2.txt`, diff, ledger, temuan sebelumnya, dan helper lock QC yang dirujuk. Tidak menjalankan Git, tes, atau gate.

Limitasi: Daftar file berisi 3 file, meski permintaan menyebut slice 18 file.
