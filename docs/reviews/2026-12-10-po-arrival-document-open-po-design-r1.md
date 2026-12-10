# DESIGN review r1 — po-arrival-document-open-po

- Reviewed commit: b84163ad5
- Reviewer: Codex CLI via Orca worker (dispatch ctx_b769090d601a), model gpt-6-luna, effort high
- Author: Claude Code (claude-opus-5-5)
- Target: docs/modules/qc/arrival-document/
- Note: Orca cut the worker_done body at about 1.2k characters ("… (truncated)"). The findings list is complete (F1 only); the Coverage line is cut. Round 2 runs on the `cli` reviewer row so the full reply is saved.

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Desain memiliki satu celah pada aritmetika Discontinue: implementasi yang direncanakan tidak memasukkan stok QC ke perhitungan material atau loss. Karena itu, AC20 belum dapat dipenuhi.

Findings:
- id: F1
  severity: high
  rule: -
  path: docs/modules/qc/arrival-document/README.md:187
  evidence: AC20 mensyaratkan supply Discontinue = stok operasional 50 + Di QC 58 + Open PO 42. Namun Codebase findings menyatakan `loadQcRmStock` akan dipakai di Discontinue, sementara `material.service.ts:85-97` dan `discontinue.service.ts:79-90` saat ini hanya memuat stok operasional dan Open PO. `ui.md:121-123` menambahkan kolom `in_qc`, tetapi tidak menyebut `recommendation` mengurangkan `in_qc`; `api.md` hanya menyebut field baru, bukan perubahan aritmetika. Dengan implementasi yang terdokumentasikan, hasil rekomendasi akan tetap mengabaikan stok QC.
  fix: Tambahkan aturan bahwa perhitungan rekomendasi material dan loss mengurangi `in_qc`, lalu selaraskan kontrak API, UI, dan AC20.

Coverage: SHA `b84163ad5`; dokumen wajib; kelima dokumen modul; katalog aturan backend dan frontend serta `docs/DESIGN.md`; skema Prisma dan migration trigger; jalur Open PO, D
… (truncated)

## Dispositions

- F1 (high): **accepted, in part.** `ui.md` (row "Rekomendasi") and `api.md` (materials row) already said the Recommendation subtracts Di QC. The finding is valid for the loss check and for `data.md`, which did not name the calculation functions. Fix in 467ddb1e7: BR8 states both views; `data.md` names `recommendationOf` and `computeLossRow` (`discontinue.calc.utils.ts:78-82, 106`) with `inQc`; new AC27 for the loss check; ASSUMPTION A3 (remaining = stock + Di QC − need) for the start bundle. No other rule changed.

## Candidate lessons

- Orca structured worker_done bodies are cut at about 1.2k characters; a reviewer reply needs the `cli` row (`codex exec -o`) to keep the full text.
