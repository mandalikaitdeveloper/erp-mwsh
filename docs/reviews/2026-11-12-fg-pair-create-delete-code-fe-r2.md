# FG pair at create and delete option — CODE review fe r2 (scope-limited fix check)

- Reviewed commit: 04e19878 (fix diff 141436e2..04e19878)
- Reviewer: Codex CLI 0.167.0, gpt-6-luna, effort medium, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Perubahan menutup tipe `fgService.update`, tetapi tipe mutation tetap menerima `paired_rm`. Field itu masih dapat diteruskan ke PATCH.

Findings:
- id: F1
  severity: low
  rule: PC3
  path: apps/web/src/features/inventory/fg/use.fg.ts:95
  evidence: Tipe `body` mutation masih `Partial<Omit<RequestFGDTO, "forecast_group">>`. `mutationFn` meneruskan `body` ke `fgService.update`; field ekstra tetap bisa ikut terkirim melalui `json: body` di `fg.service.ts:54`.
  fix: Keluarkan `paired_rm` dari tipe `body` mutation, selaraskan dengan tipe `fgService.update`.

Coverage: Saya membaca temuan F1, diff perbaikan, tipe service, tipe mutation, implementasi mutation, dan pencarian pemanggil `update` di folder FG. Form edit memanggil mutation tanpa menghapus field dari body.
Limitations: Saya tidak menjalankan tes, gate, Git, atau pemeriksaan browser, sesuai instruksi.## Dispositions

- F1 (low, PC3): confirmed. `use.fg.ts:95` mutation type still allowed `paired_rm`. Fixed in 7fb6193f; the edit body also drops `paired_rm` at runtime (`edit.tsx`).
