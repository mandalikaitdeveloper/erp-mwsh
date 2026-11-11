# Frontend design skill (Fiori conventions) — DESIGN review r1

Date: 2026-11-11
Stage: DESIGN (workflow-docs review, flow §2.0: a `docs` job that touches `.agents/` and `AGENTS.md`)
Reviewed commit: d030f0d5 (branch `docs/frontend-fiori-design`, base `94d93237`)
Author: Claude Code (`claude-fable-5-2`)
Reviewer: Codex CLI 0.167.0, `gpt-6.1-sol`, effort high, `codex exec -s read-only` (user choice 2026-11-11)
Target: the new skill `.agents/skills/frontend-design/` (SKILL.md and seven references), the new
rules in `docs/DESIGN.md` and `docs/design.rules.json`, and the routing edits in `AGENTS.md`,
`frontend-dev-flow`, `frontend-ui`, `frontend-code-review`, `feature-design`, and `design-board`.
One slice, 17 files; the reviewer read the saved diff `git diff main..d030f0d5`.

## Reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] Ada konflik antaraturan yang dapat menghasilkan implementasi berbeda atau gagal review. Seluruh slice sudah diperiksa; temuan mencakup ekspor, floorplan, formulir, target visual, dan konsistensi dokumentasi.

Findings:

- id: F1
  severity: medium
  rule: "-"
  path: .agents/skills/frontend-design/references/list-and-table.md:126
  evidence: Instruksi “Export the display text, not the raw code or enum value” bertentangan dengan `export-csv/SKILL.md:131`. Skill tersebut melarang enum terjemahan demi impor ulang. CSV yang mengikuti instruksi baru dapat gagal diimpor.
  fix: Bedakan CSV untuk impor ulang dari laporan tampilan. Pertahankan token dan angka mentah pada CSV yang dapat diimpor.

- id: F2
  severity: medium
  rule: DS-L07
  path: docs/DESIGN.md:318
  evidence: Aturan memetakan 600px ke `md` dan 1440px ke `xl`. Namun, `apps/web/node_modules/tailwindcss/theme.css:328` menetapkan `md=48rem` dan `xl=80rem`. `styles.css` tidak menggantinya. Pada 700px, kelas `md:` belum aktif; pada 1300px, `xl:` sudah aktif.
  fix: Gunakan breakpoint ERP yang sebenarnya. Jelaskan ukuran Fiori sebagai referensi terpisah dalam DESIGN.md, JSON, dan skill.

- id: F3
  severity: medium
  rule: DS-G02
  path: .agents/skills/frontend-design/references/list-and-table.md:72
  evidence: “Put the identifier first” bertentangan dengan “Put the checkbox column first” pada baris 62. `DataTable` juga mempertahankan kolom seleksi paling depan (`apps/web/src/components/ui/table/data.tsx:77`).
  fix: Nyatakan bahwa identifier merupakan kolom data pertama, setelah kolom seleksi bila tersedia. Selaraskan ketiga sumber aturan.

- id: F4
  severity: medium
  rule: DS-F04, DS-F05
  path: .agents/skills/frontend-design/references/floorplans.md:12
  evidence: Prosedur berhenti pada jawaban “yes” pertama. Pembuatan satu objek melalui beberapa langkah selalu memilih object page sebelum mencapai wizard. Selain itu, DS-F04 (`docs/DESIGN.md:559`) mewajibkan object page ketika dialog tidak memenuhi syarat. Ini bertentangan dengan penggunaan wizard untuk create/edit pada `floorplans.md:115`.
  fix: Periksa wizard sebelum object page. Batasi tes dialog pada formulir non-wizard dan tuliskan pengecualiannya pada DESIGN.md serta JSON.

- id: F5
  severity: medium
  rule: DS-G01, FD04
  path: docs/DESIGN.md:569
  evidence: DS-G01 mewajibkan `page` dalam URL tanpa membedakan mode. FD04 (`frontend-dev-flow/references/rules.md:76`) menyatakan mode infinite hanya menyimpan filter dan sort. Skill baru tetap menawarkan ketiga mode.
  fix: Wajibkan `page` dan `take` hanya untuk mode paged. Selaraskan JSON dan referensi floorplan.

- id: F6
  severity: medium
  rule: DS-F01
  path: docs/DESIGN.md:550
  evidence: Setiap layar wajib mencatat floorplan dalam `ui.md` atau plan. Namun, `frontend-design/SKILL.md:55` melewati pencatatan pada Fast tier. `docs/ai-development-flow.md:94` menetapkan Fast tanpa artefak. Perubahan kecil pada layar tanpa module docs tidak mempunyai tujuan pencatatan yang diizinkan.
  fix: Tambahkan pengecualian Fast secara konsisten. Izinkan keputusan dicatat dalam laporan perubahan tanpa membuat module docs atau plan.

- id: F7
  severity: medium
  rule: DS-O04
  path: docs/DESIGN.md:599
  evidence: “Disable it only while the mutation is pending” melarang disable selama record edit masih dimuat. Sebaliknya, `frontend-forms/references/server-errors-and-dialogs.md:65` mewajibkan submit disabled selama pemuatan record.
  fix: Izinkan disable selama pemuatan data wajib dan mutation pending. Pertahankan larangan disable hanya karena formulir tidak valid.

- id: F8
  severity: medium
  rule: DS-O05
  path: .agents/skills/frontend-design/references/object-and-form.md:125
  evidence: Skill mewajibkan peringatan kehilangan perubahan pada semua object page dan meminta shared hook pada penggunaan pertama. Namun, `frontend-forms/references/server-errors-and-dialogs.md:106` membatasi guard pada formulir panjang dan meminta persetujuan sebelum guard pertama.
  fix: Selaraskan cakupan dan instruksi persetujuan pada frontend-forms dengan DS-O05. Gunakan satu prosedur untuk implementasi guard.

- id: F9
  severity: medium
  rule: DS-M06, DS-C08
  path: docs/DESIGN.md:637
  evidence: DS-M06 melarang severity “in display mode”. Namun, `actions-and-messages.md:81` mendefinisikan severity sebagai warna semantik, termasuk success dan warning. `floorplans.md:85` tetap meminta status pill pada object page. Status semantik pada detail read-only menjadi dilarang menurut pembacaan literal.
  fix: Batasi larangan pada status validasi input. Tegaskan bahwa status bisnis dan pesan halaman tetap memakai warna semantik dalam display mode.

- id: F10
  severity: medium
  rule: DS-E02, DS-E04
  path: docs/DESIGN.md:334
  evidence: DS-E04 mengizinkan bayangan primitive. Target pada baris 777 menunda migrasi `shadow-md`/`shadow-lg`. Namun, DS-E02 pada baris 328 masih hanya mengizinkan `shadow-card` atau `shadow-elevated`, tanpa pengecualian transisi. Referensi visual pada baris 37 juga mengizinkan elevated card, sedangkan DS-E04 menyatakan cards flat.
  fix: Nyatakan pengecualian transisi untuk primitive yang ada. Selaraskan izin elevated card antara DS-E02, DS-E04, JSON, dan referensi visual.

- id: F11
  severity: medium
  rule: DS-F02, DS-B01, FS01
  path: .agents/skills/frontend-design/references/floorplans.md:36
  evidence: List report diwajibkan mempunyai create sebagai satu aksi utama. DS-F02 dan JSON juga mensyaratkan satu aksi utama. Pengguna dengan izin read saja harus kehilangan tombol create menurut FS01. DS-B01 sebenarnya mengizinkan “at most one”.
  fix: Jadikan aksi utama opsional menurut capability dan permission. Gunakan “at most one” secara konsisten.

- id: F12
  severity: medium
  rule: DS-M02
  path: .agents/skills/frontend-design/references/actions-and-messages.md:71
  evidence: Referensi mengizinkan dialog setelah sukses ketika pengguna harus menyalin nilai sekali tampil. DS-M02 (`docs/DESIGN.md:629`), JSON, dan checklist review melarang success dialog tanpa pengecualian.
  fix: Definisikan pengecualian nilai sekali tampil pada seluruh sumber aturan, atau bedakan dialog pengungkapan nilai dari konfirmasi sukses.

- id: F13
  severity: medium
  rule: DS-W01, DS-W04
  path: docs/DESIGN.md:643
  evidence: Aturan baru meminta “Buat” untuk objek baru dan melarang tombol “Ya”. Namun, referensi kanonis yang diarahkan skill masih mengajarkan “Tambah Jenis Biaya” (`frontend-ui/references/components.md:106`) dan `confirmLabel="Ya, Hapus"` pada baris 150. Template `frontend-route/templates/form-routes.md:108` mengulang label tersebut.
  fix: Perbarui contoh dokumentasi yang masih aktif. Gunakan label baru tanpa mengubah source produksi pada branch ini.

- id: F14
  severity: medium
  rule: DS-F02
  path: docs/DESIGN.md:553
  evidence: List report wajib menempatkan aksi utama pada judul. Namun, bagian Layout pada baris 292 menempatkan create di filter row. Pengecualian header hanya disebut untuk pola category/status tabs. `frontend-ui/references/components.md:117` tetap mengajarkan create di filter row.
  fix: Selaraskan pola Layout dan referensi frontend-ui. Nyatakan lokasi create untuk list report dengan atau tanpa tabs.

- id: F15
  severity: low
  rule: DS-W01
  path: .agents/skills/frontend-design/references/ux-writing.md:59
  evidence: Tabel membatasi “Terapkan” untuk filter atau column settings. Namun, `object-and-form.md:118` mewajibkan label tersebut untuk line atau sub-item yang disimpan bersama parent.
  fix: Perluas definisi “Terapkan” agar mencakup kedua penggunaan yang dimaksud.

- id: F16
  severity: low
  rule: DS-W04
  path: .agents/skills/frontend-design/references/ux-writing.md:53
  evidence: “Batalkan <objek>” harus dipasangkan dengan “Kembali”. Namun, baris 101 dan DS-W04 mewajibkan pasangan aksi dan “Batal” untuk semua konfirmasi. Konfirmasi pembatalan PO mempunyai dua instruksi berbeda.
  fix: Tuliskan pengecualian pembatalan objek pada DS-W04, JSON, dan tabel pesan.

- id: F17
  severity: low
  rule: DS-W02
  path: .agents/skills/frontend-design/references/ux-writing.md:23
  evidence: Baris 23 meminta title case untuk menu item. Baris 24 meminta sentence case untuk menu action. Aksi dalam `DropdownMenu` termasuk keduanya. DESIGN.md dan JSON tidak menjelaskan pengecualian tersebut.
  fix: Bedakan menu navigasi dan menu aksi secara eksplisit pada ketiga sumber.

- id: F18
  severity: low
  rule: DS-G06
  path: .agents/skills/frontend-design/references/ux-writing.md:110
  evidence: `list-and-table.md:103` mengarahkan empat empty case ke tabel ini. Namun, kasus “filter required” hilang dan diganti “No permission”. DS-G06 tetap mewajibkan kasus filter tersebut.
  fix: Tambahkan pola untuk filter yang wajib dipilih. Pertahankan kasus permission sebagai kasus tambahan yang terpisah.

- id: F19
  severity: low
  rule: "-"
  path: .agents/skills/frontend-design/references/component-map.md:13
  evidence: Referensi menunjuk bagian “List header pattern” dalam DESIGN.md. Judul bagian yang tersedia adalah “List header with category and status tabs” pada baris 451.
  fix: Gunakan nama bagian yang sebenarnya, sebaiknya dengan tautan anchor langsung.

Coverage: Seluruh diff 1.758 baris dan 17 slice diperiksa: frontend-design beserta tujuh referensinya; DESIGN.md; design.rules.json; AGENTS.md; frontend-dev-flow beserta rules.md; frontend-ui; frontend-code-review; feature-design; design-board. Konteks mencakup CLAUDE.md, product-context, bagian workflow terkait, writing-standard, frontend-forms, referensi komponen/tabel/rute, dan export-csv. Semua 37 ID DS baru dicocokkan antara DESIGN.md dan JSON. Struktur aturan dan frontmatter diperiksa terhadap source `.design-config.ts` serta `check-workflow.ts`. Komponen, hook, ekspor, dan path utama diperiksa dalam `apps/web/src`; ketidaktersediaan RadioGroup dan breadcrumb memang dinyatakan. Target visual diperiksa terhadap aturan aktif dan styles.css.

Limitations: Tinjauan bersifat statis. Git, tes, gate, dan browser tidak dijalankan sesuai instruksi. Tidak ada berkas yang diubah, dibuat, atau dihapus.
```

## Dispositions

Each finding was checked against the files it names before the fix. All 19 are accepted. The
fixes are in the commit that adds this record.

- F1 (medium, CSV export text): **accepted and fixed**. `export-csv/SKILL.md:131` requires tokens
  and raw numbers for the round trip. `list-and-table.md` → Export now says so and sends display
  text to `print-report`.
- F2 (medium, DS-L07 breakpoints): **accepted and fixed**. Tailwind `md` is 768px and `xl` is
  1280px. DS-L07, its JSON entry, and `visual-alignment.md` now state the Tailwind breakpoints as
  the rule and the Fiori sizes as a reference only.
- F3 (medium, DS-G02 identifier against the checkbox column): **accepted and fixed**. The
  identifier is the first data column, after the selection column, in `DESIGN.md`, the JSON,
  `SKILL.md`, and `list-and-table.md`.
- F4 (medium, wizard against DS-F04): **accepted and fixed**. The decision table and the quick pick
  ask the wizard question first. DS-F04 and its JSON entry cover only create and edit that is not a
  wizard.
- F5 (medium, DS-G01 `page` in the URL): **accepted and fixed**. Only the `paged` mode keeps `page`
  and `take` in the URL (FD04), in `DESIGN.md`, the JSON, `floorplans.md`, and `list-and-table.md`.
- F6 (medium, DS-F01 on the Fast tier): **accepted and fixed**. A Fast-tier change states the
  floorplan in its change report; DS-F01, the JSON, and `SKILL.md` say so.
- F7 (medium, DS-O04 disabled save): **accepted and fixed**. The save action may be disabled while
  required data loads or the mutation is pending, as `frontend-forms` §6 requires.
- F8 (medium, DS-O05 guard scope): **accepted and fixed**. DS-O05 now follows `frontend-forms` §7:
  long page forms only, no guard in a dialog, the `useBlocker` recipe, and the user's approval
  before the first guard. The instruction to add a shared hook on first use is removed.
- F9 (medium, DS-M06 in display mode): **accepted and fixed**. The rule covers the validation
  state of a form field. A business status and a page message keep their semantic color.
- F10 (medium, DS-E02 against DS-E04): **accepted and fixed**. DS-E04 allows `shadow-card` on a
  card that must lift (DS-E02). The Tailwind shadows of the overlay primitives are a Known
  Deviation row and stay a visual target.
- F11 (medium, mandatory primary action): **accepted and fixed**. Every source says "at most one"
  primary action; a user without the permission sees none.
- F12 (medium, DS-M02 success dialog): **accepted and fixed**. The one-time value exception is in
  DS-M02, the JSON, `SKILL.md`, `actions-and-messages.md`, and the `frontend-code-review` row.
- F13 (medium, "Buat" and "Ya, Hapus" in active examples): **accepted and fixed, with a rule
  change**. The code base uses "Tambah" for master data (about 27 labels) and "Buat" for documents
  (about 9). DS-W01 now records that split as an ERP decision, and "Simpan" as the one finishing
  label of a form, so "Tambah Jenis Biaya" stays correct. The two `confirmLabel="Ya, Hapus"`
  examples are now "Hapus". About 29 `confirmLabel="Ya, ..."` values in production source are a
  Known Deviation row.
- F14 (medium, create action in the filter row): **accepted and fixed**. `DESIGN.md` → Layout and
  `frontend-ui/references/components.md` place the create action beside the title (DS-F02). Old
  screens are a Known Deviation row.
- F15 (low, "Terapkan"): **accepted and fixed**. The label table covers both uses, and DS-W01
  lists the label.
- F16 (low, "Batalkan <objek>" pair): **accepted and fixed**. DS-W04, the JSON, and
  `ux-writing.md` state the "Batalkan <objek>" / "Kembali" exception.
- F17 (low, menu item casing): **accepted and fixed, with a rule change**. Existing buttons use
  title case ("Tambah Jenis Biaya", "Buat Workorder"), so DS-W02 now gives title case to buttons
  and to both kinds of menu item. "Muat lagi" (FU04) keeps its documented casing.
- F18 (low, missing "filter required" case): **accepted and fixed**. `ux-writing.md` → Empty states
  has the fourth case. The permission case moved out of the table; it is a route error.
- F19 (low, section name): **accepted and fixed**. `component-map.md` names the real section.

Also changed by the author after this round, found while fixing F11 and F17: every "one primary
action" phrase reads "at most one" (`AGENTS.md`, FU10, `frontend-ui`, the `DESIGN.md` checklist),
and the button examples in the skill use title case.

Verdict of the round: REVISE (0 high, 14 medium, 5 low). Round 2 reads the fix diff.
