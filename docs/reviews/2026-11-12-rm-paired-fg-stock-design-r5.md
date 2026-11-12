# DESIGN review r5 — rm-paired-fg-stock

- scope: change-only (user change after r4: setting in Create FG, FG Builder, Edit FG)
- Reviewed SHA: 3fc8fc8d
- Reviewer: codex:gpt-6-luna, effort high, `codex exec -s read-only` (Codex 0.167.0)
- Author: claude:claude-opus-5-5

```text
Verdict: REVISE  
Summary: **[Certain]** Empat dokumen menyatakan keputusan utama secara konsisten, dan FG import serta sheet sync tidak menunjukkan penulis yang terlewat. Dua temuan medium masih perlu diperbaiki: hak akses switch belum jelas, dan AC18 belum membatasi kondisi PS1/PS2.

Findings:
- id: F1
  severity: medium
  rule: S01, S05
  path: docs/modules/inventory/fg/ui.md:106
  evidence: UI menempatkan switch di “Parameter Perencanaan” dan menyatakan switch mengikuti hak akses bagian itu. `FGPlanningFields` di `fg-form-fields.tsx:125` mensyaratkan `inventory:fg:write` **dan** `inventory:fg:forecast:write`; pada Create FG, seluruh bagian itu tersembunyi tanpa keduanya. Keputusan dan SOP menetapkan `inventory:fg:write` untuk setting.
  fix: Nyatakan bahwa switch tersedia bagi pemegang `inventory:fg:write` saja, terpisah dari field yang memerlukan `inventory:fg:forecast:write`; selaraskan kriteria akses UI.
- id: F2
  severity: medium
  rule: PS1, PS2
  path: docs/modules/inventory/fg/README.md:122
  evidence: AC18 menyatakan FG Builder langsung menghitung stok setelah membuat RM pasangan. Namun `RequestFGBuilderSchema` menerima status dan `forecast_group` melalui `fg: RequestFGSchema`; PS1 membatasi efek pada FG berstatus `ACTIVE` atau `FAVOURITE`, sedangkan PS2 mengecualikan anggota anchor group.
  fix: Batasi skenario AC18 pada FG live berstatus `ACTIVE` atau `FAVOURITE` yang bukan anggota anchor group, atau nyatakan hasil bersyarat menurut PS1 dan PS2.

Coverage: Membaca diff 3fc8fc8d, konteks r4, keempat dokumen yang berubah, schema FG dan builder, route create/edit dan builder, form Create FG, field perencanaan, langkah builder, pemetaan FG import, serta jalur sheet sync. Import tidak memetakan setting; update import tidak menulis kolom itu. Sheet sync membaca FG dari database lalu mengekspor baris ke sheet.  
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Review terbatas pada perubahan desain dan jalur kode yang disebut.```

## Dispositions

- F1 (medium): accepted. "Parameter Perencanaan" needs `inventory:fg:write` and `inventory:fg:forecast:write` (`fg-form-fields.tsx:125`). FG ui.md items 1 and 4 move the switch to its own section **Rekomendasi RM** for `inventory:fg:write` only, and the backend does not tie the field to the forecast key. AC18 and AB23 test that user.
- F2 (medium): accepted. AC18 now creates `ACTIVE` FG whose paired RM is in no anchor group (PS1, PS2).
