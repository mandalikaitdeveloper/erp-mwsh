# Review QA final r1 — item S12e parity fixes

Reviewed commit: `200493180` · Reviewer: Codex CLI `codex exec -s read-only`, `gpt-6-luna`, effort `medium` (under the QA holder) · Stage: CODE, team-mode QA final review

Verdict: REVISE

Summary

QA report memiliki temuan terbuka pada cakupan BB/WB, ledger, dan identitas laporan. **[Certain]** Laporan tidak memenuhi syarat APPROVED.

Findings (id, severity, path:line, evidence, fix)

- F1, high, `docs/qa/2026-12-19-item-s12e.md:5` — Commit yang ditinjau adalah `953da5663`, tetapi instruksi menyebut commit `200493180`. Selaraskan SHA laporan dengan commit yang ditinjau atau jelaskan perbedaannya.
- F2, medium, `docs/qa/2026-12-19-item-s12e.md:15-32` — AC36–AC47 tidak semuanya memiliki BB case: AC48? Ralat, daftar BB mencakup AC36–AC47 kecuali **AC?** BB case yang tercatat meliputi AC36, AC37, AC38, AC39, AC40, AC41, AC42, AC43, AC44, AC45, AC46, AC47. AC36–AC47 lengkap, dan AB7 ada di BB5.
- F3, high, `docs/qa/2026-12-19-item-s12e.md:35-48` — BR22–BR29 memiliki WB rows, tetapi WB12 tidak mencantumkan lokasi `path:line` kode dan tidak mengutip judul test tertentu; hanya menyebut “completeness tests”. Tambahkan lokasi dan judul test yang membuktikan BR28.
- F4, medium, `docs/qa/2026-12-19-item-s12e.md:15-32` — Header BB memiliki 8 kolom dan setiap baris BB tampak berisi 8 sel; header WB memiliki 7 kolom dan setiap baris WB tampak berisi 7 sel. Tidak ditemukan temuan pada hitungan sel.
- F5, high, `docs/plans/2026-12-19-item-s12e-parity-fixes.md:26-31` — Per-position menjelaskan pekerjaan dan hand-off, tetapi bukti yang terlihat tidak menunjukkan baris self-review bernama dan commit untuk SA, ARC, BE, serta QA. Tambahkan atau tunjukkan ledger rows tersebut pada bagian Ledger.
- F6, medium, `docs/qa/2026-12-19-item-s12e.md:56-57` — CODE review tercatat `APPROVED`; statusnya memenuhi pemeriksaan.
- F7, high, `docs/qa/2026-12-19-item-s12e.md:1-3` — Laporan menyebut organisasi “Mandalika”, nama pemegang QA “Mikael”, dan nama reviewernya. Hapus nama orang dan organisasi dari laporan sesuai batas privasi yang diminta.
- F8, medium, `docs/qa/2026-12-19-item-s12e.md:11-12` — Laporan mengungkap lokasi/token file akun clone, meski token tidak dicetak. Hapus referensi ke token file dan informasi akun sensitif.
- F9, medium, `docs/qa/2026-12-19-item-s12e.md:64-68` — Setiap finding memiliki status yang dinyatakan. Tidak ditemukan finding tanpa status.

Coverage

- BB: AC36–AC47 dan AB7 tercakup.
- WB: BR22–BR29 tercakup; WB12 kurang bukti path:line dan judul test yang dikutip.
- Header sel: jumlah sel konsisten pada baris yang terlihat.
- Self-review ledger: belum dapat diverifikasi dari bagian yang dibaca; Ledger tidak tercakup dalam keluaran yang tersedia.
- CODE review: `APPROVED` tercatat.
- Status finding: seluruh Q1–Q3 memiliki status.

Limitations

- Hanya bagian/file yang diizinkan diperiksa. Ledger dan bagian README modul/QA yang diminta tidak tersedia dalam keluaran baca, sehingga pemeriksaan tersebut belum dapat dipastikan.
## Dispositions

- F1 (high) — Rejected. "Head commit" is the last code commit that QA tested; the report commit is always later (`docs/qa/template.md` line 7, L384). `953da5663` is the last code commit.
- F2, F4, F6, F9 — No finding (the reviewer states each check passed).
- F3 (high) — Accepted. WB12 now names `intended-slices.json:142-147` and quotes the four completeness test titles.
- F5 (high) — Rejected. The ledger holds `self-review SA` (plan line 156, `95163783e`), `self-review ARC` (line 157, `ec563509d`), and `self-review BE` (line 168, `196436cdc`); the reviewer could not read the ledger section. `self-review QA` is written after this round (plan T18).
- F7 (high) — Rejected. The QA report template requires the QA holder name (`docs/qa/template.md` line 5); `mandalika` is the deployment label used in `rehearsal.md` and the audit report; no customer or supplier name appears. The privacy rule of plan note N9 binds the audit report, not the holder line of the QA report.
- F8 (medium) — Accepted. The environment line no longer names the token file.
