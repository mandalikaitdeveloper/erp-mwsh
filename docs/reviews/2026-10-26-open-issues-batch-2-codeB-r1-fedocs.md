# CODE review §B r1 slice fedocs — open issues batch 2 Part B

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5). Reviewed commit: `0c90807f`. Diff: `git diff c5f2818a..0c90807f`, slice list in the prompt.

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Kontrol PO mengikuti `viewer_can_decide` dan key approval. Editor RBAC melewati prerequisite saat admin memakai level scope atau pilih semua.

Findings:
- id: F1
  severity: medium
  rule: BR3, FQ01
  path: apps/web/src/features/rbac/role/use.permission-editor.ts:76
  evidence: `setScopeLevel` memanggil `applyScopeLevel` langsung; `toggleScope` juga memanggil helper lama di baris 73. Skenario: pilih “Kelola” untuk scope PO Local; `purchase:po:local:write` terpilih tanpa prerequisite eksternal seperti `supplier:read` dan `warehouse:read`, tanpa notice. Backend hanya memvalidasi delegation sebelum menyimpan daftar penuh (`role.service.ts:145-147`), bukan kelengkapan prerequisite.
  fix: Terapkan prerequisite pada semua aksi yang menambah key, kumpulkan key yang ditambahkan untuk notice, lalu tambahkan tes hook/UI untuk level scope dan pilih semua.

Coverage: Cek instruksi repo, konteks produk, docs modul purchase/RBAC, §B dan ledger, seluruh diff slice, checklist frontend/backend/auth/security, serta bukti security. Integrity: idempotency — n/a, tidak ada mutasi baru yang butuh key; race — n/a untuk perubahan UI ini; N+1 — tidak ada panggilan API baru. OWASP: A01/API1/API5/API7 diperiksa pada flag PO dan batas backend; tenant n/a (S09). A02/API8, A03, A04, A05, A06/API6, A07/API2, A08, A09, A10, API3, API4, API9, API10 diperiksa; tidak ada perubahan terkait pada slice.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Hasil yang dilaporkan author tidak diverifikasi ulang.

## Dispositions

- F1 (medium, BR3/FQ01): accepted. `setScopeLevel` and `toggleScope` now pass their result through `withPrerequisites`, which adds the prerequisites of every key the bulk change added and reports them in `autoAdded`. Hook test `a level and select-all add the prerequisites…` failed first, then passes; two helper tests cover the bulk walk. `test:logic src/test/rbac` 115 pass, `test:ui src/test/rbac` 13 pass, web typecheck exit 0.
