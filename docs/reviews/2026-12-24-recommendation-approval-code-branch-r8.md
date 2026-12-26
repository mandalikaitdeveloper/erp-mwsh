# CODE branch review r8 — Recommendation approval (T85, CI fix)

- Reviewed commit: d756bbea9c (delta 9f7e00821e..d756bbea9c: the API build heap 4096 → 6144 and lesson L665)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: APPROVED (0 high, 0 medium, 2 low)
- Round: 8
- Review checkout: detached scratch checkout at d756bbea9c

## Slice S

Verdict: APPROVED
Summary: [Certain] Batas 6144 MiB mengatasi batas heap yang tercatat saat `@erp/api#build` gagal. Turbo menyelesaikan build API sebelum gate web berjalan. [Likely] Kapasitas runner memadai untuk urutan ini, tetapi penggunaan memori puncak di CI belum terukur.

Findings:

- id: R8-F1
  severity: low
  rule: "-"
  path: docs/lessons/L665-keep-build-heap-equal-to-gate-heap.md:8
  evidence: `/tmp/recommendation-revision/sop-web.log:284` mencatat kehabisan heap V8. Baris 295 mencatat `SIGABRT`, sedangkan baris 302–305 mencatat exit 137 pada perintah build dan langkah CI.
  fix: Atribusikan `SIGABRT` ke proses compiler dan exit 137 ke langkah CI.
- id: R8-F2
  severity: low
  rule: "-"
  path: docs/lessons/L665-keep-build-heap-equal-to-gate-heap.md:12
  evidence: `Memory used: 4236492K` setara sekitar 4,04 GiB. TypeScript melaporkan `heapUsed`, sedangkan 4096 MiB membatasi old space V8. Kedua angka mengukur hal berbeda. [Implementasi TypeScript](https://raw.githubusercontent.com/microsoft/TypeScript/main/src/compiler/sys.ts) · [Dokumentasi Node.js](https://nodejs.org/api/cli.html#--max-old-space-sizesize-in-mib)
  fix: Tulis angka lokal sebagai estimasi heap yang dilaporkan TypeScript. Gunakan log GC dan pesan fatal CI sebagai bukti bahwa compiler mencapai batas heap.

Coverage: Delta `d756bbea9c`, L665 dan indeksnya, log kegagalan CI, kapasitas runner, dependensi `^build` Turbo, serta pemanggil build langsung, root, dan deploy dalam checkout. Pencarian tidak menemukan Dockerfile atau skrip deploy yang memanggil build API. [Spesifikasi runner GitHub](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)

Limitations: Tidak menjalankan Git, build, tes, atau gate. Bukti yang tersedia belum mengonfirmasi hasil CI setelah perbaikan, puncak RSS runner, atau konfigurasi deploy di luar repositori.
## Dispositions (orchestrator, ARC)

R8-F1 and R8-F2 (low, lesson wording) fixed in the lesson file in the commit before this record. The CODE review covers the build change.
