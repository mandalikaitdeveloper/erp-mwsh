# Code review r1 — stock condition, whole branch

- Reviewed commit: `0f75b547` (diff `787097ed..0f75b547`)
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0

```text
Verdict: REVISE
Ringkasan: [Certain] Ada dua temuan medium pada invalidasi cache import dan prosedur recovery migration. Perbaikan F19 kini memeriksa payload komponen produksi.

Findings:

- id: F1
  severity: medium
  path: apps/web/src/features/inventory/fg/stock/import/use.import.ts:56
  evidence: Jalur selesai import hanya menginvalidasi `inventory.fg.stock` dan recipe BOM. Jalur RM pada `inventory/rm/stock/import/use.import.ts:56` memiliki pola sama. Keduanya melewatkan `inventory.{fg,rm}.stock.summary`, yang memakai `staleTime: 30_000`. Skenario: cache summary GOOD 10, import CONDITION menetapkan GOOD 20, lalu kembali sebelum 30 detik. Summary tetap menampilkan 10. Import FG juga melewatkan cache outlet dan forecast FG. Kontrak §13 mewajibkan invalidasi consumer stok. Ini merupakan jalur import, berbeda dari temuan adjustment F13 yang sudah ditutup.
  fix: Hubungkan penyelesaian import dengan helper invalidasi stok yang lengkap. Pertahankan invalidasi recipe BOM. Tambahkan test menggunakan query key factory aktual.

- id: F2
  severity: medium
  path: docs/superpowers/reviews/2026-10-16-stock-condition-cutover.md:119
  evidence: Recovery hanya menjalankan `pg_restore --clean --if-exists` ke database yang sama. Opsi tersebut menghapus objek yang akan dipulihkan dari archive, bukan seluruh objek tambahan. [Dokumentasi PostgreSQL](https://www.postgresql.org/docs/18/app-pgrestore.html) menjelaskan batas ini. Jika migration gagal setelah membuat enum baru, enum tersebut tidak terdapat dalam backup dan dapat tertinggal. Percobaan deploy berikutnya gagal pada `CREATE TYPE`. Bukti S01 pada baris 124 justru menggunakan `DROP SCHEMA` sebelum restore. Prosedur tertulis tidak sama dengan prosedur yang terbukti.
  fix: Dokumentasikan recovery ke database atau schema kosong dengan target yang tervalidasi. Gunakan penghentian pada error restore. Periksa objek sisa dan metadata migration sebelum menentukan langkah `migrate resolve`. Minta builder membuktikan prosedur tersebut pada target disposable.

Coverage: Memeriksa spec, kontrak §2–§6/§12/§13, plan termasuk A1, disposisi review track, ledger, security evidence, verification, cutover, dan UIT. Pemeriksaan kode mencakup migration, ledger, reject/attachment, dokumen kondisi, stok RM/FG/outlet, forecast, import, Warehouse, PO, serta kontrak shared terkait. Memeriksa transport, query key, invalidasi, permission, dan komponen reject/adjust beserta test terkait. Memeriksa perubahan integrasi `632fb21d..0f75b547`, termasuk pengganti test F19. Menelusuri cakupan ST-01–ST-15 melalui kode dan evidence yang dibuka; pencarian marker bridge tidak menemukan sisa pada scope produksi yang diperiksa.

Limitations: Tidak mengubah file atau menjalankan test maupun gate. Tidak melakukan verifikasi browser independen atau inspeksi setiap screenshot. Hasil runtime merupakan evidence builder. Data produksi, isi aktual issue #131, dan CI commit PR tidak diverifikasi; gate komposisi saldo lama dan saldo negatif produksi masih terbuka.
```

## Disposition (coordinator)

- F1 (medium) — Accepted. Verified: `fg/stock/import/use.import.ts:56` and `rm/stock/import/use.import.ts:57` invalidate only the list key and recipe BOM; `invalidateAllFGStockCaches` already exists in `use.reject.ts:26`.
- F2 (medium) — Accepted. Verified: the cutover recovery uses `pg_restore --clean --if-exists` into the same database, while the documented S01 proof used `DROP SCHEMA` first; the migration is not one transaction. Fix: rewrite and prove the procedure on a disposable database.
