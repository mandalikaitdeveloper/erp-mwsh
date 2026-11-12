# FG paired RM link — CODE review fe r1

- Reviewed commit: d82b1946 (base 64eee061, apps/web only)
- Reviewer: Codex CLI 0.167.0, gpt-6-luna, effort medium, `codex exec -s read-only`, one slice (20 files)
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium. Ada satu temuan low: judul konfirmasi setelah memilih RM menampilkan slug, bukan nama RM.

Findings:
- id: F1
  severity: low
  rule: DS-W04
  path: apps/web/src/features/inventory/fg/components/form/paired-rm-section.tsx:124
  evidence: Setelah pemilihan lewat `RmPicker`, state menyimpan `name: pickedSlug`. Judul konfirmasi lalu menampilkan nilai itu. Ini tidak memenuhi `ui.md` yang meminta teks konfirmasi menyebut nama RM.
  fix: Simpan nama RM yang dipilih dari `RmPicker` bersama slug, lalu gunakan nama itu pada judul konfirmasi.

Coverage: File dan persyaratan yang diperiksa: diff frontend; komponen Edit FG dan Edit RM, RM Pasangan, RmPicker, service, hooks, cache invalidation, penangan error, dialog konfirmasi, serta tes yang tercantum dalam cakupan review. Saya juga memeriksa pemanggil `RmPicker` dan `handleApiFormError`, dokumentasi modul, bagian T8–T10 dan ledger plan, serta UI states dan permission keys terhadap kontrak backend.

### Coverage (owasp.md)
- Idempotency: n/a — pairing adalah mutasi master data; `ConfirmDialog` menonaktifkan konfirmasi saat pending, dan backend menolak permintaan ulang.
- Race conditions: not found — pemeriksaan mencakup submit berulang, dua tab, `isPending`, dan penanganan konflik dari backend.
- N+1: not found — satu proposal memakai `take: 1`; picker memakai halaman `take: 50`; tes service memeriksa pemanggilan API.
- A01 Access control / API1 / API5 / API7: not found — UI memasang `inventory:fg:write`, `inventory:rm:write`, `forecast:recipe:write`, dan `inventory:rm:read` sesuai aksi; backend tetap otoritatif. Tidak ada redirect atau URL dari pengguna. Isolasi tenant n/a (S09).
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi, header, atau route.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan autentikasi atau secret.
- A05 Injection: not found — tidak ada HTML mentah; teks RM dirender melalui React; tidak ada SQL atau header di frontend.
- A06 Insecure design / API6: not found — state proposal, alasan ketidaklayakan, picker, dan pembuatan RM mengikuti aturan modul; tidak ada alur bisnis baru yang tidak dibatasi.
- A07 Authentication / API2: n/a — tidak ada perubahan login, token, atau sesi.
- A08 Data integrity: not found — mutasi menggunakan endpoint backend; keberhasilan menginvalidasi cache FG, RM, dan recipe.
- A09 Logging and alerting: n/a — frontend tidak menambahkan logging atau alerting.
- A10 Exceptional conditions: not found — error API ditampilkan melalui field, alert, atau pesan server; tidak ada stack trace yang dirender.
- API3 Object properties: not found — request memakai DTO shared; tidak ada owner, status, atau harga yang dikirim lewat kontrol baru.
- API4 Resource consumption: not found — proposal dibatasi satu baris; pencarian picker memakai halaman 50; kode FG di atas 50 karakter tidak memicu proposal.
- API9 Inventory: n/a — tidak ada route publik atau dokumentasi API inventory yang diubah frontend.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga.

Limitations: Tidak menjalankan tes, gate, atau git sesuai instruksi. T11 dokumentasi belum dibangun; verifikasi visual browser belum tersedia dalam ledger.
## Dispositions

- F1 (low, DS-W04): accepted. `RmPicker` `onChange` now passes the picked RM as a second argument (form callers read only the first); the section keeps `{ slug, name }` and the confirm title names the RM. Test first: `paired-rm-section.test.tsx` "a picked RM is confirmed by its name" failed, then passed; `rm-picker.test.tsx` asserts the second argument and the `paired` filter. `test:ui` of every RmPicker caller area: 709 tests, 1 failure (the old one-argument assert) fixed in the same commit; `typecheck` 0. Fix commit: c36a1d73. No lesson: the security review had flagged it as info.
