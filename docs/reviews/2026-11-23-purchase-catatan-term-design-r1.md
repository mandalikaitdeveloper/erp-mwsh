# DESIGN review r1 — Purchase "Catatan" term

- Reviewed commit: a04aa61ca; target `docs/modules/purchase/catatan-term/{README,ui}.md`
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, `codex exec -s read-only` (Full tier, L143)

Verdict: REVISE

## Findings and dispositions

| ID | Severity | Disposition |
|---|---|---|
| F1 | medium | Accepted: ui.md now lists "Alasan maksimal 500 karakter" → "Catatan maksimal 500 karakter" (`reject-followup.schema.ts:22`). |
| F2 | medium | Accepted: both tracking messages are listed in full (`tracking.service.ts:446,489,681` and `:578`). |
| F3 | high | Accepted: AC7 and the README finding were wrong. The print shows only `manual_reason` with "Alasan:" (`po-print.ts:71`); "Alasan qty/harga" belong to the draft diff (`po-draft-diff.ts:31-47`). AC7 now tests "Catatan qty: <text>". |
| F4 | medium | Accepted: the print already labels the PO notes "Catatan" (`po-print.ts:55`), so the line label becomes "Catatan qty:" (print and PO lines table); the README collision location is corrected (`po-approval-history.tsx:52`). |
| F5 | medium | Rejected with evidence: the submit checklist row names the same field as the label; the names are identical today ("Alasan qty beda WO" at `po-incomplete.ts:33` and `po-line-editor.tsx:354`) and stay identical on purpose. BR2 covers two different texts. ui.md now states this. |
| F6 | low | Accepted: the success signal now names the non-frozen schemas and the AC11 grep. |

## Candidate lessons

- Before a text map cites a file for print output, open the print code and quote the printed label (F3).

## Raw reply

Verdict: REVISE  
Summary: **[Certain]** Cakupan utama dan aturan bisnis terbaca jelas. Namun, tabel pesan belum mencakup semua teks sumber, kriteria cetak tidak cocok dengan kode, dan beberapa label hasil perubahan masih bertabrakan.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/purchase/catatan-term/ui.md:47
  evidence: Baris skema reject follow-up hanya mencantumkan `"Alasan wajib diisi"`. Sumber juga memiliki `"Alasan maksimal 500 karakter"` di `packages/shared/src/purchase/po/reject-followup/reject-followup.schema.ts:22`.
  fix: Cantumkan kedua pesan dan teks penggantinya di tabel.

- id: F2
  severity: medium
  rule: -
  path: docs/modules/purchase/catatan-term/ui.md:43
  evidence: Baris tracking memakai satu pola umum, `"Alasan wajib diisi untuk …"`. Kode memuat dua pesan berbeda: koreksi PO selesai di `tracking.service.ts:446,489,681`, serta kuantitas kirim berlebih di `tracking.service.ts:578`.
  fix: Daftarkan setiap teks lengkap beserta penggantinya.

- id: F3
  severity: high
  rule: -
  path: docs/modules/purchase/catatan-term/README.md:93
  evidence: AC7 meminta hasil cetak menampilkan `"Catatan qty:"` dan `"Catatan harga:"`. `po-print.ts:71` hanya mencetak `manual_reason` dengan label `"Alasan:"`; teks qty dan harga ada di `po-draft-diff.ts:31-47`, bukan keluaran cetak. README baris 30 juga mengaitkan `"Alasan qty:"` dan `"Alasan harga:"` dengan `po-print.ts`.
  fix: Selaraskan AC7 dan tabel dengan keluaran cetak yang ada, atau nyatakan perubahan cetak yang dibutuhkan dan cakupannya.

- id: F4
  severity: medium
  rule: -
  path: docs/modules/purchase/catatan-term/ui.md:25
  evidence: `po-print.ts:55` sudah menampilkan label `"Catatan"` untuk catatan PO. Baris UI merencanakan label penjelasan baris `"Catatan:"` tanpa konteks. README baris 44 menyebut `"Catatan / Alasan:"` berada di `po-print.ts`, padahal teks itu ada di `po-approval-history.tsx:52`.
  fix: Beri label cetak penjelasan baris konteks yang membedakannya, lalu koreksi lokasi tabrakan di README.

- id: F5
  severity: medium
  rule: -
  path: docs/modules/purchase/catatan-term/ui.md:21-22
  evidence: Jika API menandai `manual_reason` atau `override_reason` belum lengkap, `po-editor.tsx:187-190,325-328` menampilkan checklist sekaligus kesalahan pada field. Label field di `po-line-editor.tsx:354,364` akan sama dengan teks checklist dari `po-incomplete.ts:33-34`.
  fix: Bedakan teks checklist dari label field agar keduanya tidak tampil dengan nama yang sama.

- id: F6
  severity: low
  rule: -
  path: docs/modules/purchase/catatan-term/README.md:19-21
  evidence: Sinyal sukses mensyaratkan tidak ada pesan kontrak Purchase yang menampilkan `"Alasan"`, tetapi dokumen mengecualikan skema kompatibilitas beku. `ui.md:49-50` juga menyatakan skema tersebut sengaja tidak berubah.
  fix: Batasi sinyal sukses secara eksplisit pada pesan runtime dan skema non-beku.

Coverage: Membaca AGENTS.md, product-context.md, README.md, dan ui.md penuh. Memeriksa teks `Alasan` pada setiap file sumber yang dirujuk, lalu menjalankan pencarian luas yang diminta; tidak ada hit lain di jalur pencarian tersebut yang terlewat dari tabel UI. Memeriksa tabrakan pada layar yang disebut dokumen dan layar tambahan yang terkait.

Limitations: Tidak menjalankan tes atau browser, sesuai instruksi. Karena itu, perilaku visual aktual dan hasil cetak runtime tidak diverifikasi. Tidak menjalankan Git dan tidak mengubah berkas.