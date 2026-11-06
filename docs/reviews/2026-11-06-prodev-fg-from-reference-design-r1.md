# Prodev FG from reference — DESIGN review r1

Date: 2026-11-06
Stage: DESIGN
Reviewed commit: 2369aa20 (branch `feature/prodev-fg-from-reference`, base `7c809e71`)
Author: Claude Code (claude-opus-5-5)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only` (user choice)

## Reply (verbatim)

```text
Verdict: REVISE  
Summary: [Certain] Desain belum menentukan cara memetakan FG adopsi yang tidak cocok dengan role referensi, dan grup yang memenuhi syarat dapat melampaui batas 20 anggota. Desain juga melewatkan pemanggil helper slug yang sudah ada dan belum menetapkan penanganan kegagalan enqueue.

Findings:
- id: F1
  severity: medium
  rule: D10, S22
  path: docs/modules/prodev/README.md:192
  evidence: BR25 mengizinkan adopsi grup dengan anggota berapa pun dan mewajibkan semua FG menjadi anggota Projection. Kontrak membatasi `members` hingga 20 (`packages/shared/src/prodev/projection.schema.ts:37-39`). Grup valid berisi 21 FG tidak dapat diadopsi tanpa melanggar salah satu aturan.
  fix: Batasi kelayakan adopsi dan tampilkan alasannya untuk grup di atas 20 FG, atau tetapkan batas baru beserta kontrol biaya dan validasi kontraknya.

- id: F2
  severity: medium
  rule: BR1, BR2
  path: docs/modules/prodev/README.md:168
  evidence: BR1 menyebut pengguna memilih FG referensi untuk FG adopsi yang tidak punya baris role cocok. Namun wireframe hanya menampilkan FG adopsi sebagai read-only (`docs/modules/prodev/ui.md:54`), dan API tidak menjelaskan pemetaan itu (`docs/modules/prodev/api.md:17`). Tanpa pemetaan, sistem tidak tahu sales dan BOM referensi yang dipakai.
  fix: Tetapkan kontrol pemilihan referensi untuk FG adopsi yang tidak cocok, bentuk request dan response-nya, serta kriteria uji untuk kasus tersebut.

- id: F3
  severity: medium
  rule: A02, A08
  path: docs/modules/prodev/README.md:120
  evidence: Desain mengusulkan memindahkan `generateUniqueFGSlug`, tetapi inventaris perubahan hanya menyebut create, builder, dan delete (`docs/modules/prodev/api.md:66`). Helper itu juga dipakai oleh bulk import (`apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts:124`).
  fix: Catat bulk import sebagai pemanggil terdampak dan sertakan perubahan import saat helper dipindahkan.

- id: F4
  severity: medium
  rule: D09
  path: docs/modules/prodev/README.md:110
  evidence: Desain membuat FG untuk setiap baris dan merekomendasikan penggunaan helper slug yang melakukan `findFirst` per kandidat (`apps/api/src/modules/application/inventory/fg/fg.utils.ts:17-25`). Jika dipanggil per FG, Projection dengan 20 anggota menjalankan query slug berulang di dalam pemrosesan baris.
  fix: Tentukan pembuatan slug batch yang memeriksa kandidat sekaligus, atau cara lain yang menghindari query per anggota.

- id: F5
  severity: medium
  rule: J02, C03, A10
  path: docs/modules/prodev/README.md:194
  evidence: BR27 menyatakan kegagalan antrean tidak membatalkan save, tetapi tidak menentukan penanganan kegagalan enqueue. `enqueueFGSheetSync` menunggu `queue.add` dan dapat melempar error (`apps/api/src/modules/application/inventory/fg/sheet/sheet.queue.ts:16-25`). Jika dipanggil setelah transaksi commit, enqueue gagal setelah data tersimpan; retry dapat menerima konflik. J02 meminta jalur pemulihan untuk mirror best-effort.
  fix: Tetapkan penanganan error setelah commit, pencatatan kegagalan enqueue, dan jalur pemulihan yang dapat dioperasikan.

- id: F6
  severity: medium
  rule: -
  path: docs/modules/prodev/README.md:200
  evidence: AC1 masih menyatakan Projection menyimpan tiga FG `NEW_LAUNCHING` yang sudah ada. Keputusan perubahan menyatakan pengguna tidak lagi memilih FG yang sudah ada satu per satu (`README.md:16-18`); AC17 sudah ditandai superseded, tetapi AC1 belum.
  fix: Perbarui AC1 agar menguji pembuatan FG dari referensi atau adopsi grup, lalu tandai kriteria lama yang tidak berlaku.

- id: F7
  severity: low
  rule: -
  path: docs/modules/prodev/flow.md:18
  evidence: Transisi perubahan berstatus `implemented; change planned`, sedangkan wireframe menyebut perubahan masih `planned` (`docs/modules/prodev/ui.md:38`). Status serupa muncul pada endpoint create, update, dan delete (`docs/modules/prodev/api.md:14-16`).
  fix: Gunakan status yang membedakan perilaku dasar yang sudah diterapkan dari perubahan yang masih dirancang.

Coverage:

- Berkas dan cakupan: seluruh diff 352 baris; `README.md`, `data.md`, `flow.md`, `api.md`, dan `ui.md`; kode opsi, proyeksi, builder FG, grouping, soft delete, antrean sheet, Prisma, kontrak Prodev, modal frontend; katalog backend, katalog frontend, dan aturan UI terkait.
- Integritas — Idempotency: **not found** — perubahan tidak mem-posting stok atau uang; aturan S11 yang ada membatasi key untuk stok, uang, atau dokumen. Create Projection memakai batas unik grup dan kode.
- Integritas — Race conditions: **not found** — desain menyebut lock grup dan FG serta constraint unik. Risiko pemetaan dan batas anggota tercantum sebagai F1–F2; uji runtime tidak dijalankan.
- Integritas — N+1: **found: F4** — helper slug membaca database untuk setiap kandidat.
- A01 Access control / API1 / API5 / API7: **not found** — desain memakai `prodev:manage`; tidak ada scope tenant atau URL pengguna baru yang dirancang.
- A02 Misconfiguration / API8: **not found** — limit body Projection disebut; tidak ada perubahan CORS atau rute debug yang dirancang.
- A03 Supply chain: **n/a** — tidak ada dependensi baru yang dirancang.
- A04 Cryptography: **n/a** — tidak ada perubahan kredensial atau kriptografi.
- A05 Injection: **not found** — desain tidak menetapkan interpolasi SQL, header, atau log.
- A06 Insecure design / API6: **found: F1, F2, F6** — batas kapasitas, pemetaan adopsi, dan AC lama belum konsisten.
- A07 Authentication / API2: **n/a** — tidak ada perubahan autentikasi atau sesi.
- A08 Data integrity: **found: F5** — enqueue setelah commit dapat gagal tanpa perilaku pemulihan yang ditetapkan desain.
- A09 Logging and alerting: **not found** — desain menyebut activity log, tetapi tidak mengatur pencatatan kegagalan enqueue.
- A10 Exceptional conditions: **found: F5** — error enqueue setelah commit belum dipetakan ke respons atau jalur pemulihan.
- API3 Object properties: **not found** — BR23 menyatakan server menetapkan atribut FG; kontrak saat ini memakai `.strict()`.
- API4 Resource consumption: **found: F1, F4** — adopsi tidak selaras dengan batas 20; helper slug berpotensi melakukan query per baris.
- API9 Inventory: **not found** — endpoint baru tercantum di `api.md`; tidak ada rute publik atau integrasi baru yang dirancang.
- API10 Third-party APIs: **n/a** — perubahan tidak merancang konsumsi respons API pihak ketiga.

Limitations: Saya tidak memeriksa database produksi, sehingga klaim gejala dan isi data produksi tidak dapat diverifikasi. Saya tidak menjalankan Git, tes, atau gate sesuai instruksi. Review ini menilai desain dan kode rujukan yang disebutkan; perilaku implementasi perubahan belum dapat diperiksa.```

## Dispositions

| Finding | Decision | Evidence and fix |
|---|---|---|
| F1 (medium) | accepted | `packages/shared/src/prodev/projection.schema.ts:37` caps `members` at 20. BR25 now needs at most 20 group FG, and the adoption list leaves out a larger group with no reason shown in the list; the request returns 400. AC25 covers it. |
| F2 (medium) | accepted | BR1 named a reference pick for an adopted FG without a matching row, but `ui.md` showed it read-only. BR1, `ui.md` step 2, and `api.md` `fg-options` now define the row: an adopted FG without a role match gets its own row with a reference FG select; the member body already carries `reference_fg_slug` (BR2). New AC29. |
| F3 (medium) | accepted | `generateUniqueFGSlug` callers: `inventory/fg/fg.service.ts:239`, `fg/builder/builder.service.ts:82`, `fg/import/bulk/bulk.upsert.ts:124`. Findings, the SOP row, and the `api.md` "Changes in other modules" row now name all three. |
| F4 (medium) | accepted | `fg.utils.ts:17-25` runs one `findFirst` per candidate. All new FG of one save share one name, so one save can try many candidates. BR23 now needs one slug read for the whole save (all slugs that start with the base), then free slugs in memory (D09). |
| F5 (medium) | accepted | `sheet.queue.ts:16-25` awaits `queue.add`, and the builder calls it with `void` (`builder.service.ts:253`). BR27 now catches and logs the enqueue error per FG (winston), never fails the response, and names the recovery: the existing FG sheet resync-all (`inventory/fg/sheet/sheet.service.ts:159`). |
| F6 (medium) | accepted | AC1 now tests a save with new FG from the reference and the copied sales. |
| F7 (low) | rejected | Rows of a changed implemented behavior say `implemented; change planned (2026-11-06)`: the base and the change stay apart. The two `ui.md` wireframes are wholly new, so `planned` is correct. No edit. |

User decision during the round (2026-11-06): every FG of an adopted group is a member (BR25); the ASSUMPTION is closed.
