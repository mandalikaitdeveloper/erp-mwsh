# CODE review of the QA-fix delta — item FG Builder recipe (F2)

Reviewer: Codex CLI `codex exec -s read-only`, gpt-6-luna, effort medium

## Round 1 — f33b6b899 (delta 9e8db8915..f33b6b899)

Verdict: REVISE  
Summary: [Certain] Kedua perbaikan menangani masalah yang dilaporkan, dan tes memeriksa nilai yang ditampilkan serta nilai hasil konversi. Namun, key baris baru tetap bergantung pada indeks array, bertentangan dengan aturan key untuk baris data.

Findings:
- id: F1
  severity: medium
  rule: FT08
  path: apps/web/src/features/production/recipe/components/recipe-item-row.tsx:77-78
  evidence: Key dibentuk dari `${index}:${line.component_item_id}`. Indeks array tetap menjadi bagian identitas key, sedangkan FT08 mewajibkan key stabil dari ID data dan melarang indeks array untuk baris data.
  fix: Berikan tiap baris ID stabil dari data. Jika kontrak baris tidak menyediakan ID, tambahkan identitas baris yang stabil sebelum memakai baris ini sebagai data table.

Coverage: [Certain] Membaca aturan frontend, delta, fungsi format dan parse kuantitas, batas kuantitas bersama, key baris, serta tes terkait. Kuantitas valid 0.000001, desimal, dan bilangan bulat ditangani oleh helper; tes memeriksa format dan round-trip parse, termasuk 0.000001 secara implisit hanya jika ditambahkan ke fixture tes—nilai tersebut belum tercantum dalam tes delta.  
Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Tidak memeriksa perubahan di luar delta.
Disposition: F1 accepted. The response line gains an optional `id` (contract `421f0c41a`, api `e9e9520f5`); the web keys by it (`0b8e879da`).

## Round 2 — 0b8e879da (delta f33b6b899..0b8e879da)

Verdict: APPROVED
Summary: [Certain] F1 (FT08) sudah diperbaiki. Field `id` bersifat opsional, sehingga penambahan contract tetap aditif; jalur list, detail, dan save mengembalikan ID tersimpan, dengan tes yang memeriksa hasilnya.

Findings:
- None.

Coverage: Delta contract dan mapping backend; jalur list, detail, dan save; key pada baris Builder Tinjau dan tabel resep; tes backend, frontend, dan shared; aturan FT08 dan H06.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau.
Result: APPROVED in round 2.
