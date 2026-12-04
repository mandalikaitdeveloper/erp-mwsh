# DESIGN review s5, round 4 (delta)

Reviewed commit: 566dbd661f30dcdb5be30ae22b0f336460cb6b32 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5

## Reviewer reply

Verdict: REVISE
Summary: **[Certain]** Urutan footer dan penanganan refresh yang diminta pada ronde 3 sesuai dengan kode. Delta menambahkan satu aturan `resolveAuthToken` yang cakupannya terlalu luas.

Findings:

- id: F1
  severity: medium
  rule: FS02
  path: `.agents/skills/frontend-auth/references/files.md:72`
  evidence: Kalimat “get a token only through `resolveAuthToken`” berlaku untuk semua pengambilan token. FS02 di `.agents/skills/frontend-dev-flow/references/rules.md:122` membatasi aturan itu pada pemulihan sesi setelah reload. `apps/web/src/features/auth/auth.bridge.ts:19` membaca `effectiveTokenAtom` langsung untuk `apiFetch`. Guard juga langsung mengembalikan token yang sudah ada di browser sebelum pemeriksaan akun, sesuai `apps/web/src/features/auth/auth.guard.ts:31–50`.
  fix: Gunakan aturan singkat “Use `resolveAuthToken` for route session bootstrap.” Awali poin browser dengan “On refresh” dan pertahankan rujukan ke fungsi tersebut.

Coverage: Delta s5 pada `566dbd661`, disposisi ronde 3, dan keputusan F10 pada plan mini. Pemeriksaan sumber mencakup guard, bridge, refresh lock, pemanggil bootstrap, `DialogFooter`, `ConfirmDialog`, formulir jenis biaya, dan dialog filter PO. Pencarian silang mencakup `.agents`, `AGENTS.md`, `docs/conventions`, dan `docs/ai-development-flow.md`.

Limitations: Pemeriksaan statis. Tes dan gate tidak dijalankan sesuai instruksi. `team:whoami` melaporkan bahwa `origin/main` tidak terjangkau.

## Dispositions

F1: accepted — `frontend-auth/references/files.md` rule now reads "use `resolveAuthToken` for the route session bootstrap", and the browser bullet starts with "on refresh" (FS02).
