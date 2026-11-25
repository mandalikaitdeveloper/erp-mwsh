# CODE review r1 — large-data benchmark (whole branch, Standard)

Reviewed commit: `790a22bde` (diff `fe483b6b0..790a22bde`) · Reviewer: Codex (Orca worker)
`gpt-6-luna`, effort `medium` · Dispatch: `ctx_44195dc4319a` · Builder: Claude Code `sonnet`
workers; orchestrator and docs `claude-opus-5-5`

## Reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] Saya meninjau kedua slice, ADR, rencana, laporan, dan bukti keamanan pada commit 790a22bde. Saya menemukan satu bypass pemeriksaan AB4 yang dapat mengizinkan restart PostgreSQL tanpa profile yang diwajibkan. Perbaikan dan tes guard masih perlu dilakukan; saya tidak mengubah file atau menjalankan tes.

Findings:
- id: F1
  severity: medium
  rule: AB4, BR1
  path: apps/api/scripts/benchmark/guard.ts:136
  evidence: `line.includes(VPS_PROFILE_FILE)` menerima `include 'postgresql.vps-profile.conf.bak'`, karena nama file yang diwajibkan hanya dicari sebagai substring; `assertPgDataDirectory` lalu mengizinkan `pg_ctl restart` pada cluster yang tidak memuat profile tersebut.
  fix: Parse nilai direktif `include` atau `include_if_exists`, lalu bandingkan path yang telah dinormalisasi dengan file profile yang tepat; tambahkan tes untuk nama file dengan suffix `.bak`.

Coverage: File yang dibaca: AGENTS.md, CLAUDE.md, plan T6–T13, N1–N4, BR1–BR13, AC1–AC16 termasuk AC4b/AC6b/AC7b/AC12b, AB1–AB4, ledger, ADR 0014, docs testing, report, security evidence, kedua diff, semua 16 file pada Slice A/B, dan referensi test-environment.ts. Aturan yang diperiksa: backend-dev-flow rules, OWASP checklist, backend-code-review, backend-security-review, dan testing-policy; skenario idempotensi, race, N+1; review manual SQL D04, bounded concurrency C05, promise G06, cleanup koneksi/transaksi, nearest-rank percentile, report claims, serta pencegahan benchmark dari bun test/CI.

### Coverage (owasp.md)
- Idempotency: not found: UUID baru per posting, satu replay menggunakan key yang sama, dan pemeriksaan movement serta hasil replay
- Race conditions: not found: runner mengirim posting paralel pada satu item dan memeriksa saldo serta jumlah movement
- N+1: not found: loader hanya loop atas tabel tetap; statement count per request ditangkap oleh explainer
- A01 Access control / API1 / API5 / API7: not found: tidak ada route baru; benchmark memakai token fixture dengan permission yang sesuai; tidak ada URL input pengguna
- A02 Misconfiguration / API8: found: F1, pemeriksaan profile direktori data dapat menerima nama file mirip
- A03 Supply chain: n/a: tidak ada dependency baru
- A04 Cryptography: n/a: tidak ada perubahan crypto atau penyimpanan credential
- A05 Injection: not found: SQL memakai parameter atau konstanta; F1 adalah validasi konfigurasi restart
- A06 Insecure design / API6: found: F1 melemahkan guard restart AB4
- A07 Authentication / API2: n/a: tidak ada perubahan autentikasi; route dipanggil dengan access token fixture
- A08 Data integrity: found: F1 memungkinkan restart cluster lokal yang salah sebelum benchmark
- A09 Logging and alerting: not found: report dan raw JSON tidak memuat URL credential; tidak ada perubahan logging/alerting
- A10 Exceptional conditions: not found: EXPLAIN rollback dan release dites; sampler error ditangani pada stop
- API3 Object properties: n/a: tidak ada perubahan schema atau DTO
- API4 Resource consumption: not found: worker pool membatasi tugas aktif menurut concurrency; fixture batches tetap 250,000
- API9 Inventory: n/a: tidak ada route baru
- API10 Third-party APIs: n/a: tidak ada outbound API

Limitations: Tidak menjalankan tes atau gate sesuai instruksi; mengandalkan bukti O7 yang disediakan dan membaca source/test secara statis. Saya tidak memverifikasi ulang sesi T12 atau klaim runtime laporan.
```

## Dispositions

- F1 — accepted (medium). Verified `apps/api/scripts/benchmark/guard.ts:136`: `line.includes(VPS_PROFILE_FILE)` matches a suffixed or prefixed file name. Fix dispatch to the `be` owner: parse the directive value and require the exact base name, with tests for `.bak`, a prefix, a comment, `include_if_exists`, and an absolute path.

Candidate lessons: none beyond the fix (a substring match on a file name is covered by the new test).
