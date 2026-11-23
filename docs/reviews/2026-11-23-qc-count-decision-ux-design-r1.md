# DESIGN review r1 — qc-count-decision-ux

- Stage: DESIGN · Reviewed commit: `b85f1daf89766ab3eef063c895a389b48f54a0ab` · Round 1
- Reviewer: AGY 1.5.14, `gemini-4-neon-high`, effort `high`, `--mode plan --sandbox` (roster answer 2026-11-23)
- Author: Claude Code, Claude Opus 5.5
- Verdict: REVISE (3 high, 3 medium, 3 low)
- Fix commit: `18b9f5afb7c508ab0a3c1147f4147fef8f8d69a2`

## Dispositions

| ID | Severity | Disposition | Evidence checked by the author |
|---|---|---|---|
| F1 | high | accepted: every validation case is 422 `VALIDATION_ERROR` | `apps/api/src/lib/errors.ts:39` (default 422) |
| F2 | high | accepted: every owner needs its read key plus the PO category read key; decide needs PO category read | `attachment.service.ts:78-82`; `incoming.service.ts:1404` |
| F3 | high | accepted: recount refusal becomes 409 `QC_LOT_ALREADY_COUNTED` (D12 "wrong state → 409"), so `useQCMutation` reloads the detail; race test `:286` keeps `STALE_VERSION`, sequential test `:84` changes | `qc-mutation.ts:72-74`; `backend-dev-flow/references/rules.md:118` |
| F4 | medium | accepted: Lihat + Unduh without delete rights; Lihat + Aksi lainnya (Unduh, separator, Hapus) with them | `docs/DESIGN.md` DS-G04 |
| F5 | medium | accepted: GOOD = max(HOLD − REJECT, 0) while untouched; AC19 includes the reject reason and the clamp case | `incoming.schema.ts:193-195` |
| F6 | medium | accepted: the over-receipt reason shows for every choice when Jumlah akhir > accepted and is sent when filled | `incoming-forms.ts:84`; `incoming.service.ts:1006-1008` |
| F7 | low | accepted: D13 row explains why no DB constraint backs one active count per lot | README → SOP decisions |
| F8 | low | accepted: line citations corrected | README → Codebase findings |
| F9 | low | accepted: both saves `success`; number pairs one column; negative Kurang or Lebih refused | DS-B01, DS-O01; `qc-ui.tsx:15` |

## Candidate lessons

- A new QC guard copied the module's 400 `QC_STATE_INVALID` habit although D12 says a wrong state is 409; check D12 before reusing a neighbor's error code (candidate, confirm in the fix commit of T7).
