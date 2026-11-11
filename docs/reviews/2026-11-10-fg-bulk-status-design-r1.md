# Bulk FG status design review, round 1

Reviewed commit `77c21497d4dff9c48dca2b73cc2f676c39a0c900`

Reviewer Claude Code 2.1.310, Opus, high effort.

Verdict: REVISE
Summary: Aturan all-or-nothing aman untuk integritas data. Rancangannya juga cocok dengan protokol lock Prodev BR19 [Certain]. Ada dua celah medium. Pertama, respons gagal tidak menyebut FG mana yang memblokir, jadi pengguna bisa terjebak dengan slug yang tidak terlihat. Kedua, satu selection bar akan memakai dua cakupan pilihan yang berbeda. Selain itu ada beberapa celah low: dokumentasi caller, ID aturan, dan log aktivitas.

Findings:
- id: F1
  severity: medium
  rule: B3/B4 (README), FD03, A06
  path: docs/modules/inventory/fg/api.md:9, docs/modules/inventory/fg/ui.md:37, apps/web/src/features/inventory/fg/components/index.tsx:253
  evidence: Tolakan all-or-nothing hanya mengembalikan "404 for missing or trashed selections" atau "409 `PRODEV_OPEN_MEMBER`". Respons itu tidak membawa daftar slug atau kode FG yang memblokir. Selection dikunci per slug (`getRowId={(row) => row.slug}`) dan tidak dibersihkan saat data berubah (`use-table-report-selection.ts:15`). Skenarionya begini. Pengguna memilih 30 FG di 3 halaman, lalu menekan "Hapus" pada salah satunya lewat aksi baris (`columns.tsx:389`). Slug itu masuk Trash tetapi tetap ada di selection, karena filter tidak berubah. Saat "Ubah Status" ditekan, seluruh batch kembali 404. FG itu tidak tampil lagi di daftar aktif, jadi pengguna tidak bisa melepas centangnya. Satu-satunya jalan keluar adalah "Batal pilih", yang menghapus ke-30 pilihan. Untuk 409, pengguna harus mencari sendiri anggota Projection di antara sampai 500 pilihan. Preseden lain: BR12 import FG "names it with its reason" (`docs/modules/prodev/README.md:185`).
  fix: Tambahkan `details` berisi slug/kode yang memblokir dan alasannya (missing/trash atau Prodev) pada 404 dan 409, dengan batas jumlah entri. Di ui.md, tampilkan kode FG tersebut. Pertimbangkan aksi "Hapus dari pilihan" untuk slug yang memblokir. Tambahkan AC yang bisa diuji: "Batch ditolak → pesan menyebut kode FG penyebab, dan selection lain tetap."

- id: F2
  severity: medium
  rule: FD04, coding guideline 1 (requirement dua tafsir)
  path: apps/web/src/features/inventory/fg/components/index.tsx:78, :201, :211; docs/modules/inventory/fg/README.md:27, :33
  evidence: `selectedSlugs = data.filter((row) => selection.selectedIds.includes(row.slug))`, sehingga "Tandai Others" dan "Batal Others" hanya mengirim slug di halaman yang sedang tampil. B1 mengirim seluruh pilihan lintas halaman. README:27 menyatakan "Others actions … retain their contracts". Akibatnya badge yang sama ("25 terpilih", `index.tsx:191`) berarti 25 FG untuk "Ubah Status" tetapi mungkin hanya 10 FG untuk "Tandai Others" di bar yang sama. Codebase findings juga tidak mencatat bahwa Others hanya mencakup halaman aktif. Others juga diam-diam melewati FG di Trash (`fg.service.ts:445`), sedangkan B3 menolak seluruh batch. Dua aksi bulk di satu bar punya semantik berbeda tanpa keputusan tertulis.
  fix: Tambahkan finding "Exists" untuk `index.tsx:78`. Catat perbedaan cakupan dan perlakuan Trash sebagai keputusan di SOP decisions atau Open questions. Lalu minta user memilih: (a) samakan Others ke selection penuh (perlu scope tambahan), atau (b) biarkan berbeda dan beri label yang jelas di UI.

- id: F3
  severity: low
  rule: S02, A09
  path: docs/modules/inventory/fg/api.md:11; apps/api/src/modules/application/inventory/fg/fg.controller.ts:66
  evidence: Aksi baris mencatat `Changed FG ${slug} status to ${status}`. Desain bulk hanya mencatat "target status and changed count". Setelah bulk, tidak bisa dilacak FG mana yang statusnya diubah aktor tersebut, padahal satu aksi bisa mengubah sampai 500 FG. Others punya pola yang sama (`fg.controller.ts:74`), jadi ini konsisten dengan preseden tetapi tetap mengurangi jejak dibanding aksi baris.
  fix: Catat slug atau kode yang benar-benar berubah, sebagai metadata atau daftar terpotong dengan jumlah total. Jika tetap hanya jumlah, tulis alasannya di SOP decisions.

- id: F4
  severity: low
  rule: discovery.md §5 (affected caller), D12
  path: apps/api/src/modules/integration/catalog/fg/fg.service.ts:7-8; apps/api/prisma/schema.prisma:392
  evidence: Katalog FG Integration API v1 mengekspos `status` dan `updated_at` untuk incremental sync. SOP decision "Update changed rows in one statement" tidak mewajibkan `updated_at` ikut naik. Prisma `updateMany` mengisi `@updatedAt`, tetapi `UPDATE` lewat `$queryRaw`/`$executeRaw` tidak. Dalam kasus itu, client POS tidak akan menerima perubahan status lewat incremental sync. Caller ini tidak ada di Codebase findings.
  fix: Tambahkan finding "Affected" untuk katalog integrasi. Wajibkan `tx.finishGood.updateMany` (atau `updated_at = now()` secara eksplisit), dengan test yang memastikan `updated_at` berubah hanya pada FG yang berubah.

- id: F5
  severity: low
  rule: S01, S05, J01, J02, C01
  path: docs/modules/inventory/fg/README.md:65, :68
  evidence: S05 adalah aturan scope baris/IDOR, bukan aturan pemakaian ulang permission. Keputusan "Reuse FG write permission" adalah S01. J02 mengatur enqueue job setelah commit. Keputusan "Run the bounded write in the request" seharusnya merujuk J01/C01 (tidak ada pekerjaan berat di API). Tabel SOP juga tidak mencatat S11/T08 (n/a, karena status master data bukan stok, uang, atau dokumen, dan replay aman lewat B5), S02 (log aktivitas), dan T07 (tes paralel untuk perubahan status).
  fix: Ganti S05 dengan S01, dan J02 dengan J01/C01. Tambahkan baris S11 (n/a beserta alasannya), S02, dan T07.

- id: F6
  severity: low
  rule: FU07, coding guideline 3 (DRY)
  path: apps/web/src/features/inventory/fg/use.fg.ts:94; apps/web/src/features/inventory/fg/components/table/columns.tsx:95
  evidence: Saat ini ada dua peta label status (`STATUS_LABEL` dan `STATUS_META.label`). Dialog bulk akan menjadi pemakai ketiga. Belum ada `fg.labels.ts`. Finding "Share the status labels" tidak menyebut tempatnya. Rujukan `columns.tsx:94` meleset satu baris, karena deklarasinya ada di :95.
  fix: Di ui.md atau README, tetapkan `features/inventory/fg/fg.labels.ts` bertipe `Record<FGStatusEnumDTO, string>` sebagai satu sumber label. Perbaiki rujukan baris.

- id: F7
  severity: low
  rule: writing standard, Open decisions
  path: docs/modules/inventory/fg/README.md:72
  evidence: "Confirm this behavior with the module design." Dokumen ini sendiri adalah module design, jadi kalimatnya melingkar. B3 dan B4 sudah ditulis sebagai aturan, sementara Open questions masih menyebutnya ASSUMPTION.
  fix: Ubah menjadi pertanyaan untuk user: "All-or-nothing (B3, B4) or skip-and-report like Others?" Setelah approval, catat jawabannya sebagai user decision bertanggal.

Coverage: AGENTS.md, CLAUDE.md, dan .claude/CLAUDE.md (dimuat di konteks sesi). docs/product-context.md:1-150. Seluruh isi README.md, data.md, flow.md, api.md, dan ui.md di docs/modules/inventory/fg/. Baris inventory di docs/modules/README.md:22. Prodev BR12 dan BR19 (docs/modules/prodev/README.md:185-192). Kode: fg.route.ts (urutan route; `/bulk/status` dua segmen tidak bentrok dengan `/:slug`), fg.service.ts:435-560 (`setForecastEligibility`, `changeStatus`, `softDelete`), fg.controller.ts (`logActivity`), sheet.utils.ts (status tidak di-mirror, jadi aksi ini tidak perlu sheet sync), integration catalog fg.service.ts, model FinishGood di schema.prisma (`slug` VarChar(150): 500×~150 B jauh di bawah 512 KiB), prodev-member.shared.ts (`PRODEV_OPEN_MEMBER` ada), use-table-report-selection.ts, table-report-selection.ts, components/index.tsx, use.fg.ts:80-189, dan columns.tsx:88-117. Saya memeriksa setiap rujukan `path:line` di Codebase findings. Semuanya valid, kecuali selisih satu baris di columns.tsx:94. Rule catalog: backend rules.md (A, C, D, H, S, J, T) dan frontend rules.md (FA, FD, FF, FU, FS).

### Coverage (owasp.md)
- Idempotency: n/a. Perubahan status master data bukan posting stok, uang, atau dokumen (S11). Replay aman karena B5 dan AB5. Keputusan ini belum tertulis di SOP decisions (F5).
- Race conditions: not found. Desain mengunci FG `ORDER BY id FOR UPDATE` lalu memeriksa keanggotaan Prodev di transaksi yang sama, sesuai BR19 dan `fg.service.ts:443-449`. FG yang di-trash paralel terdeteksi lewat selisih jumlah setelah lock. AB4 merencanakan tes Projection paralel (T07).
- N+1: not found. Ada satu query lock, satu query batch keanggotaan (`findOpenProdevMemberFgIds`), dan satu `updateMany`. Frontend mengirim satu request untuk seluruh pilihan (FD06). FQ07 dicek di tahap CODE.
- A01 Access control / API1 / API5 / API7: not found. Desain memakai `requirePerm(inventory:fg:write)`, `<Can>` di selection bar, dan route FG list yang sudah ada. FG adalah master data global tanpa scope baris. Tenant: n/a (S09). Tidak ada URL dari pengguna (API7 n/a).
- A02 Misconfiguration / API8: not found. Desain memasang `bodyLimit` 512 KiB dengan 413 (AB6).
- A03 Supply chain: n/a. Tidak ada dependensi baru.
- A04 Cryptography: n/a. Tidak menyentuh secret atau token.
- A05 Injection: not found. Desain memakai pola `Prisma.join` dengan tagged template, seperti `setForecastEligibility`.
- A06 Insecure design / API6: found (F1, F2). Ada abuse cases AB1-AB6. Status adalah pilihan enum pengguna, sama seperti aksi baris, dan aktor diambil dari token (S10).
- A07 Authentication / API2: not found. Desain memakai `authenticate` yang sudah ada. AB1 mencakup 401.
- A08 Data integrity: found (F4, soal `updated_at` untuk consumer integrasi). Log aktivitas ada (S02). Tidak ada job setelah commit, karena status tidak di-mirror ke sheet.
- A09 Logging and alerting: found (F3).
- A10 Exceptional conditions: not found. Desain memakai `NotFoundError` dan `ConflictError` lewat `errorHandler`, dan rollback transaksi saat ditolak.
- API3 Object properties: not found. Field aktor tambahan ditolak 422 (AB2, skema strict). Respons hanya berisi jumlah.
- API4 Resource consumption: not found. Batas 500 slug, body 512 KiB, dan satu transaksi terbatas.
- API9 Inventory: not found. Ini endpoint aplikasi baru, bukan route integrasi publik, jadi `openapi.v1.json` tidak perlu diubah.
- API10 Third-party APIs: n/a. Tidak ada panggilan keluar.

Limitations: Ini review tahap DESIGN, jadi belum ada plan atau kode baru untuk diperiksa. Saya tidak membaca `docs/conventions/discovery.md` §5 secara langsung. Format Codebase findings saya nilai dari contoh di README. Saya tidak memeriksa `findOpenProdevMemberFgIds` baris per baris, hanya pemakaiannya. Sesuai instruksi, saya tidak menjalankan tes atau gate.

## Dispositions

| Finding | Decision |
|---|---|
| F1 | Accept. Return bounded details for unavailable and protected slugs. Let the user remove them and confirm again. |
| F2 | Accept the scope finding. State the coverage in the status dialog. The user limited the request to checked products in Daftar Produk. |
| F3 | Accept. Record the first changed slug and total within the existing log description limit. |
| F4 | Accept. Use Prisma updateMany and verify the updated timestamp on changed rows. |
| F5 | Accept. Correct the cited rules and record the replay, logging, and race decisions. |
| F6 | Accept. Centralize the status labels in a typed FG map. |
| F7 | Accept. Record the batch rejection policy as a design assumption for approval. |
