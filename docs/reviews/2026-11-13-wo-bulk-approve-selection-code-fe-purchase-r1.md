# CODE review r1 — wo-bulk-approve-selection, fe track, slice purchase

Reviewed commit: 65bb41a6
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort high, `codex exec -s read-only` (fresh session)
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Ada satu pelanggaran aturan konfirmasi pada dialog persetujuan massal. Perilaku selection, pengecekan versi, dan jalur cetak yang ditinjau tidak menunjukkan temuan lain.

Findings:
- id: F1
  severity: medium
  rule: FU10, DS-W04
  path: apps/web/src/features/purchase/po/candidates/components/bulk-approve-dialog.tsx:61-65
  evidence: Judul berbunyi “Konfirmasi persetujuan Work Order” dan deskripsi “Konfirmasi persetujuan 2 WO kategori Lokal.” Keduanya tidak mengajukan konfirmasi sebagai pertanyaan, seperti diwajibkan DS-W04.
  fix: Ubah judul atau deskripsi menjadi pertanyaan yang menyebut tindakan dan cakupannya, misalnya “Setujui 2 WO kategori Lokal?”

Coverage: Memeriksa instruksi repo, konteks produk, `wo-single-approval/README.md` dan `ui.md`, tugas T1–T4, T6–T8, T10, catatan N1–N7, security evidence, UIT, aturan frontend, desain, kebijakan testing, serta kode Purchase Draft, dialog, hook, helper selection, kolom, dan print host. `owasp.md`: Idempotency—bulk tidak memakai `idempotency_key`; ref mencegah submit ganda pada UI, sedangkan server memeriksa status dan versi per baris. Race conditions—dialog memeriksa ulang baris terkonfirmasi terhadap selection aktif; refetch yang mengubah versi atau eligibility menonaktifkan submit. N+1—konfirmasi mengirim satu bulk call maksimal 100 WO; tidak ada panggilan API per baris. Pemeriksaan exact-call assertion hanya berdasarkan bukti verifikasi yang diberikan author.

Limitations: Saya tidak menjalankan test atau gate sesuai instruksi. UIT browser U-13–U-19 belum dijalankan dan menunggu persetujuan user; hasil test dan security scan hanya berdasarkan bukti author.
## Dispositions

- F1 accepted. The description now asks "Setujui n WO kategori <kategori>?" (DS-W04); `ui.md` wireframe updated; `bulk-approve-dialog.test.tsx` asserted the question first (RED 1 fail) → GREEN; candidate components and the Recommendation flow test 111 pass. Lesson L161.
