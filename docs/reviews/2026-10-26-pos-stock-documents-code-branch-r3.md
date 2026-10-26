# CODE review r3 — POS stock documents plan 1, post-approval documentation (branch feature/pos-stock-documents)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5). Reviewed commit: `c3732cb0`; diff `ccb9348d..c3732cb0` without `docs/reviews` and the plan: `docs/lessons/L040-*`, `L041-*`, `docs/lessons/README.md`, `docs/testing/integration-stock-document-fe-uit.md`.

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium dalam diff yang diberikan. Gejala, penyebab, dan guard kedua lesson didukung bukti; hasil UIT konsisten dengan matriks dan ledger. Dua kekurangan penulisan berseverity low masih terbuka.

Findings:
- id: F1
  severity: low
  rule: lessons-learned/references/template.md — judul maksimal lima kata
  path: docs/lessons/L040-uuid-case-db-compare.md:1
  evidence: Judul L040 memiliki enam kata; judul L041 juga melebihi lima kata.
  fix: Gunakan judul “Normalize UUIDs before comparison” dan “Update schemas after relaxing invariants”.

- id: F2
  severity: low
  rule: writing-standard.md — Sentences 7
  path: docs/lessons/L041-relaxed-invariant-response-schema.md:12
  evidence: Kalimat pertama bagian Cause memiliki 26 kata, melebihi batas 25 kata.
  fix: Pisahkan menjadi dua kalimat tentang cakupan plan dan schema respons yang terlewat.

Coverage: Membaca seluruh diff dan keempat file slice: L040, L041, indeks lessons, serta UIT. Memeriksa skill, template, standar penulisan, tiga review sebelumnya, dan ledger BROWSER/VERIFY. Memastikan tes uppercase UUID, mixed-case race, schema saldo negatif, serta parser BR19 tersedia. Kedua aturan lesson maksimal 20 kata dan cocok dengan indeks. Diff tidak mengubah kode, kontrak, atau dokumen modul.

Limitations: Tidak menjalankan git, tes, gates, atau browser sesuai instruksi. Identitas commit dan hasil eksekusi dinilai dari diff serta catatan penulis; tidak diverifikasi ulang secara langsung.
## Dispositions

- F1 (low): deferred to the lessons fold. The fold rewrites each lesson rule into its owner skill and deletes the lesson file, so the titles go away then. An edit now would move the head after this approval.
- F2 (low): deferred to the lessons fold, for the same reason.

## Approval table

| Scope | Round | Reviewed commit | Verdict | Later changes |
|---|---|---|---|---|
| Code slices A, B | 1 | `6de35b0f` | REVISE | fixed in `46bdbb1e` |
| Fix diff | 2 | `ccb9348d` | APPROVED (one low open: T04) | lessons, UIT, ledger |
| Post-approval docs | 3 | `c3732cb0` | APPROVED (two low open: lesson wording) | this record and ledger rows only |
