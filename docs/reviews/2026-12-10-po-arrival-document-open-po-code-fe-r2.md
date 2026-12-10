# CODE review fe r2 — po-arrival-document-open-po

- Reviewed commit: ae3779c74 (delta 9fe90d2fb..ae3779c74)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort medium; git status clean before and after

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Fe-s2 F1 sudah ditangani: reload yang memastikan penerimaan menutup dialog dan mengirim notifikasi sukses, dan tes memeriksa keduanya. Penolakan fe-s3 F1 berlaku: tes kini menyebut BR11 guard, sedangkan AC25–AC26 tetap dijadwalkan untuk pemeriksaan browser dan QA.

Findings:
- id: F1
  severity: medium
  rule: FT05
  path: apps/web/src/features/qc/incoming/components/incoming-detail.tsx:58
  evidence: Effect menyalin perubahan `receiveLanded` ke state dialog. FT05 melarang `useEffect` untuk menurunkan atau menyalin state.
  fix: Turunkan status dialog dari `receiveLanded` saat render, atau tutup dialog pada handler yang menyelesaikan pemeriksaan data.

Coverage: Memeriksa diff delta, tes penerimaan, baris rencana T17/T22 dan N4, serta aturan FT05, FS10, FS12, FQ08, dan DS-M07.
Limitations: Tidak menjalankan tes atau pemeriksaan browser, sesuai instruksi.
## Dispositions

- fe-s2 F1 (r1): fixed, confirmed. fe-s3 F1 (r1) rejection: confirmed.
- F1 (medium, FT05, incoming-detail.tsx:58): **accepted.** Fix dispatch: close the dialog in the handler that finishes the Periksa Data reload (or derive the open state at render), no effect that copies `receiveLanded`.
- Low (orchestrator note): `incoming-detail.tsx` has 433 lines (F003 advisory, 400); a split is suggested with the FT05 fix when it is cheap.
