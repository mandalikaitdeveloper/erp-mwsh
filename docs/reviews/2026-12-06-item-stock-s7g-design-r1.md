# Review DESIGN r1 — item stock S7g

Reviewed SHA: `00bd5b883` · Reviewer: codex:gpt-6-luna effort medium, cli row `codex exec -s read-only` · Author: claude:claude-opus-5-5 (docs) or claude:sonnet workers (code)

Verdict: REVISE  
Summary: [Certain] Desain S7g belum menetapkan hasil untuk file yang semua barisnya QTY 0; jalur execute yang dijelaskan memanggil ledger dengan daftar kosong, yang ditolak. [Certain] CHECK status dokumen juga mengizinkan metadata pembatalan pada dokumen `POSTED`.

Findings:
- id: F1
  severity: medium
  rule: D13
  path: docs/modules/warehouse/item-stock/flow.md:819
  evidence: BR89 menyatakan QTY 0 dilewati, tetapi tidak menentukan hasil file yang hanya berisi baris QTY 0. Langkah execute tetap memanggil `postItemStockEntries`; fungsi itu menolak `entries.length === 0` di `apps/api/src/lib/item-stock-ledger.ts:289-295`. AC166 hanya menguji QTY 0 bersama satu baris positif.
  fix: Tetapkan perilaku untuk preview tanpa baris yang diposting, lalu tambahkan AC yang memverifikasi hasilnya sebelum menetapkan apakah worker membuat dokumen atau menolak execute.
- id: F2
  severity: low
  rule: D13
  path: docs/modules/warehouse/item-stock/data.md:630
  evidence: Cabang CHECK `POSTED` hanya mewajibkan `cancelled_at IS NULL` dan `cancel_posting_group_id IS NULL`. Cabang itu masih mengizinkan `cancelled_by` atau `cancel_reason` terisi pada dokumen `POSTED`, meski UI menampilkan metadata tersebut hanya saat impor dibatalkan (`ui.md:1353`) dan BR93 mendefinisikan status pembatalan.
  fix: Lengkapi bentuk CHECK agar seluruh metadata pembatalan harus NULL saat `POSTED`, dan tetapkan pasangan field yang diwajibkan saat `CANCELLED`.

Coverage: Membaca AGENTS.md, CLAUDE.md, product context, prompt review, katalog backend/frontend, DESIGN.md, testing policy, bagian S7g module docs yang diminta, model dan migrasi saat ini, ledger, pola import S7d, upload outlet lama, parser angka, permission registry, dan ADR 0023/0024/0028. Memeriksa contoh AC, rute layar, matriks izin, batas transaksi 10.000 baris, indeks unik parsial, pembatalan terhadap reservasi RETURN, dan bentuk CHECK.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. S7g masih berupa desain; tidak ada implementasi atau migrasi S7g untuk diverifikasi.

Dispositions: F1 accepted (A43, fixed `713ba8510`); F2 accepted (status CHECK, fixed `713ba8510`).
