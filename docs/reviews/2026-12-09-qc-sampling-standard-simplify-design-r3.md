# DESIGN review r3 — qc-sampling-standard-simplify

Reviewed SHA: a035486f9 (delta cc3f33f2c..a035486f9)
Reviewer: codex:gpt-6.1-sol, effort high (Orca worker, detached review worktree `cusk-review`)
Author: claude:claude-opus-5-5
Run: run_85b2f10a0210, dispatch ctx_4bc7ffe24809

## Reply (verbatim)

Verdict: APPROVED
Summary: [Certain] Kelima temuan ronde 2 telah diperbaiki dalam desain pada commit a035486f9. Delta tidak menambah cacat yang teridentifikasi.

Findings:
- Tidak ada.

Coverage: Delta cc3f33f2c..a035486f9 pada README.md, api.md, data.md, dan ui.md diperiksa.
- R2 F1: fixed — api.md:64–71 menerima bentuk create/save lama melalui schema kedua. Jalur tersebut hanya membaca event dan tidak menulis. AC33 mencakup retry create lama serta key tanpa event.
- R2 F2: fixed — data.md:59–60 mewajibkan iso_based=true pada insert dan melarang perubahan marker. AB11 mencakup pemalsuan marker legacy.
- R2 F3: fixed — api.md:15 mendahulukan nama tepat dengan normalisasi huruf dan spasi luar. Unique index pada data.md:51 membuat hasil tepat tunggal, sehingga tetap terjangkau dalam withListWindow.
- R2 F4: fixed — ui.md:64 dan baris Elements menggunakan combobox pencarian server yang sama untuk pilihan per lot.
- R2 F5: fixed — data.md:61 menetapkan indeks GIN trigram pada lower(name) untuk search.
Pemeriksaan sumber mencakup route dan urutan validasinya, service dan scope/key replay, schema body lama, batas pagination, insert/state guard migrasi sampling, serta preseden pg_trgm migrasi outlet. Aturan H02, H06, D02, D10, D13, S22, T11, FS12, DS-O02, dan DS-M07 diperiksa pada bagian terkait. BR2, BR19, BR20, AC32–AC33, AB11, dan klasifikasi post-replay diperiksa sebagai konteks delta.

Limitations: Tidak menjalankan tes, gate, browser, atau transaksi database sesuai tugas. Implementasi baru belum tersedia pada tahap DESIGN; penilaian mencakup spesifikasi dan sumber pembanding. Target lengkap tidak dibaca ulang sesuai batas delta.
