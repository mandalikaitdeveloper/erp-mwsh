# DESIGN review r6 — Recommendation approval

- Reviewed commit: 32de199c45 (delta 63e8b18bd4..32de199c45)
- Round: one extra round after the cap of 5 (user decision, 2026-12-24, recorded in design-r5.md)
- Reviewer: Codex CLI 0.179.0, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 4 parallel slices
- Codex account: `CODEX_HOME=~/.codex` (the terminal account, promax plan), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_661b29e9634e
- Verdict: APPROVED (S1, S2, S3, S4). No high or medium finding is open
- Review checkout: detached scratch checkout at 32de199c45; `git status --short` empty before and after

## Slice S1

Verdict: APPROVED

Summary: **[Certain]** Kedua temuan S1 ronde 5 telah diperbaiki. Terdapat satu ketidakkonsistenan minor pada acceptance criterion, tanpa temuan high atau medium yang masih terbuka.

Round 5 findings of slice S1:

- S1-R5-F1: fixed — `flow.md:481` menghitung `active_line_qty` dari rasio eksak dan jumlah pembatalan kumulatif. AC23l mencakup tiga kasus rasio pecahan.
- S1-R5-F2: fixed — `README.md:151` menerapkan kedua batas batch pada EMPTY dan SIGNED, termasuk pengecualian satu unit besar. AC43f memverifikasi skenario 2200 WO.

Findings:

- id: S1-R6-F1
  severity: low
  rule: BR8, G5
  path: docs/modules/forecast/recommendation-approval/README.md:298
  evidence: Skenario kedua AC63 menghasilkan `confirmed_empty_count = 200` dan `skipped_count = 1` dari request berisi 200 unit.
  fix: Ubah skenario kedua menjadi 199 unit terkonfirmasi dan 1 unit dilewati.

Coverage: Kedua temuan S1 ronde 5, penerapan D1–D9, R1–R37, dan G1–G5 yang relevan dengan delta S1, integritas kuantitas, lifecycle, batas batch, constraints, riwayat, migrasi, dan cutover.

Limitations: Pemeriksaan terbatas pada delta `32de199c45` dan konteks sumber yang diizinkan. SHA tidak diverifikasi secara independen. Tidak ada perubahan file, perintah Git, test, atau gate yang dijalankan.
## Slice S2

Verdict: APPROVED  
Summary: **[Certain]** Kelima temuan S2 ronde 5 telah diperbaiki. Penerapan G1–G5 konsisten dengan keputusan yang disetujui, tanpa temuan high atau medium.

Round 5 findings of slice S2:

- S2-R5-F1: fixed — `flow.md:478–484` menggunakan `active_line_qty` berdasarkan rasio eksak.
- S2-R5-F2: fixed — BR8 dan AC43f menerapkan kedua batas batch pada EMPTY dan SIGNED.
- S2-R5-F3: fixed — `flow.md:282–285` menetapkan urutan stage, lifecycle ID, NOT_EMPTY, fingerprint.
- S2-R5-F4: fixed — `flow.md:485–489` memindahkan pemeriksaan version sebelum status PO.
- S2-R5-F5: fixed — `ui.md:197–203` menetapkan toast khusus keberhasilan konfirmasi kosong.

Findings:

- id: S2-R6-F1
  severity: low
  rule: BR8, G5
  path: docs/modules/forecast/recommendation-approval/README.md:298
  evidence: Variasi kedua AC63 memiliki 200 unit terkonfirmasi dan satu unit skipped dari request berisi 200 unit.
  fix: Gunakan `confirmed_empty_count = 199` dan `skipped_count = 1`.

- id: S2-R6-F2
  severity: low
  rule: R37, G5
  path: docs/modules/forecast/recommendation-approval/ui.md:242
  evidence: Jika seluruh unit bulk reject ditolak server, aturan toast dapat menghasilkan pesan sukses "0 unit ditolak".
  fix: Tampilkan success toast hanya ketika `rejected_count > 0`. Terapkan kondisi serupa pada `confirmed_empty_count`.

- id: S2-R6-F3
  severity: low
  rule: H06
  path: docs/modules/forecast/recommendation-approval/README.md:359
  evidence: SOP H06 memasukkan `active_line_qty` sebagai pengecualian perubahan additive, sedangkan A31 menyatakan field tersebut additive.
  fix: Selaraskan klasifikasi H06 dengan A31.

Coverage: Delta `32de199c45`, seluruh temuan S2 ronde 5, G1–G5, serta konsistensi penerapan D1–D9 dan R1–R37 yang terdampak. Ketentuan grouping, generation, replace, revision, dan Purchase approval tidak berubah dalam delta.

Limitations: SHA mengikuti input review. Pemeriksaan terbatas pada delta dan konteks perbaikan yang diizinkan. Tidak ada perubahan file, perintah Git, test, atau gate.
## Slice S3

Verdict: APPROVED

Summary: **[Certain]** Ketiga temuan S3 ronde 5 telah diperbaiki. Tidak ada temuan high atau medium yang terbuka. Tiga temuan low masih memerlukan perapian spesifikasi.

Round 5 findings of slice S3:

- S3-R5-F1: fixed — `api.md:108–125` menerapkan kedua batas batch pada entry EMPTY dan SIGNED.
- S3-R5-F2: fixed — `api.md:213` menyediakan `active_line_qty` berdasarkan rasio eksak dan jumlah pembatalan kumulatif.
- S3-R5-F3: fixed — `ui.md:197–204` menetapkan toast khusus konfirmasi kosong dan kondisi pembukaan dialog Hasil.

Findings:

- id: S3-R6-F1  
  severity: low  
  rule: R37, G5  
  path: docs/modules/forecast/recommendation-approval/ui.md:242  
  evidence: Bulk reject dengan seluruh unit dilewati menghasilkan `rejected_count = 0`, tetapi spesifikasi tetap mengarahkan tampilan success toast.  
  fix: Tampilkan success toast hanya ketika `rejected_count > 0`. Terapkan kondisi serupa pada `confirmed_empty_count`.

- id: S3-R6-F2  
  severity: low  
  rule: R32, G1  
  path: docs/modules/forecast/recommendation-approval/README.md:273  
  evidence: AC43f belum menetapkan keberadaan unit READY, sedangkan `ui.md:318–321` mensyaratkannya untuk membuka dialog Setujui.  
  fix: Lengkapi data awal pengujian dengan minimal satu unit READY beserta jumlah WO-nya.

- id: S3-R6-F3  
  severity: low  
  rule: G5  
  path: docs/modules/forecast/recommendation-approval/README.md:298  
  evidence: Variasi AC63 dengan respons yang sama dan `skipped_count = 1` menghasilkan 201 unit hasil dari 200 entry.  
  fix: Gunakan `confirmed_empty_count = 199` dan `skipped_count = 1`.

Coverage: Delta penerapan D1–D9, R1–R37, dan G1–G5 yang relevan dengan S3. Pemeriksaan mencakup kontrak API, RBAC, urutan validasi, idempotency, pembatasan bulk, pembatalan PO, dan konsumen endpoint UI.

Limitations: SHA dan strictness schema allocation PO tidak diverifikasi secara independen. Pemeriksaan mengikuti batas sumber yang diizinkan. Tidak ada perubahan file, perintah Git, test, atau gate yang dijalankan.
## Slice S4

Verdict: APPROVED

Summary: **[Certain]** Kelima temuan S4 ronde 5 telah diperbaiki. Tersisa dua temuan rendah terkait pesan hasil dan fixture acceptance criteria.

Round 5 findings of slice S4:
- S4-R5-F1: fixed — `ui.md:187–190` menerapkan kedua batas batch pada EMPTY dan SIGNED, termasuk pengecualian satu unit besar.
- S4-R5-F2: fixed — `ui.md:373` menggunakan `active_line_qty` dari API. AC23l mencakup tiga kasus rasio pecahan.
- S4-R5-F3: fixed — `ui.md:197–203` menetapkan toast khusus keberhasilan konfirmasi kosong dan kondisi pembukaan Hasil.
- S4-R5-F4: fixed — `ui.md:216` mencantumkan `rejected_count` dalam ringkasan Tolak.
- S4-R5-F5: fixed — `ui.md:363–365` dan AC62 menggunakan teks dan kontrol DS-M07.

Findings:
- id: S4-R6-F1
  severity: low
  rule: DS-M01
  path: docs/modules/forecast/recommendation-approval/ui.md:242
  evidence: Jika seluruh unit dalam bulk reject dilewati, `rejected_count = 0`. Aturan toast saat ini menghasilkan pesan sukses "0 unit ditolak".
  fix: Tampilkan toast sukses hanya ketika `rejected_count > 0`. Terapkan kondisi serupa pada `confirmed_empty_count` untuk Konfirmasi Kosong.

- id: S4-R6-F2
  severity: low
  rule: AC63
  path: docs/modules/forecast/recommendation-approval/README.md:298
  evidence: Request berisi 200 entri, tetapi variasi respons kedua menghitung 200 unit dikonfirmasi dan 1 unit dilewati.
  fix: Gunakan `confirmed_empty_count = 199` dan `skipped_count = 1` untuk skenario keberhasilan parsial.

Coverage: Seluruh temuan S4 ronde 5, delta penerapan D1–D9, R1–R37, dan G1–G5 dalam lingkup S4. Q30 tetap terpenuhi.

Limitations: Review terbatas pada delta commit `32de199c45` dan konteks perbaikan yang diizinkan. SHA mengikuti input review. Pemeriksaan posisi tim tidak berhasil karena `origin/staging` tidak terjangkau. Tidak ada perubahan file, pengujian, atau gate.
## Dispositions (orchestrator, 2026-12-24)

The DESIGN review loop is closed: APPROVED. The low findings are ACCEPTED and fixed by the doc author before the plan
(no deferred follow-up):

- L1 AC63 second variant (S1-R6-F1, S2-R6-F1, S3-R6-F3, S4-R6-F2): 199 confirmed and 1 skipped from 200 entries.
- L2 Toasts (S2-R6-F2, S3-R6-F1, S4-R6-F1): a success toast only when `rejected_count > 0` or `confirmed_empty_count > 0`.
- L3 SOP H06 (S2-R6-F3): classify `active_line_qty` as additive, like A31.
- L4 AC43f fixture (S3-R6-F2): add at least one READY unit with its WO count.
