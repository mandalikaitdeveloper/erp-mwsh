# DESIGN review r2 — auth-credential-hardening

- Reviewer: Codex CLI 0.172.0, `gpt-6-luna`, effort `high`, read-only
- Reviewed commit: 3fb3d09a6 (delta from 3ffdc4ffe)
- Verdict: REVISE

## Reviewer reply

```text
Verdict: REVISE  
Summary: [Certain] F1–F6 sudah ditangani dalam delta. BR6c masih memakai ID job yang berbeda dari helper pengiriman saat ini, sehingga job aktif untuk sesi yang sama dapat terduplikasi.

Findings:
- id: F1
  severity: medium
  rule: J01–J03
  path: docs/plans/2026-11-24-auth-credential-hardening.md:131; apps/api/src/queues/sso-session.queue.ts:72-75
  evidence: BR6c menyebut `job id = sid`, sedangkan `enqueueBackchannelLogout` memakai `jobId: \`sid-${sid}\``. Jika reconciler menambahkan job dengan ID literal `sid` saat job jalur cepat `sid-${sid}` masih aktif, BullMQ melihat dua ID berbeda dan dapat menjalankan dua pengiriman untuk sesi yang sama.
  fix: Wajibkan reconciler memakai `enqueueBackchannelLogout` atau ID kanonis yang sama, lalu sesuaikan BR6c dan AC28 dengan ID tersebut.

Coverage: Delta 3fb3d09a6, dibaca dalam dua bagian 150 baris; disposisi F1–F6; BR3, BR4b, BR6, BR6a–BR6d, AC26–AC30; ADR 0010; delta auth dan SSO; klaim terkait `created_at`, penerbitan `iat`, dan antrean logout.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Dokumen target di luar delta tidak ditinjau ulang.```

## Dispositions

| Finding | Severity | Disposition | Change |
|---|---|---|---|
| F1 | medium | Accepted | BR6c, AC28, `sso/data.md`, `sso/flow.md`: the reconciler calls `enqueueBackchannelLogout` (job id `sid-<sid>`), the same id as the fast path |

Candidate lesson: a design that names a job id must quote the producer helper and its id format (`path:line`), not a shorthand.
