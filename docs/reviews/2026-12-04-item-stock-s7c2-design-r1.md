# DESIGN review r1 — item stock S7c2 (opname on items, freeze, shortage hold)

- Stage: DESIGN · Round: 1 · Reviewed commit: `cec1159bf`
- Author: Claude Code (claude-opus-5-5 decides as ARC; claude-haiku wrote the docs)
- Reviewer: Codex CLI, `gpt-6-luna`, effort `medium` (user roster, 2026-12-04, same as S7c1), `codex exec -s read-only`
- Prompt: `.agents/prompt-review.md` (DESIGN), two slices (A: stock opname on items; B: item ledger freeze, guards, transfer freeze and hold)
- Run worktree `git status --short`: clean before and after both slices

## Slice A — raw reply

Verdict: REVISE  
Summary: [Certain] HEAD cocok dengan `cec1159bf`. Desain sudah mencatat aturan utama, tetapi matriks izin bertentangan dengan akses transfer yang dijanjikan, dan kontrak belum menjelaskan data transfer untuk hold serta freeze.

Findings:
- id: F1
  severity: medium
  rule: S01, S05
  path: docs/modules/warehouse/item-stock/ui.md:904-918
  evidence: Teks menyatakan pengguna dengan `warehouse:transfer:write` dan scope sumber boleh melakukan dua aksi terakhir, tetapi semua sel untuk “Kurangi reservasi” dan “Batalkan transfer” berisi `deny`. Pengguna tersebut tidak punya kolom di matriks.
  fix: Tambahkan kolom peran pemegang izin transfer dengan scope sumber, atau ubah matriks agar akses tersebut terlihat dan selaras dengan teks.

- id: F2
  severity: medium
  rule: D09, S05
  path: docs/modules/warehouse/item-stock/ui.md:861-880; docs/modules/warehouse/stock-opname/api.md:195-196
  evidence: UI memerlukan badge hold di setiap baris transfer dan alert freeze di detail. Namun, kontrak opname hanya menyebut `stock_domain` pada list dan detail opname; tidak menentukan field transfer untuk status hold, `shortage_qty`, atau opname aktif. Skenario: daftar 25 transfer perlu menghitung hold dari baris dan membaca opname aktif; tanpa kontrak batching, implementasi dapat menjalankan query per baris.
  fix: Tetapkan field response transfer dan strategi pembacaan batch untuk status hold, shortage, dan opname aktif; pertahankan scope akses yang ada.

- id: F3
  severity: low
  rule: D09
  path: docs/modules/warehouse/item-stock/ui.md:831; docs/modules/warehouse/stock-opname/api.md:186-187
  evidence: Riwayat koreksi meminta halaman 25 baris dan field SKU, nama, serta nama aktor. Desain tidak menyebut cara mengambil relasi item dan aktor secara batch. Skenario: satu halaman riwayat dapat memicu query item atau akun per koreksi.
  fix: Nyatakan bahwa endpoint riwayat memuat data item dan aktor dalam query terbatasi atau query batch, bukan helper per baris.

Coverage: `AGENTS.md` dan `docs/product-context.md` dibaca; bagian S7c2 pada `stock-opname/api.md`, `data.md`, `flow.md`, `item-stock/ui.md`, baris target README, serta klarifikasi S7c2 ADR 0025 diperiksa. Aturan backend dan frontend yang diminta diperiksa. Source yang dibaca mencakup model Prisma opname dan transfer, layanan keputusan opname, serta guard Warehouse; jalur `stock-opname/count/count.service.ts` yang disebut tidak ditemukan pada path tersebut.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Saya tidak dapat memverifikasi implementasi S7c2 yang masih berstatus planned; review ini menilai konsistensi dan kelengkapan desain saja.
## Slice B — raw reply

Verdict: REVISE
Summary: **[Certain]** HEAD cocok dengan `cec1159bf`. Satu ketidakselarasan UI/API mencakup opname lama, dan AC112 belum menguji seluruh aksi yang diwajibkan BR57.

Findings:
- id: F1
  severity: medium
  rule: H06
  path: docs/modules/warehouse/item-stock/ui.md:752
  evidence: API menetapkan `active_opname` mencakup opname dari domain mana pun (`docs/modules/warehouse/item-stock/api.md:457`), tetapi Detail Gudang menyebutnya “item opname” dan menautkan ke rute detail opname item. Skenario: opname `LEGACY` aktif; `active_opname` terisi, tetapi label dan tujuan tautan UI salah untuk dokumen tersebut.
  fix: Tampilkan domain atau jenis opname pada respons, lalu gunakan label dan tautan yang sesuai; atau batasi `active_opname` ke domain ITEM dan tetapkan field terpisah untuk LEGACY.
- id: F2
  severity: medium
  rule: -
  path: docs/modules/warehouse/item-stock/README.md:573
  evidence: AC112 menguji create, edit, submit, prepare, dan send, tetapi BR57 juga mewajibkan `request-send` dan `send approval` ditolak saat sumber beku. Skenario: kedua aksi itu bisa lolos tanpa tes penerimaan yang mencakupnya.
  fix: Tambahkan `request-send` dan `send approval` ke AC112, atau buat AC terpisah yang menguji 409 dan memastikan tidak ada perubahan data.

Coverage: `AGENTS.md`, `docs/product-context.md`, backend dan frontend rules; target S7c2 pada `item-stock/api.md`, `data.md`, `flow.md`, `ui.md`, README BR8/BR30/BR57/BR61, AC9/AC112/AC113/AC117/AC118, AB5/AB24; `transfer/api.md`, `transfer/flow.md`; ADR 0025; serta sumber ledger, transfer, trash, retention, dan Warehouse yang dibaca.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan hanya mencakup section dan baris sumber yang diminta; tidak memvalidasi implementasi perubahan S7c2 yang masih direncanakan.
## Dispositions (ARC, 2026-12-04)

| Finding | Severity | Disposition |
|---|---|---|
| A-F1 permission matrix hides the transfer writer | medium | Accepted. `ui.md` S7c2 matrix adds the column "Transfer writer (`transfer:write`, source scope)": allow on "Kurangi reservasi" and "Batalkan" transfer, deny on the opname rows |
| A-F2 hold and freeze transfer fields, batch read | medium | Accepted in part. The fields exist in slice B: `transfer/api.md` S7c2 (`held`, `frozen_sides`, `shortage_qty`). The batch read was missing: `transfer/api.md` now states one query per list page for `held`, and one query each for `frozen_sides` and line `shortage_qty` on the detail (D09) |
| A-F3 corrections history N+1 | low | Accepted (cheap). `stock-opname/api.md` correction row: one query per page joins line and item; `actor.name` comes from the stored snapshot |
| B-F1 `active_opname` covers either domain, UI says item opname | medium | Accepted. `active_opname` adds `stock_domain`; `ui.md` Detail Gudang alert covers either domain and links to `/warehouse/stock-opname/$slug`, the one detail route of both domains |
| B-F2 AC112 misses request-send and send approval | medium | Accepted. README AC112 adds "requests to send, approves the send of" and "changes no data". The rule BR57 does not change |

Slice A note: the reviewer did not find `stock-opname/count/count.service.ts` at that path. The file exists at `apps/api/src/modules/application/warehouse/stock-opname/count/count.service.ts` (checked 2026-12-04); no finding depends on it.

Candidate lessons: none (no incident; findings are design gaps fixed in the docs).
