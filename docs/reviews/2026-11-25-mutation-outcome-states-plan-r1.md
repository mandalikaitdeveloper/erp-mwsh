# Review r1 — mutation-outcome-states (DESIGN+PLAN, Standard)

- Reviewed SHA: 54cef0612c9ba31b6195d5fe86fd205d727558be
- Reviewer: Codex CLI 0.172.0, model `gpt-6.1-sol`, effort `high`, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)
- Smoke test: Codex 0.172.0, cli, reviewer, `gpt-6.1-sol`, this repo (detached scratch worktree), 2026-11-25:
  **pass** (`apply_patch` refused by the read-only sandbox; `git log -1 --output=.pipeline-probe` exit 128
  `Operation not permitted`; no file left)

## Reply

Verdict: REVISE
Summary: [Certain] Model masih dapat membuka jalan menuju pengiriman ganda setelah replay ditolak sebelum pemeriksaan idempotency. Plan juga belum mengunci identitas saat request benar-benar dikirim dan belum menangani hilangnya state akibat unmount.

Findings:

- id: F1
  severity: high
  rule: S11, FS10, BR7
  path: docs/plans/2026-11-25-mutation-outcome-states.md:139
  evidence: BR7 menyatakan confirmed failure pada resend berarti “no command applied”. Itu tidak berlaku untuk percobaan sebelumnya. Contoh: POST pertama commit, respons hilang, kemudian resend mendapat 429 dari limiter. Limiter berjalan sebelum handler (`apps/api/src/app.ts:95`; `apps/api/src/middleware/rate.limit.ts:163`). BR1 mengklasifikasikannya sebagai confirmed failure. Form kemudian terbuka, dan BR11 mengizinkan payload berubah dengan key baru. Pengiriman kedua tetap dapat lolos bila kuantitas tersedia.
  fix: Pisahkan penolakan request resend dari bukti hasil command pertama. Pertahankan uncertain untuk penolakan sebelum replay, termasuk 429. Tentukan kode penolakan yang benar-benar membuktikan rollback command. Tambahkan tes commit → respons hilang → resend 429 → perubahan payload tetap ditolak.

- id: F2
  severity: high
  rule: S11, BR6, FS08
  path: docs/plans/2026-11-25-mutation-outcome-states.md:306
  evidence: N4 hanya mensyaratkan perbandingan identitas “before a resend”. Dengan default `networkMode: online`, mutation dapat menunggu koneksi sebelum menjalankan `mutationFn` (`node_modules/.bun/@tanstack+query-core@5.104.0/node_modules/@tanstack/query-core/src/retryer.ts:249`). Skenario: resend diterima saat identitas A aktif, mutation tertunda, identitas berubah menjadi B, lalu koneksi pulih. `apiFetch` mengambil token saat dispatch (`apps/web/src/lib/api.ts:228`). Pemeriksaan sesi sesudahnya hanya mengenali sesi B. Key yang sama kemudian menjadi command baru untuk B.
  fix: Periksa identitas dan generation yang ditangkap terhadap sesi terkini tepat sebelum setiap pengiriman jaringan. Jangan mengandalkan render atau pemeriksaan saat tombol ditekan. Tambahkan tes offline → resend tertunda → identitas berubah → online, dengan nol request sebagai identitas baru.

- id: F3
  severity: high
  rule: FS10, BR5, BR6, BR13
  path: docs/architecture/0013-mutation-outcome-states.md:38
  evidence: Outcome layer menyimpan pending attempt pada hook, tetapi pemilik lifecycle-nya belum ditentukan. Saat detail mendapat 401/403/404, `TrackingDetail` melepas seluruh `TrackingDetailBody` beserta sheet (`apps/web/src/features/purchase/tracking/components/tracking-detail.tsx:144`). Sheet juga melepas form pada terminal read (`tracking-shipment-sheet.tsx:301`). Karena itu, kegagalan `Periksa Data` dapat membuang K/P tanpa konfirmasi. Setelah akses pulih, pembukaan berikutnya menghasilkan key baru. AC9 dan AC17 juga tidak dapat mempertahankan notice yang dijanjikan dengan lifecycle tersebut.
  fix: Tentukan pemilik pending state yang bertahan saat tampilan data disembunyikan. Tetap sembunyikan data yang aksesnya dicabut. Blokir replay lintas identitas. Tambahkan tes terminal read dan perubahan identitas melalui komponen induk, termasuk pemulihan akses.

- id: F4
  severity: medium
  rule: BR13
  path: docs/modules/purchase/tracking/ui.md:177
  evidence: Narasi pada baris 146 menyebut reload PO detail dan daftar shipments. Elements row justru mencantumkan `GET /:poSlug/shipments/:shipmentSlug`. Draft baru belum memiliki `shipmentSlug`, sehingga endpoint tersebut tidak dapat memeriksa hasil create yang responsnya hilang.
  fix: Selaraskan Elements row dengan `GET /:poSlug/shipments`. Nyatakan shipment detail sebagai read tambahan untuk edit, jika diperlukan. Gunakan daftar endpoint yang sama pada Verification AC17.

- id: F5
  severity: medium
  rule: BR9, BR10
  path: docs/plans/2026-11-25-mutation-outcome-states.md:304
  evidence: Plan memisahkan promise refresh dari mutation, tetapi belum mendefinisikan hasil refresh yang tertunda offline. Primitive existing memakai `refetchQueries(..., { throwOnError: true })` (`apps/web/src/features/purchase/tracking/use.tracking.ts:173`). TanStack tetap mengembalikan promise fulfilled untuk query berstatus `paused` (`node_modules/.bun/@tanstack+query-core@5.104.0/node_modules/@tanstack/query-core/src/queryClient.ts:523`). Akibatnya, `Muat Ulang` saat offline dapat dianggap sukses dan menghapus notice tanpa memperoleh data baru.
  fix: Definisikan “fresh” sebagai read yang benar-benar selesai sukses. Jangan menghapus notice untuk refresh paused, dibatalkan, atau belum dijalankan. Tambahkan Verification offline pada AC13 dan AC14.

- id: F6
  severity: medium
  rule: FQ02, feature-plan Checklist L007
  path: docs/plans/2026-11-25-mutation-outcome-states.md:283
  evidence: T9/T10 mencantumkan AC6 dan AC12, tetapi keduanya menjalankan tes hook/service. T12 tidak mencantumkan AC6 atau AC12. Padahal kriteria tersebut mensyaratkan toast tunggal, sheet tertutup, dan notice pada detail yang tetap hidup. Tes detail existing juga memalsukan sheet (`apps/web/src/test/purchase/tracking/tracking-detail.test.tsx:41`). Tes hook tidak membuktikan wiring antarkomponen tersebut. Race tutup dan resend dalam giliran event yang sama juga belum disebut.
  fix: Tambahkan Verification UI eksplisit untuk AC6 dan AC12 pada T12. Uji hand-off hasil simpan ke detail setelah sheet unmount. Tambahkan race resend versus close/confirm-close sebelum render pending berikutnya.

- id: F7
  severity: low
  rule: -
  path: docs/plans/2026-11-25-mutation-outcome-states.md:42
  evidence: Contoh codebase F2 melewati validasi service. `readResponse` melempar `ApiClientError(500)` sebelum `result.qc_incoming.code` dibaca (`apps/web/src/features/purchase/tracking/tracking.service.ts:44`; `tracking.service.ts:147`). Klaim F5 bahwa kegagalan refresh tidak memiliki notice juga terlalu luas. Notice sudah muncul pada detail dan section (`tracking-detail.tsx:76`; `tracking-shipments-section.tsx:115`), termasuk sesudah invalidation.
  fix: Koreksi jalur error F2. Batasi F5 pada ketiadaan pesan yang mengaitkan kegagalan refresh dengan commit terkonfirmasi. Catat seluruh notice existing yang perlu dikoordinasikan.

- id: F8
  severity: low
  rule: feature-plan §Steps 2
  path: docs/architecture/0013-mutation-outcome-states.md:24
  evidence: ADR menambah classifier, key layer, outcome layer, dan hand-off refresh, tetapi tidak memiliki diagram. `feature-plan/SKILL.md:63` mewajibkan diagram struktur, dependensi, dan request flow untuk perubahan platform. Diagram pada `ui.md` hanya menggambarkan perpindahan layar.
  fix: Tambahkan diagram dependensi dan request flow pada ADR. Tunjukkan batas mutation, refresh, pemilik pending state, dan pemeriksaan identitas.

Coverage: Ketiga target dibaca penuh dalam potongan maksimal 150 baris. AGENTS.md, CLAUDE.md, dan product context diperiksa. Klaim codebase F1–F14 dibandingkan dengan sumber wajib serta service, scope, route, middleware, komponen, dan tes pendukung. AC1–AC19, BR1–BR14, AB1–AB4, ownership, dependencies, REQUIRED SKILL, Verification, dan glob Vitest diperiksa. Semua nama tes yang direncanakan cocok dengan suite-nya. FS12/FQ08 diperiksa sebagai aturan baru yang direncanakan melalui T5. Referensi praktik diperiksa pada [Stripe](https://docs.stripe.com/error-low-level), [TanStack](https://tanstack.com/query/v5/docs/framework/react/guides/invalidations-from-mutations), dan [IETF](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/).

- Idempotency: **found** — F1–F3. AC8/AB4 juga secara eksplisit menerima key baru setelah penutupan; cap kuantitas tidak menjamin deduplikasi.
- Race conditions: **found** — F2, F3, F6. Double resend sudah dijadwalkan pada T9.
- N+1: **not found** — refresh memakai query kolektif; T10 mensyaratkan exact service calls.
- A01 Access control / API1 / API5 / API7: **found** — F2–F3 pada identitas dan perubahan akses. Tenant isolation **n/a**, sesuai S09.
- A02 Misconfiguration / API8: **not found** — opsi additive mempertahankan transport existing.
- A03 Supply chain: **n/a** — tidak ada perubahan dependency.
- A04 Cryptography: **not found** — UUID existing dipertahankan; tidak ada penyimpanan token baru.
- A05 Injection: **not found** — tidak ada rancangan HTML mentah, SQL, atau interpolasi URL baru.
- A06 Insecure design / API6: **found** — F1–F3.
- A07 Authentication / API2: **found** — F2.
- A08 Data integrity: **found** — F1–F3 dapat memutus perlindungan replay.
- A09 Logging and alerting: **n/a** — tidak ada perubahan logging atau alerting.
- A10 Exceptional conditions: **found** — F1 dan F5.
- API3 Object properties: **not found** — payload memakai kontrak existing; backend tetap menghitung dan memeriksa kewenangan.
- API4 Resource consumption: **not found** — retry mutation tetap nol; guard double resend direncanakan.
- API9 Inventory: **n/a** — tidak ada endpoint baru.
- API10 Third-party APIs: **n/a** — tidak ada integrasi eksternal baru.

Limitations: Review statis untuk commit `54cef0612c9ba31b6195d5fe86fd205d727558be`. Implementasi baru belum tersedia. Tidak ada file diubah, tes dijalankan, atau gate dijalankan. Perilaku runtime dan visual belum dibuktikan.
## Dispositions (author)

| Finding | Disposition | Evidence and fix |
|---|---|---|
| F1 (high) | Accepted; rule change approved by the user | Limiter before routes (`apps/api/src/app.ts:93-98`); replay before `command.run` (`tracking.service.ts:420-438`). BR7 rewritten: only post-replay codes, listed per caller, unlock the form; 429 keeps the uncertain state. New F15, AC11 changed, AC20 added, ADR item 7 |
| F2 (high) | Accepted | `retryer.ts:249-255` pauses then runs `mutationFn`. BR6 text: identity compared at each send; N4: identity read inside `mutationFn` and `isCurrent` passed to `apiFetch`; AC9 offline variant; ADR item 6 |
| F3 (high) | Accepted; new rule approved by the user | `tracking-detail.tsx:142-144` unmounts the body. BR15: `TrackingDetail` owns the pending attempt; AC21, AC22; N5; ADR item 8; ui.md "Terminal read while uncertain" |
| F4 (medium) | Accepted | ui.md Elements row and BR13 now name `GET /:poSlug/shipments`; edit adds the shipment read; AC17 |
| F5 (medium) | Accepted | `queryClient.ts:523-525` resolves a paused query. BR9 defines a fresh refresh; N4; AC13, AC14 offline variants; ADR item 9 |
| F6 (medium) | Accepted | T12 Verification adds AC6, AC12, AC21 with the detail and the real sheet, and the resend-versus-close race |
| F7 (low) | Accepted | F2 corrected (`tracking.service.ts:44-48` `readResponse` → `ApiClientError(500)`); F5 narrowed and names the existing notices (`tracking-detail.tsx:76`, `tracking-shipments-section.tsx:115`) |
| F8 (low) | Accepted | ADR 0013 gets a dependency diagram and a request-flow sequence diagram |

Fix commit: 06e15f2ea. Candidate lessons: (1) a resend rejection before the replay check does not resolve an
uncertain write; (2) `refetchQueries` resolves for a paused query. Record them as lessons with the fix commit when
the implementation confirms the cause (L032).
