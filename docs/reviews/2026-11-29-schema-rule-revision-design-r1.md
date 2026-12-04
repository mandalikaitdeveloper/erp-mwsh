# Review: schema rule revision — DESIGN round 1

Reviewed commit: e61a9539f · Base: 7724ed538 · Stage: DESIGN (workflow docs)
Reviewer: Codex CLI · Model: gpt-6-luna · Effort: high · Mode: `codex exec -s read-only`
Prompt: built from a quoted heredoc (`.agents/prompt-review.md`), diff `/tmp/schema-rule-revision/review-e61a9539f.diff`

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Ada satu ambiguitas aturan H01 dan pelanggaran batas panjang kalimat dalam plan serta contoh aksi.

Findings:
- id: F1
  severity: medium
  rule: H01
  path: .agents/skills/backend-dev-flow/references/rules/api.md:45
  evidence: Aturan menyebut “a field that only create accepts (immutable: a code, an owner warehouse, an idempotency key).” Ini mencampur field create-only dengan field immutable; [AIP-203](https://google.aip.dev/203) menyatakan field immutable dapat diterima pada mutation. `idempotency_key` juga merupakan input permintaan, bukan properti resource yang immutable.
  fix: Pisahkan kategori “field create-only” dari “field immutable”. Jelaskan bahwa field immutable hanya masuk kategori ini jika kontrak memang menghilangkannya dari update; klasifikasikan `idempotency_key` sebagai input create-only.

- id: F2
  severity: low
  rule: ASD-STE100
  path: docs/plans/2026-11-29-schema-rule-revision.md:20-23
  evidence: Kalimat “Each has a real shape difference, and `.partial()` would drop the required `version` or apply the create default `is_active=false` on update” melampaui batas 25 kata untuk kalimat deskriptif. Kalimat prosedural di `.agents/skills/backend-endpoint/references/domain-action-example.md:13` juga melampaui batas 20 kata.
  fix: Pecah kalimat panjang menjadi kalimat yang memenuhi batas kata. Terapkan batas yang sama pada kalimat prosedural di contoh aksi.

Coverage: AGENTS.md bagian Writing standard dan Backend rules; diff; plan; aturan API H01; baris R005 dan H01 di rules.md; baris H01 di backend-code-review; anti-patterns; template DTO; contoh domain action; L348; check-conventions R005; kedua checker R005; kedua file parity; empat schema yang disebut; dua aturan frontend terkait.  
Limitations: Tidak menjalankan tes atau gate, sesuai instruksi.
## Dispositions

- F1 (medium, H01): accepted. The bullet mixed "create-only" with AIP-203 `IMMUTABLE`, and
  `idempotency_key` is a request input, not a resource field. Fix: `rules/api.md` H01 bullet now
  says "create-only field" and names `IMMUTABLE` only when the update schema leaves the field out.
  The twins in `rules.md` (H01 row), `anti-patterns.md`, `02-error-dto.md`, and the plan use the
  same term.
- F2 (low, ASD-STE100): accepted. Split the plan Design sentence and the procedural sentence in
  `backend-endpoint/references/domain-action-example.md:13`.

Candidate lessons: none. Both fixes are one-step wording corrections (`lessons-learned` → No lesson for).
