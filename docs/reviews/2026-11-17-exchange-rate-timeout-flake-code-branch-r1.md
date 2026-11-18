# Exchange rate timeout flake — CODE review branch r1

Reviewed commit: 4a470c2b3 (bugfix/exchange-rate-timeout-flake)
Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, `codex exec -s read-only`

```text
Verdict: REVISE  
Summary: [Certain] Perubahan timeout memperbaiki akar masalah: satu deadline mengirim sinyal abort ke semua permintaan, dan jeda 3 ms pada tes mereproduksi race sebelum perbaikan. Satu kondisi L166 belum dipertahankan pada baris pemiliknya.

Findings:
- id: F1
  severity: medium
  rule: -
  path: .agents/skills/orchestrator/SKILL.md:248
  evidence: Baris ini meminta pencarian `codex exec`, `git checkout`, dan piped gates. Aturan L166 di [README.md:196](</Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/lessons/README.md:196>) juga melarang worker menjalankan reviewer sendiri; pencarian `codex exec` saja tidak mencakup cara lain worker dapat meluncurkan reviewer.
  fix: Minta pemeriksa menandai setiap peluncuran reviewer oleh worker sebagai terlarang, selain memeriksa `git checkout` dan piped gates.

Coverage: Kode, tes, laporan bug, keamanan, lessons L159–L177, penempatan dan baris lanjutan, status folded, serta kecocokan Record dengan ledger diperiksa. Integritas: idempotensi n/a (tidak ada POST stok, uang, atau dokumen); race database n/a (tidak ada perubahan status atau data); N+1 tidak ditemukan (empat permintaan eksplisit). OWASP: A01/API1/API5/API7 tidak ditemukan (URL tetap); A02/API8, A03, A04, API2, API3, API5, API6, API9 n/a (tidak ada perubahan terkait); A05 dan A09 tidak ditemukan (tidak ada perubahan SQL, log, atau header); A06 tidak ditemukan (tidak ada perubahan aturan bisnis); A07/API2 n/a (tidak ada perubahan autentikasi); A08 tidak ditemukan (tidak ada mutasi); A10 tidak ditemukan pada delta; API4 tidak ditemukan (timeout dan batas ukuran tetap); API10 tidak ditemukan (timeout, batas ukuran, dan parser tetap).  
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Diff tersimpan tidak memuat 19 berkas lesson yang dihapus; pemeriksaan kondisi fold menggunakan aturan pada baris indeks.```

## Dispositions

- F1 (medium): accepted. The fold table line for L166 named only `codex exec`; the lesson rule forbids any reviewer launch. Fix dispatch to the worker. No lesson: `lessons-learned` → Fold step 4 already says to keep every condition word by word; the slip was in the orchestrator's fold table.
