# DESIGN review r7 — extra verification round (branch feature/pos-stock-documents)

Reviewer: Codex CLI 0.164.0 `gpt-6.1-sol`, effort high, `codex exec -s read-only`. Author: Claude Code (claude-opus-5-5). Reviewed commit: `28b28970`. Scope: fix diff `e7048c6f..28b28970 -- docs/modules` (V1-V5 fixes and the user-requested picker change); record r6. The user approved this round after the cap on 2026-10-24.

Verdict: APPROVED
Summary: [Certain] V1–V5 sudah diperbaiki pada desain `28b28970`. Tidak ada temuan high atau medium; satu kekurangan low tersisa pada acceptance criterion perubahan picker.

R6 status:
- V1: fixed — `flow.md:98,123` memakai `FOR NO KEY UPDATE`. Pemeriksaan FK memakai `FOR KEY SHARE`, yang kompatibel dengannya. Lihat [implementasi FK PostgreSQL](https://doxygen.postgresql.org/ri__triggers_8c_source.html) dan [matriks konflik lock](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-ROWS). [Likely] Tidak terbentuk siklus pada jalur yang diperiksa: save mengunci client → outlet; posting mengunci outlet → FG; outlet delete tidak menunggu client; FG clean tidak mengambil lock client atau outlet. AC17 menambahkan pemeriksaan posting paralel dengan save.
- V2: fixed — `flow.md:107` menetapkan migrasi tanpa assignment, penghentian relay, kandidat historis deterministik, konfirmasi admin, lalu pengaktifan relay. AC16 mencakup pergantian operator tanpa dokumen baru.
- V3: fixed — `README.md:107` menguji penggantian 500 outlet, actor/timestamp, rollback seluruh perubahan, dan ketiadaan summary log saat gagal. `README.md:108` menguji retensi outlet dengan assignment berakhir.
- V4: fixed — `flow.md:137` membedakan POST koleksi dan PUT `/:code`, sesuai `integration-client.route.ts:19`.
- V5: fixed — `api.md:34` mempertahankan outlet dengan assignment aktif maupun berakhir, sesuai BR17 dan `data.md:88`.

Findings:
- id: W1
  severity: low
  rule: module-documentation, FQ02
  path: docs/modules/integration/stock-document/README.md:100
  evidence: "[Certain] AC10 mencakup penyimpanan dan konflik 409, tetapi belum menguji keputusan picker terbaru. Implementasi yang menyembunyikan outlet client lain masih dapat memenuhi AC10, meskipun melanggar `ui.md:58`."
  fix: "Tambahkan AC berlabel plan 2: endpoint mengembalikan pemilik aktif; outlet client lain terlihat disabled dengan kode pemilik; outlet bebas dan milik client yang diedit tetap selectable. Cakup penolakan pilihan melalui keyboard."

Coverage: Catatan r6, seluruh fix diff, dan kelima dokumen modul diperiksa. Pemeriksaan kode mencakup client service/route/controller, ledger, schema Prisma, outlet delete/clean, FG clean, dialog client, dan primitive pilihan. Picker konsisten dengan BR5: `assigned_client_code` menentukan status pilihan, sementara backend tetap menolak takeover. Label teks memenuhi DS-A05; primitive tersedia mendukung disabled. Batas daftar, FD/FU, state UI, label kedua plan, referensi kode, dan pertanyaan terbuka Ecommerce turut diperiksa.

Limitations: Review statis atas desain `28b28970`; kompatibilitas lock diverifikasi melalui sumber PostgreSQL. Tidak menjalankan tes, gate, browser, atau reproduksi konkurensi. Tidak mengubah, membuat, atau menghapus berkas.
  disposition: Accepted, deferred. Low severity, does not block. The AC for the picker (owner returned by the option endpoint; other-client outlets disabled with the owner code; free and own outlets selectable; keyboard selection refused) is added when plan 2 starts, so the approval stays bound to 28b28970 (L006).

## Approval binding (L006)

| Round | Reviewed commit | Verdict | Open high/medium | Later changes to the module docs |
|---|---|---|---|---|
| r5 | `248363fc` | REVISE | 3 high, 8 medium | fixed in `e7048c6f` |
| r6 (verification) | `e7048c6f` | REVISE | 3 medium | fixed in `cf7f598c` |
| r7 (extra, user-approved) | `28b28970` | APPROVED | none (W1 low, deferred to plan 2) | none; later commits add review records only |
