# Frontend design skill (Fiori conventions) — DESIGN review r2 (fix diff)

Date: 2026-11-11
Stage: DESIGN (workflow-docs review, flow §2.0)
Reviewed commit: 17b4ddd6 (branch `docs/frontend-fiori-design`, base `94d93237`)
Author: Claude Code (`claude-fable-5-2`)
Reviewer: Codex CLI 0.167.0, `gpt-6.1-sol`, effort high, `codex exec -s read-only` (user choice 2026-11-11)
Target: the fix diff `git diff d030f0d5..17b4ddd6` (19 files) and the round 1 record
`docs/reviews/2026-11-11-frontend-fiori-design-design-r1.md`.

## Reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] Tiga temuan medium belum tertutup di seluruh sumber aturan. Dua konflik tambahan terdapat pada contoh guard dan casing header tabel.

Round 1 findings: F1 closed | F2 closed | F3 closed | F4 closed | F5 closed | F6 closed | F7 closed | F8 closed | F9 closed | F10 closed | F11 open: kewajiban primary pada dialog masih berbeda | F12 open: larangan dialog sukses masih absolut dalam referensi formulir | F13 open: contoh submit formulir baru masih memakai “Tambah” | F14 closed | F15 closed | F16 closed | F17 closed | F18 closed | F19 closed

Findings:

- id: F11
  severity: medium
  rule: DS-B01
  path: docs/DESIGN.md:617
  evidence: Teks masih menyatakan “A dialog has one”. Sebaliknya, frontend-design/references/actions-and-messages.md:39 menyatakan “A dialog has at most one primary action”. Dialog baca dengan satu tombol “Tutup” melanggar versi pertama. Referensi tersebut justru melarang “Tutup” menjadi primary pada baris 33. JSON:444 juga masih menyebut “one per dialog”.
  fix: Selaraskan DESIGN.md dan JSON menjadi “at most one” untuk dialog.

- id: F12
  severity: medium
  rule: DS-M02
  path: .agents/skills/frontend-design/references/object-and-form.md:122
  evidence: Referensi masih memerintahkan “Confirm success with a toast, never with a dialog”. DESIGN.md:636 mengizinkan pengecualian nilai sekali tampil. Formulir pembuatan API key mendapat dua instruksi berbeda setelah sukses.
  fix: Tambahkan pengecualian nilai sekali tampil atau rujuk langsung DS-M02.

- id: F13
  severity: medium
  rule: DS-W01
  path: .agents/skills/frontend-forms/references/form-component.md:63
  evidence: Contoh kanonis menggunakan `isEdit ? "Simpan" : "Tambah"` pada tombol submit. DESIGN.md:654 dan object-and-form.md:119 menetapkan “Simpan” untuk formulir baru maupun perubahan. Menyalin contoh tersebut menghasilkan formulir baru yang melanggar aturan.
  fix: Gunakan “Simpan” untuk kedua mode dalam contoh dokumentasi. Tandai perbedaan kode produksi sebagai penyimpangan lama bila diperlukan.

- id: F20
  severity: low
  rule: DS-O05, DS-W04
  path: .agents/skills/frontend-forms/references/server-errors-and-dialogs.md:95
  evidence: DS-O05 sekarang memerintahkan penggunaan resep §7 ini. Resep memakai tombol negatif “Tetap di sini”. DESIGN.md:667 mewajibkan pasangan kata kerja dan “Batal”. Object-and-form.md:130 juga memberi pasangan `[Buang] [Batal]`.
  fix: Selaraskan teks tombol resep dengan DS-W04 dan contoh pada object-and-form.md.

- id: F21
  severity: low
  rule: DS-W02
  path: .agents/skills/frontend-ui/references/data-table.md:96
  evidence: Contoh aktif memakai sumber teks `"NAMA"`, `"PERLAKUAN"`, dan `"AKSI"` untuk header serta meta.label. Ux-writing.md:25 menetapkan title case dalam sumber; komponen menerapkan gaya visual. Contoh masih mengajarkan uppercase dalam sumber.
  fix: Ubah contoh menjadi “Nama”, “Perlakuan”, dan “Aksi”. Pertahankan kelas uppercase untuk tampilannya.

Coverage: Seluruh fix diff 19 berkas dan catatan R1 diperiksa. Frontend-design beserta tujuh referensinya, DESIGN.md, dan seluruh 68 ID JSON diperiksa. Konteks mencakup frontend-ui beserta components, data-table, dan design-tokens; frontend-forms beserta kedua referensinya; frontend-route beserta form-routes dan list-modes. Frontend-dev-flow rules.md, frontend-code-review, export-csv, print-report, dan AGENTS.md diperiksa pada bagian terkait. DS-W01, DS-W02, dan DS-O05 dibandingkan dengan sumber tersebut. Pengecualian “Muat lagi” tersedia dalam ux-writing.md dan sesuai FU04. Makna 68 ID JSON sesuai teks DESIGN.md; konflik di atas berada antarsumber. Aturan L126, guard langkah 1, dan baris indeks konsisten.

Limitations: Tinjauan bersifat statis berdasarkan diff tersimpan dan berkas yang tersedia. Git, tes, gate, dan browser tidak dijalankan. Tidak ada berkas yang diubah, dibuat, atau dihapus.
```

## Dispositions

Each finding was checked against the files it names. All five are accepted. The fixes are in the
commit that adds this record.

- F11 (medium, DS-B01 dialog): **accepted and fixed**. `DESIGN.md` and the JSON now say a dialog
  has at most one primary action.
- F12 (medium, DS-M02 in `object-and-form.md`): **accepted and fixed**. The line names the
  one-time value exception and cites DS-M02.
- F13 (medium, DS-W01 submit label): **accepted, fixed in the rule, not in the example**. The
  canonical example `isEdit ? "Simpan" : "Tambah"` (`frontend-forms/references/form-component.md:63`)
  matches the code: four production forms use the same pair, and four more use "Ubah <X>" /
  "Tambah <X>". The round 1 fix was wrong to set "Simpan" for both modes. DS-W01, its JSON entry,
  `ux-writing.md`, `object-and-form.md`, and `floorplans.md` now say: a create form finishes with
  the create verb of its object ("Tambah" or "Buat"), an edit form with "Simpan". The example
  stays as it is.
- F20 (low, guard recipe label): **accepted and fixed**. The `frontend-forms` §7 recipe uses
  "Batal" for the negative path. `object-and-form.md` gives the recipe wording for the navigation
  guard, and "Buang perubahan?" with `[Buang] [Batal]` for the page "Batal" action.
- F21 (low, header source casing): **accepted and fixed**. The `data-table.md` example uses
  "Nama", "Perlakuan", and "Aksi" in the source; the `uppercase` class keeps the look. In
  production source, title case is already the majority (`header:` strings 104 against 19).

Verdict of the round: REVISE (0 high, 3 medium, 2 low). Round 3 reads the fix diff of this round.
