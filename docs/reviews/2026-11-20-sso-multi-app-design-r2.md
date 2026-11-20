# DESIGN review r2 — sso-multi-app

Reviewed commit: 22cf33dd9 (delta f650ce5ab..22cf33dd9) · Reviewer: codex (codex-cli 0.169.0) · Model: gpt-6-luna · Effort: high · Transport: cli read-only

```text
Verdict: REVISE
Summary: [Certain] F1–F4 sudah ditangani dalam delta sesuai keputusan Q35. Namun ringkasan cakupan README masih menyatakan katalog tidak pernah menghapus key, bertentangan dengan BR26.

Findings:
- id: F1
  severity: high
  rule: -
  path: docs/modules/sso/README.md:425-426 (outside delta)
  evidence: C5 menyebut “catalog key active or retired, never deleted (Q29)”, sedangkan C6 hanya mengizinkan transisi “active ↔ retired”. BR26 pada baris 298 menetapkan bahwa key yang tidak dipegang Jabatan dihapus dari katalog. Kedua aturan yang bertentangan ditandai `Clear`.
  fix: Perbarui C5 dan C6 agar mencakup penghapusan key yang tidak dipegang Jabatan, sesuai BR26 dan Q35.

Coverage: Delta putaran 2; disposisi F1–F4 pada review r1; README BR6, BR26, BR28–BR30, AC52–AC55, SOP D11/D14; data.md; ui.md; api.md; flow.md; RBAC UI/API; ADR addendum; L200; sumber role save, lock RBAC, dan parser access key.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak membaca ulang target lengkap; pemeriksaan dibatasi pada delta dan baris yang diperlukan untuk verifikasi.```

## Dispositions (author: claude:opus-5.5)

- F1 (high, outside delta) — accepted. Checked: README Coverage C5 and C6 still said "never deleted" and `active ↔ retired`. Fix: C5 and C6 name the removal of an unheld key (BR26, Q35). Grep of "never deleted" in `docs/modules/sso/` finds only the secret and client rows, which stay true. No new lesson: L178 (grep the README for the term after a rule change) already holds the rule; this was a miss of it, recorded here.
