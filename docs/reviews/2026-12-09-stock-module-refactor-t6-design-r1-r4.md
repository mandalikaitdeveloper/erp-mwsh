# DESIGN review r1–r4 — T6 rule texts (stock module refactor)

Stage: DESIGN (skill and agent-doc change, AGENTS.md → Workflow) · Plan: `docs/plans/2026-12-08-stock-module-refactor.md` task T6
Reviewer: codex:gpt-6-luna, effort high · Transport: `cli` row (`codex exec -s read-only`), detached review worktree `/tmp/sop-audit/review`; no file changed after each round
Builder: claude:sonnet-5.5 (Orca worker, dispatches ctx_acc8b62c1d43 → ctx_9699bd9a95fc)
Verdict: **APPROVED** in r4 at `4c13ae9dc`.

| Round | Reviewed commit | Delta | Verdict | Findings |
|---|---|---|---|---|
| r1 | `7e6fb2d28` | `0fef21caf..7e6fb2d28` (`da9403741` texts, `7e6fb2d28` orchestrator follow-up: bootstrap.md, AGENTS.md tree comment, discovery.md §4, 03-repository.md) | REVISE | T6-F1 medium, T6-F2 low |
| r2 | `b9791195b` | `7e6fb2d28..b9791195b` | REVISE | T6-R2-F1 medium, T6-R2-F2 low |
| r3 | `c035d45f4` | `b9791195b..c035d45f4` | REVISE | T6-R3-F1 medium |
| r4 | `4c13ae9dc` | `c035d45f4..4c13ae9dc` | APPROVED | none |

## Findings and dispositions

- **T6-F1 (medium, BR31/BR35/A01)** `rules.md:90`: A01 allowed a new `internal/` folder with a recorded decision, but the T7 gate fails every new folder and reads no decision. **Accepted**, fixed in `b9791195b`: a new folder needs an entry in the `internal/` baseline of `module-folders.arch.test.ts` that names its decision doc.
- **T6-F2 (low, ASD-STE100)** frontend `rules.md:78,84`: FD04 and FD10 sentences too long. **Accepted**, fixed in `b9791195b`.
- **T6-R2-F1 (medium, BR14/AC22/T7)** `rules.md:90`: the r1 fix read as "a new `internal/` folder passes with an entry", against the strict BR14. **Accepted**, fixed in `c035d45f4`: A01 leads with the gate (a folder outside the baseline fails); a new baseline entry is a design change that needs a recorded decision (BR35, QR6).
- **T6-R2-F2 (low, ASD-STE100)** frontend `rules.md:84`: first FD10 sentence still long. **Accepted**, fixed in `c035d45f4`.
- **T6-R3-F1 (medium, BR36/QR6)** `rules.md:90`: "the five lane E edges are the decision for the existing folders" covered all 10 folders. **Accepted**, fixed in `4c13ae9dc`: the decision covers the four folders that keep an edge; the others stay in the baseline.

## Reviewer reply r4 (verbatim)

Verdict: APPROVED
Summary: [Certain] Disposisi T6-R3-F1 sudah membatasi keputusan E1–E5 pada empat folder `internal/` yang mempertahankan edge. Tidak ada inkonsistensi baru terhadap BR14, BR36, QR6, T7, atau ADR 0030 §5.
Findings: none
Coverage: Delta T6 round 4; BR14, BR36, QR6, T7, ADR 0030 §5; pernyataan A01 pada `architecture.md` dan `03-repository.md`.
Limitations: Tidak meninjau ulang dokumen atau berkas di luar cakupan yang diminta, dan tidak memeriksa implementasi checker maupun baseline.

Candidate lessons: the plan rows BR14 (gate refuses a new `internal/`) and BR35 (`internal/` with a recorded decision) read as a conflict until the text names the baseline entry as the decision path. Same class as L518 (gate and text must name the same shape); no new lesson.
