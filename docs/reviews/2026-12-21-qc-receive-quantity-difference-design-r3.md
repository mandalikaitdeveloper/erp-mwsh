# DESIGN review r3 — qc receive quantity difference

- Reviewed commit: `71032e290` (delta `1d0feb628..71032e290`)
- Reviewer: Codex CLI, model gpt-6.3-astra, effort high, `codex exec -s read-only`
- Author: Claude Code (claude:claude-opus-5-5)

## Reply

Verdict: REVISE
Summary: [Certain] F1, F3, F5, F17, F18, dan F19 telah diperbaiki. F4 masih menyisakan kekurangan pada matriks izin. Perubahan fixture W1 juga membuat AC9 tidak lagi membuktikan pengecualian aktor.

Findings:
- id: F4
  severity: low
  rule: FS01, S05
  path: docs/modules/qc/receive-quantity-difference/ui.md:104
  evidence: [Certain] Matriks hanya mencantumkan `qc:incoming:read` untuk membuka detail. `apps/api/src/modules/application/qc/incoming/incoming.service.ts:194-204` juga mewajibkan izin baca kategori PO. Akun tanpa izin kategori mendapat 403 meskipun lolos pemeriksaan rute.
  fix: Cantumkan `qc:incoming:read` dan izin baca kategori PO untuk membuka detail. Pertahankan persyaratan izin POST secara terpisah.

- id: F20
  severity: medium
  rule: BR5, AC9
  path: docs/modules/qc/receive-quantity-difference/README.md:142-143
  evidence: [Certain] Delta menghapus `purchase:tracking:read` dari W1. AC9 pada baris 155 mengharapkan W1 tidak menerima notifikasi karena merupakan aktor. `apps/api/src/lib/notification.ts:29-36` memeriksa izin penerima dan pengecualian akun secara terpisah. AC9 tetap lulus jika implementasi menghilangkan pengecualian aktor karena W1 sudah gagal memenuhi izin penerima.
  fix: Kembalikan `purchase:tracking:read` pada fixture W1. Pertahankan kedua izin QC dan kedua izin kategori LOCAL. Pastikan W1 memenuhi seluruh syarat penerima sebelum pengecualian aktor berlaku.

Coverage: [Certain] Saya memeriksa seluruh 197 baris delta `1d0feb628..71032e290` dan mencocokkannya dengan diff Git. Saya memeriksa kedua catatan review, tujuh disposisi ronde 2, serta perubahan README.md, api.md, data.md, dan ui.md. Pemeriksaan mencakup BR1, BR3–BR5, BR8–BR9, AC6, AC9, AC21, AC23, AC25–AC28, referensi kuantitas, identitas pengiriman, izin, dan tampilan lonceng. Saya memeriksa sumber terkait pada Prisma, layanan penerimaan, tracking, notifikasi, RBAC, dan formulir frontend.

Limitations: Peninjauan statis terbatas pada delta DESIGN. `flow.md` tidak berubah. Saya tidak membaca ulang seluruh target, menjalankan tes atau gate, maupun mengubah berkas.
## Dispositions

Both findings were checked and accepted. The review cap of 3 is reached; one scope-limited fix round follows
(`orchestrator/references/review-loop.md` step 7).

- F4: accepted. The matrix names `qc:incoming:read` + PO category `read` for the detail (`incoming.service.ts:194-204`).
- F20: accepted. W1 holds `purchase:tracking:read` again, so AC9 proves the actor rule.

Candidate lessons: none. F20 is a one-step slip of the r2 fix; F4 completes r2 F4.
