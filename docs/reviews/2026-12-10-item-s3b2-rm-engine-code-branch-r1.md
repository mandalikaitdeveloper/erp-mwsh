# CODE branch review r1 — item S3b-2 RM engine

- Reviewed commit: b32925344 (feature/item-s3b2-rm-engine; base origin/staging 9e74fa0b5)
- Reviewer: Codex CLI 0.172.0, model gpt-6-luna, effort medium, `codex exec -s read-only`
- Scope: contract lock and Postman, cross-track run result contract, records against code, BR/AC coverage. The fe and be diffs were reviewed in their track loops (fe r1–r2, be r1–r3, all APPROVED).

## Reply

Verdict: REVISE  
Summary: [Certain] Kontrak `skipped_items` cocok antara schema, backend, dan web. Saya menemukan satu ketidaksesuaian dokumentasi Postman: endpoint status tidak mengembalikan kode `RM_RUN_FG_FORECAST_ACTIVE` pada job gagal.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:14507
  evidence: Deskripsi menyatakan job yang menemui FG Forecast aktif gagal dengan `RM_RUN_FG_FORECAST_ACTIVE`. Namun `getStatus` mengubah semua job gagal menjadi `error: "Forecast RM run gagal. Periksa log worker untuk detail."` di `apps/api/src/modules/application/forecast/rm/run/run.service.ts:44-46`. Kode spesifik hanya dipakai untuk menentukan refusal dan membentuk error worker; status API tidak mengeksposnya.
  fix: Ubah deskripsi agar menyatakan job gagal tanpa mengklaim kode tersebut muncul pada respons status, atau ubah kontrak status agar memang mengekspos kode.

Coverage: Saya memeriksa perubahan kontrak dan Postman, schema status bersama, pemakaian hasil run oleh web dan backend, baris BR22–BR27 dan AC27–AC33, baris run dan error di `api.md`, serta pemetaan Verification dan ledger plan.  
Limitations: Saya tidak menjalankan tes atau gate, sesuai instruksi.
## Dispositions

- F1 (low): accepted and fixed by ARC (records owner) in the Postman description of "RM run status": a job that found FG Forecast active ends as `failed` with the generic error of `run.service.ts:44-46`; the code stays in the worker log. Only a low finding was open, so the round counts as APPROVED (`review-loop.md` step 6).
