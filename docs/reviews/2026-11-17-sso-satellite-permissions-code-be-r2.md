# SSO satellite permissions — CODE review be r2

- Reviewed commit: 53ef82236
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, read-only
- Scope: delta 9be009a95..53ef82236

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Perbaikan F1 memindahkan pembacaan akun dan role ke transaksi setelah lock akun dan pemeriksaan family yang masih aktif. [Likely] Tes race belum menjamin secara deterministik bahwa implementasi lama gagal.

Findings:
- id: F3
  severity: medium
  rule: T07
  path: apps/api/src/test/oidc/role-edit-exchange.race.test.ts:88
  evidence: Tes hanya menunggu `Bun.sleep(STEP_MS)` sebelum edit role. Tidak ada sinkronisasi yang memastikan pertukaran sudah mencapai pembacaan akun. Pada implementasi lama, penjadwalan yang menunda pertukaran sampai edit selesai dapat membuatnya membaca role baru dan lolos dari tes.
  fix: Tambahkan sinkronisasi deterministik yang membuktikan pertukaran sudah melewati pembacaan akun lama sebelum edit role commit.

Coverage: Delta lengkap: `token.service.ts`, `role-edit-exchange.race.test.ts`, dan bukti security review. Saya memeriksa urutan transaksi terhadap role edit, refresh, logout, serta lock helper; pemeriksaan family aktif; default `created_at` di `SsoSession`; worker end-session; dan bagian BR13/BR21 serta AC27 di docs dan plan. F2 tetap di luar track sesuai instruksi.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya menilai perilaku kontra-faktual tes dari kode; saya tidak memverifikasinya lewat eksekusi.
## Dispositions

- F1 (r1): fixed and confirmed by the reviewer.
- F3 (medium): accepted. The race test waits on a timer. Fix dispatch: a held account-session lock, a wait on the blocked backend, and a recorded counterfactual run on the old order.
