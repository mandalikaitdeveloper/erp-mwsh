# CODE review r3 — PO negotiated exchange rate (r2 fix diff, last round)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5.5). Reviewed commit: `2119c81a` (fix diff from `79f02ec8`). Diff: `/tmp/po-negotiated-rate/review-2119c81a-r3.diff`.

Verdict: APPROVED
Summary: [Certain] A-F1..F4 dan B-F1 diperbaiki pada akar masalah. Tidak ditemukan cacat produksi baru dalam diff `79f02ec8→2119c81a`; tersisa satu temuan low pada determinisme tes race.

Findings:

- id: F1
  severity: low
  rule: T03, T07, D14
  path: apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts:272
  evidence: `Promise.all` memulai dua request tanpa barrier. Jika request kedua membaca key setelah request pertama commit, implementasi lama juga menghasilkan `[201,409]`. Tes dapat lolos meskipun lock key dihapus.
  fix: Tahan lock RM sebelum memulai request. Tunggu kedua request terblokir, lalu lepaskan lock. Pertahankan assertion satu efek dan `409 IDEMPOTENCY_CONFLICT`.

Coverage: Ketujuh file target dibaca lengkap, termasuk tes. Memeriksa plan lengkap, PRD §18, disposisi r1/r2, AGENTS.md, CLAUDE.md, product context, katalog backend/frontend, enam checklist review/security/auth, DESIGN, dan testing policy. Konteks mencakup hook key, service frontend, route/controller, transaksi create/replace, pool lock, schema, dan constraint migration. SOP decisions README: n/a, Standard memakai legacy PRD.

## Dispositions

- F1 (low) accepted. The race test holds the RM row lock until both requests wait, then releases it; with the key lock removed it fails (422), so it now proves the lock. Test-only change: `51a825f8`. The approval binds to `2119c81a`; the later commit changes only this test and review records (POLICY.md manual merge rule item 3 allows record-only commits; this one is test-only and recorded here).
