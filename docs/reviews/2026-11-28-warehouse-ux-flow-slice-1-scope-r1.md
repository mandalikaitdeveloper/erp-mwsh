# DESIGN+PLAN delta review r1 — ux-flow scope change (Outlet editor)

- Reviewed commit: 6ad55ece4 (delta `git diff ea40f3bc3..6ad55ece4`)
- Reviewer: codex:gpt-6-luna high (Orca worker `ctx_1922630cb48b`, review worktree detached, `git status` empty)

## Reply (verbatim, msg_f8e3cdba6e17)

Verdict: REVISE
Summary: [Certain] Commit cocok dengan target, tetapi delta belum konsisten pada dua requirement presentasi dan spesifikasi endpoint. Saya menemukan dua temuan medium berbasis baris pada dokumen delta; tidak ada file yang diubah.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/warehouse/ux-flow/api.md:33
  evidence: Request endpoint hanya mencantumkan outlet_slugs, padahal schema/flow/UI memperkenalkan primary_outlet_slugs untuk BR25. Klien dan verifier API tidak dapat mengetahui field prioritas utama dari kontrak endpoint; aturan subset/422 hanya dijelaskan di bagian bawah.
  fix: Cantumkan primary_outlet_slugs opsional pada baris endpoint dan error 422 beserta aturan subsetnya.
- id: F2
  severity: medium
  rule: -
  path: docs/modules/warehouse/ux-flow/ui.md:226
  evidence: BR24 mensyaratkan nama setiap gudang pada Outlet detail dan dialog Ubah Outlet tertaut ke Detail Gudang untuk pemegang warehouse:read, serta satu baris petunjuk. Baris dialog hanya menyebut warehouse_name dan baris petunjuk; AC32 menguji Outlet detail saja.
  fix: Tambahkan tautan bersyarat warehouse:read dan baris petunjuk ke spesifikasi dialog, lalu tambahkan AC yang menguji dialog tersebut.

Coverage: Membaca diff lengkap bertahap, memeriksa commit SHA, shared schema, route, service, form dan detail FE; memeriksa task T23–T28, order dependency, kepemilikan, lock order, AC30–AC33 dan konsistensi UI/API.
Limitations: Potongan kode pada HEAD memang versi sebelum implementasi perubahan; verifikasi hanya menentukan callers yang ada saat ini, bukan hasil implementasi T23–T28. Tidak menjalankan tes karena review dokumentasi delta.

## Dispositions

- F1 (medium): accepted. The `PUT /:slug/outlet-supplies` row in api.md now names `primary_outlet_slugs` and the 422 subset rule.
- F2 (medium): accepted. ui.md "Ubah Outlet" supplier part names the link with `warehouse:read` and the muted line; AC32 adds the dialog case and the text case; plan T26 Verification follows.
