# CODE review r3 — act-as, whole branch

Reviewed commit: d12b897c33d6c45a00c803107a77b76fb4ed9224 (branch feature/act-as)
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only` (new session)
Author: claude:sonnet workers (code), claude-opus-5-5 orchestrator (docs)
Target: delta `git diff 8b7ded94f7d7708fb5654906cf025b6c6b8cb634..d12b897c33d6c45a00c803107a77b76fb4ed9224` without metadata (10 files); previous round `docs/reviews/2026-11-17-act-as-code-branch-r2.md`

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** F1 dan F2 r2 sudah diperbaiki, dan jalur logout tetap memakai token akun sendiri. Saya menemukan satu celah pada deteksi header Authorization eksplisit dengan huruf kecil.

Findings:
- id: F1
  severity: medium
  rule: FS08
  path: apps/web/src/lib/api.ts:174
  evidence: `hasAuthorizationHeader` hanya mengenali properti persis `"Authorization"` dan mengembalikan `false` untuk `Headers` serta pasangan header. Skenario: request saat act-as memakai `headers: { authorization: "Bearer ..." }`; `explicitAuth` tetap `false`, sehingga 401 dapat memanggil `onActAsEnded` dan masuk ke alur refresh/retry.
  fix: Deteksi Authorization secara case-insensitive untuk semua bentuk `HeadersInit`, dan pastikan header eksplisit tetap menjadi header yang dikirim. Tambahkan tes untuk nama header huruf kecil.

Coverage: Membaca seluruh delta r3, disposisi r2, tes untuk end manual, expiry, 401, logout, dan nama tes guard. Memeriksa `api.ts`, layanan dan hook act-as, auth bridge, serta middleware, route, controller, dan service act-as di server. Memeriksa perubahan Session behavior di `ui.md`.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan terbatas pada delta r3; tidak meninjau ulang bagian branch di luar delta selain konteks server yang diminta.
## Dispositions

- F1 (medium, FS08): accepted. Today the only caller (the act-as end call) passes `Authorization` exactly, so no request misbehaves now. The transport serves the whole web app, so the check must hold for every `HeadersInit` form: detect the header case-insensitively through `new Headers(init)`, and keep the explicit header as the one sent. Test with a lowercase name and with a `Headers` object.

Candidate lessons: none. A narrow check in new transport code, found by review.
