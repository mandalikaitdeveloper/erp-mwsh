# DESIGN review s5, round 3 (delta)

Reviewed commit: 180bee3074fdeae161ecf851e02f747402de494d · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Ringkasan `resolveAuthToken` masih keliru tentang pemeriksaan akun di server dan kondisi yang menghasilkan `null`. Panduan footer sudah menetapkan label dan susunan vertikal bawaan, tetapi urutan horizontalnya masih terlalu umum.

Findings:

- id: F1
  severity: medium
  rule: FS02
  path: `.agents/skills/frontend-auth/references/files.md:73`
  evidence: `apps/web/src/features/auth/auth.guard.ts:42–55` menjalankan `assertRefreshForOwnAccount` hanya di browser sebelum menyimpan token. Server langsung mengembalikan `tokens.accessToken`. Baris 56–61 juga mengembalikan `null` saat refresh gagal dengan 503 meski sesi masih valid.
  fix: Jelaskan bahwa browser memeriksa akun sebelum menyimpan token dan membaca `effectiveTokenAtom`. Sebutkan bahwa server mengembalikan token refresh tanpa menyimpannya. Jelaskan bahwa 429 dilempar dan kegagalan refresh lain dapat menghasilkan `null`.

- id: F2
  severity: low
  rule: "-"
  path: `.agents/skills/frontend-design/references/actions-and-messages.md:21`
  evidence: Urutan horizontal masih berlaku untuk semua footer dalam teks panduan. `apps/web/src/features/purchase/po/components/po-filter-dialog.tsx:128–152` menempatkan `Reset Semua` di kiri, lalu `Batal` dan `Terapkan`. `ConfirmDialog` mengikuti urutan standar `Batal` lalu aksi utama.
  fix: Nyatakan urutan horizontal sebagai pola bawaan dialog konfirmasi dan formulir. Gunakan `ConfirmDialog` sebagai contoh dan tunjukkan footer filter dengan tombol reset terpisah sebagai pengecualian.

Coverage: Delta s5 pada `180bee3074fdeae161ecf851e02f747402de494d`, keputusan F10, serta disposisi ronde 1 dan 2. Pemeriksaan sumber mencakup guard, bridge, refresh lock, store, layanan auth frontend dan backend, route login, `DialogFooter`, `ConfirmDialog`, formulir jenis biaya, dan dialog filter PO. Pencarian silang mencakup `.agents`, `AGENTS.md`, `docs/conventions`, dan `docs/ai-development-flow.md`.

Limitations: Pemeriksaan statis terbatas pada delta s5 dan sumber pendukung. Tes dan gate tidak dijalankan sesuai instruksi. `team:whoami` tidak dijalankan karena memanggil `git fetch`, yang dapat menulis ke repositori.
## Dispositions

F1 (medium): accepted — `frontend-auth/references/files.md` `resolveAuthToken` section cut to a short rule plus pointer: browser checks the account (`assertRefreshForOwnAccount`) then stores; server returns the refreshed access token and stores nothing; 429 throws; other failures can return null.
F2 (low): accepted — `frontend-design/references/actions-and-messages.md`: the order is the default for confirm and form dialogs (`ConfirmDialog`); the filter dialog reset button ("Reset Semua", `po-filter-dialog.tsx`) is the named exception.
