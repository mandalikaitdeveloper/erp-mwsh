# CODE review r3 (whole branch, fix-only delta) — purchase-ready-wo-endpoint-removal

Reviewed commit: 95dd58507 (delta a0e73dfd6..95dd58507: lesson L201 and two ledger rows)
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort medium, `codex exec -s read-only`

## Reply

Verdict: REVISE
Summary: [Certain] Struktur lesson memenuhi lima bagian, aturan satu kalimat berisi 19 kata, dan guard menyatakan “None yet”. Catatan L201 dan ledger berbeda tentang tingkat host load saat rerun gagal.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/lessons/L201-timeout-test-under-host-load.md:24
  evidence: L201 menyebut rerun gagal pada load 18 dan 16; ledger plan menyebut 18, 16, dan 12. Log rerun yang tersedia menunjukkan rerun kedua gagal pada AC19, sedangkan rerun ketiga gagal pada AC19 dan AC21.
  fix: Samakan ringkasan Evidence L201 dengan ledger dan log rerun, termasuk kegagalan AC21 pada rerun ketiga.

Coverage: Delta pada L201, indeks lesson, dan dua baris ledger; SKILL.md bagian penulisan lesson dan template; sumber service baris 88; tes bagian “member caps”; log final dan empat log rerun yang tersedia.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Klaim dua peer session, host load 23 pada full gate, serta langkah ANALYZE tidak dapat diverifikasi dari file yang diperiksa.
## Dispositions

- F1 (low): ACCEPTED. L201 Evidence now lists each run with its load and failed cases, as the ledger and the logs show.
