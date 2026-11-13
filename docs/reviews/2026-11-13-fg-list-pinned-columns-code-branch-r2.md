# CODE review r2 — bugfix/fg-list-pinned-columns (issue #256)

- Reviewed commit: d9b3b51d (scope: `git diff 1ffabbc4..d9b3b51d`, the round 1 fixes)
- Reviewer: codex 0.167.0, gpt-6-luna, effort medium, `-s read-only`
- Session: 01a1d33d-38e9-7870-8ba6-58e152d52702
- Builder: claude:claude-opus-5-5

## Reply

Verdict: REVISE  
Summary: [Certain] Fix menutup F1 untuk data pin baru, tetapi pengguna yang menyimpan penanda lama `"1"` tetap melihat pin default di viewport sempit. Saya tidak menjalankan tes atau gate.

Findings:
- id: F1
  severity: medium
  rule: FS01
  path: apps/web/src/components/ui/table/use-column-pinning.ts:45
  evidence: Commit sebelumnya menyimpan `${key}-default` sebagai `"1"`. Untuk pengguna yang sudah memiliki penanda itu dan pin default tersimpan, `readPreference` membaca `marker` sebagai angka `1`; cabang ini lalu menghasilkan `hidden: []`. Akibatnya, skenario upgrade dari data lama → viewport sempit tetap menampilkan pin default. Tes wide → narrow → wide hanya mencakup penanda array baru.
  fix: Migrasikan penanda `"1"` lama dengan membangun daftar ID default yang belum dipilih pengguna, lalu tambahkan tes upgrade data lama pada viewport sempit.

Coverage: Saya membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, ketiga dokumen modul unit, plan lengkap, bug report, catatan CODE r1, diff r2, seluruh berkas yang berubah, seluruh berkas kode sasaran, dan bukti keamanan frontend. Saya memeriksa alur wide → narrow → wide, narrow first visit → wide, pin dan unpin pengguna, Reset ke Default, updater normalisasi `DataTable`, serta `column.pin`. Saya membaca katalog frontend, checklist frontend-security-review, kebijakan tes, dan seluruh baris `owasp.md`. Saya memeriksa idempotency, race condition, dan N+1.

### Coverage (owasp.md)
- Idempotency: n/a — diff tidak mengubah mutasi stok, uang, atau dokumen.
- Race conditions: n/a — diff tidak mengubah transisi state atau penulisan database.
- N+1: not found — tidak ada query atau API call per baris yang ditambahkan.
- A01 Access control / API1 / API5 / API7: not found — perubahan tidak mengubah route, permission, scope, URL, atau redirect.
- A02 Misconfiguration / API8: not found — tidak ada middleware, CORS, atau konfigurasi keamanan yang diubah.
- A03 Supply chain: n/a — tidak ada dependensi yang diubah.
- A04 Cryptography: n/a — tidak ada kredensial atau perilaku kriptografi yang diubah.
- A05 Injection: not found — data tersimpan hanya dipakai sebagai ID kolom; tidak ada HTML, SQL, atau header baru.
- A06 Insecure design / API6: not found — tidak ada alur bisnis sensitif atau otoritas yang diubah.
- A07 Authentication / API2: not found — autentikasi tidak diubah.
- A08 Data integrity: n/a — tidak ada mutasi bisnis atau histori yang diubah.
- A09 Logging and alerting: not found — tidak ada perubahan logging atau aturan alerting.
- A10 Exceptional conditions: not found — tidak ada jalur error API yang diubah.
- API3 Object properties: not found — tidak ada kontrak request atau response yang diubah.
- API4 Resource consumption: not found — tidak ada endpoint atau batas sumber daya yang diubah.
- API9 Inventory: not found — tidak ada route yang ditambahkan.
- API10 Third-party APIs: n/a — tidak ada integrasi pihak ketiga yang diubah.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya tidak memeriksa perilaku melalui browser.

## Dispositions

- F1 (medium): rejected with evidence. Only commit `939eb284` wrote the marker value `"1"`.
  That commit is on no remote branch (`git branch -r --contains 939eb284` prints nothing), is
  not in `origin/main` (`git merge-base --is-ancestor 939eb284 origin/main` fails), and this
  branch was never pushed (no upstream). The marker exists only in the Playwright browser of
  the disposable database `flamboyan_fgpin256`. No user can hold it, so a migration would be
  dead code (AGENTS.md → Coding guidelines 5). The first release ships the array marker.
