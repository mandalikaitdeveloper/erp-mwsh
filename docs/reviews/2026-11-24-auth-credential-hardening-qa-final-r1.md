# QA final review r1 — auth-credential-hardening

- Reviewer: Codex CLI 0.172.0, `gpt-6-luna`, effort `high`, read-only
- Reviewed commit: c627b82ae
- Verdict: REVISE

## Reviewer reply

```text
Verdict: REVISE  
Summary: Kode yang diperiksa sesuai dengan rollout dan klaim white-box. QA report mengikat hasil ke commit yang berbeda dari commit yang diminta, sehingga bukti belum terikat pada target review ini.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/qa/2026-11-24-auth-credential-hardening.md:5
  evidence: QA report mencatat `797cfa274`, sedangkan target review adalah `c627b82ae`. Jika kode berubah di antara commit tersebut, hasil BB/WB dan verifikasi gate belum membuktikan perilaku pada target.
  fix: Cocokkan isi QA report dan bukti gate dengan `c627b82ae`; perbarui hasil atau jelaskan bahwa perubahan setelah `797cfa274` hanya berupa dokumen.

Coverage: Memeriksa pemetaan AC1–AC30 ke BB, BR1–BR9 beserta subaturan ke WB, lokasi kode yang dirujuk, keberadaan dan isi tes terkait, rollout, migration SQL, modul auth/SSO, ADR 0010, review records, security evidence, dan `/tmp/auth-credential-hardening/bb.out`. WB5 merujuk nama tes yang ada di `apps/api/src/test/middleware/auth.issued-at.test.ts`; tes memeriksa penolakan `iat` malformed dan jalur middleware yang valid. Tidak menemukan cacat kode severity high atau medium. Catatan akun di QA report memakai alamat seeded `.local`; bukti BB tidak memuat nilai password, token, atau cookie.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Karena itu saya tidak dapat memastikan apakah kode pada `c627b82ae` identik dengan kode yang dibuktikan oleh laporan `797cfa274`.```

## Dispositions

| Finding | Severity | Disposition | Change |
|---|---|---|---|
| F1 | medium | Accepted | The report header states that every commit after `797cfa274` changes only `docs/`, with the command that proves it (empty code diff). The verify and black box evidence therefore hold for the head |
