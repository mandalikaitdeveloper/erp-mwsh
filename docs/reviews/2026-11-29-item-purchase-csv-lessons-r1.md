# Lessons review r1 — item purchase csv (S2B)

Reviewed SHA: ff87d13c1 · Reviewer: codex-cli 0.172.0, gpt-6-luna, effort high, `-s read-only` · Date: 2026-11-29

```text
Verdict: REVISE  
Summary: **[Certain]** Aturan PostgreSQL dan rujukan file serta judul tes yang diperiksa sesuai. Tiga kalimat baru melampaui batas panjang ASD-STE100.

Findings:
- id: F1
  severity: medium
  rule: Writing standard, ASD-STE100
  path: docs/lessons/L354-for-share-reads-soft-delete.md:8
  evidence: Kalimat gejala berisi lebih dari 25 kata deskriptif.
  fix: Pecah menjadi beberapa kalimat yang masing-masing memuat satu poin.
- id: F2
  severity: medium
  rule: Writing standard, ASD-STE100
  path: docs/lessons/L354-for-share-reads-soft-delete.md:20
  evidence: Kalimat guard berisi lebih dari 25 kata deskriptif.
  fix: Pisahkan rujukan aturan dan tiap judul tes menjadi kalimat pendek.
- id: F3
  severity: medium
  rule: Writing standard, ASD-STE100
  path: .agents/skills/orchestrator/references/worker-spec.md:9
  evidence: Instruksi baru melebihi batas 20 kata untuk kalimat prosedural.
  fix: Batasi instruksi pada 20 kata, lalu tulis bukti insiden dalam kalimat terpisah.

Coverage: Membaca AGENTS.md, skill lessons-learned, dan diff; memeriksa rujukan file, judul tes, serta keberadaan commit; menilai aturan row lock PostgreSQL.  
Limitations: Tidak menjalankan tes sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau.```

## Dispositions (fix 7cdcc6a26)

- F1, F2, F3 (ASD-STE100 length): accepted; sentences split.
