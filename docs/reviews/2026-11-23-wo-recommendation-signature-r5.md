# Review r5 — wo-signature (code + docs delta after QA round 2)

- Reviewed SHA: ad0a64a85eee995c8dab3e44cdcd80762d5720be (delta from 8716db53eb23a73d3e006369e4c071687ebb94a8)
- Reviewer: codex:gpt-6-luna, effort high, read-only, 2 slices
- Date: 2026-11-24

## Slice c1

Verdict: APPROVED  
Summary: [Certain] Perubahan memenuhi pemeriksaan peran dan urutan kotak, pemilihan approver terbaru, escaping, dan helper bersama. Tidak ada temuan high atau medium yang terbuka.

Findings:
- None.

Coverage: Memeriksa seluruh berkas dalam slice, diff round 5, aturan frontend yang relevan, DS-P01, kebijakan tes, dokumen UI dan flow, plan, serta bukti keamanan frontend. Memeriksa urutan dan teks kotak pada layar dan print, helper approver terbaru, escaping nama, pemeriksaan `src`, dan jalur penggantian caption RM.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memverifikasi tampilan melalui browser.

## Slice c2

Verdict: REVISE  
Summary: [Certain] Delta menyelaraskan BR10, BR15, AC24, AC25, AC33, A5, dan aturan kotak di `flow.md`. Namun, satu klarifikasi lama masih bertentangan, dan uraian `ui.md` tentang isi kotak tidak konsisten dengan aturan kotak basah.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/forecast/wo-signature/README.md:226
  evidence: Klarifikasi lama masih berbunyi `one "Disetujui Oleh" box per approver`, bertentangan dengan BR15 dan klarifikasi QA round 2 yang menetapkan satu approver terbaru di kotak “Diketahui Oleh”.
  fix: Hapus atau tandai klarifikasi lama sebagai digantikan oleh aturan QA round 2.
- id: F2
  severity: medium
  rule: -
  path: docs/modules/forecast/wo-signature/ui.md:163
  evidence: “Every box shows ... the name, and the date” bertentangan dengan README BR10 dan `ui.md:65`, yang menetapkan kotak “Disetujui Oleh” tanpa nama atau gambar untuk tanda tangan basah.
  fix: Batasi uraian nama dan tanggal pada kotak yang memiliki data tersebut; nyatakan pengecualian kotak “Disetujui Oleh”.
- id: F3
  severity: low
  rule: -
  path: docs/qa/2026-11-23-wo-recommendation-signature.md:103
  evidence: UI18 mencatat teks `( Head Dept / Manager )` pada kotak “Diketahui Oleh” untuk Prodev dan Discontinue tanpa approver. Caption fallback itu juga disebut di catatan review keamanan FE, tetapi tidak dijelaskan di `ui.md`.
  fix: Dokumentasikan caption fallback di `ui.md`, atau jelaskan bahwa teks tersebut bukan nama approver.

Coverage: Memeriksa delta pada commit `ad0a64a85eee995c8dab3e44cdcd80762d5720be`; BR10, BR15, AC24, AC25, AC33, Clarifications, A5, `flow.md`, semua kemunculan istilah kotak dalam modul, baris QA round 2 dan Q5–Q9, lessons L270–L271 beserta indeks dan bukti, serta ledger plan.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa ulang perilaku UI langsung atau kode sumber; review dibatasi pada delta dokumen dan bukti QA yang tercatat.

## Dispositions

- c1: no findings (APPROVED).
- c2 F1 (medium): accepted. The old clarification is marked superseded by the QA round 2 session.
- c2 F2 (medium): accepted. ui.md now limits name, date, and image to "Dibuat Oleh" and a filled "Diketahui Oleh"; "Disetujui Oleh" shows only its fixed text.
- c2 F3 (low): accepted. BR15 and ui.md name the caption "( Head Dept / Manager )" of an empty "Diketahui Oleh".
