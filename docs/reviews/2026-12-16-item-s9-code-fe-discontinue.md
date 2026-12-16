Reviewer: codex:gpt-6-luna, effort low (user, start bundle 2026-12-16), cli `codex exec -s read-only`, detached review checkouts; `git status --short` empty after each round.

# fe-discontinue CODE r1 (reviewed 8eddad5af), codex:gpt-6-luna low, cli read-only
## Slice fd1
Verdict: REVISE  
Summary: [Certain] Ada temuan pada siklus kunci idempotensi Work Order: kegagalan dengan hasil yang belum pasti dapat diikuti pengiriman ulang memakai kunci baru. Bukti gate security T13 juga belum tersedia, sehingga penyelesaian gate tersebut belum dapat dipastikan.

Findings:
- id: F1
  severity: high
  rule: FS10, FS12
  path: apps/web/src/features/forecast/discontinue/use.discontinue-material.ts:61
  evidence: Setelah panggilan pertama gagal, `lastPayloadKeyRef` tetap mencatat payload. Jika payload berubah, hook mengganti `idempotency_key` pada baris 62. Untuk kegagalan yang mungkin terjadi setelah server menyimpan perubahan, pengiriman ulang dengan payload berubah dapat membuat perintah baru, bukan replay dengan kunci dan payload semula. Hook juga hanya menampilkan error toast (`onError`, baris 75), tanpa state uncertain atau pengiriman ulang yang mempertahankan payload.
  fix: Gunakan outcome layer untuk menyimpan kunci dan payload saat hasil tidak pasti, membuat form read-only, dan mengirim ulang hanya dengan pasangan yang sama. Ganti kunci hanya setelah kegagalan terkonfirmasi atau saat dialog baru dibuka.
- id: F2
  severity: medium
  rule: -
  path: docs/reviews/2026-12-16-item-s9b-fe-security.md
  evidence: Berkas bukti yang diwajibkan T13 tidak ditemukan. Checklist review meminta bukti security untuk perubahan production source di `apps/web/src/`.
  fix: Lengkapi T13, simpan bukti security pada path tersebut, dan pastikan ledger mencatat hasilnya.

## Slice fd2
Verdict: REVISE  
Summary: [Certain] Satu masalah UI mengubah periode kerugian saat dialog terbuka, sehingga judul periode dapat berbeda dari periode yang diminta ke API. Cakupan otorisasi yang terlihat pada slice dan penggunaan tipe bersama tampak sesuai.

Findings:
- id: F1
  severity: medium
  rule: FD09
  path: apps/web/src/features/forecast/discontinue/components/fg-tab.tsx:20
  evidence: `LossDialog` menerima `period={period}` dari state halaman, sementara dialog tetap terbuka saat periode berubah. `useDiscontinueLoss` menerima periode tersebut; judul dialog juga memformat periode terkini (`loss-dialog.tsx:81`). Akibatnya, respons dapat berasal dari periode baru meskipun dialog dibuka untuk periode sebelumnya.
  fix: Simpan `{ row, period }` saat pengguna membuka dialog kerugian, lalu gunakan periode tersimpan untuk query dan judul.

## Slice fd3
Verdict: REVISE  
Summary: **[Certain]** Work Order saves can report a finalization skip with the wrong reason: the backend emits `RM_PERIOD_FINALIZED`, while the frontend labels only `ITEM_PERIOD_FINALIZED`. **[Certain]** The new tests use the item code as their fixture, so they do not catch that mismatch. Tests were not run.

Findings:
- id: F1
  severity: medium
  rule: FT02
  path: apps/web/src/features/forecast/discontinue/discontinue.labels.ts:15
  evidence: `DISCONTINUE_SKIP_LABELS` maps `ITEM_PERIOD_FINALIZED` but has no `RM_PERIOD_FINALIZED`. The current backend branch at `apps/api/src/modules/application/forecast/discontinue/material/material.service.ts:234-235` returns `"RM_PERIOD_FINALIZED"` for finalized periods. The dialog indexes the map with `item.code` at `work-order-save-dialog.tsx:40`, so that response renders an undefined reason. The test fixture at `work-order-save-dialog.test.tsx:51` uses `ITEM_PERIOD_FINALIZED`, missing the actual response case.
  fix: Align the frontend label and shared response contract with the backend code, or update the backend to emit the planned item code. Add a regression case using the code the endpoint actually returns.

## Dispositions
| Slice | Finding | Disposition |
|---|---|---|
| fd1 | F1 (high) | accepted — pre-existing on this hook (lines not in the diff) but a FS10/FS12 anti-pattern (`frontend-dev-flow/references/anti-patterns.md:46`); fix on this branch (memory: no deferred follow-ups): adopt the outcome layer `@/hooks/use-command-outcome` for the Work Order save |
| fd1 | F2 (medium) | rejected — the evidence file exists at the ownership path `docs/reviews/2026-12-16-item-s9b-fe-discontinue-security.md` (S9b Ownership row); the T13 cell names `-fe-security.md`, a plan typo that the records task corrects; check:security reads any `*-security.md` with the skill name |
| fd2 | F1 (medium) | accepted — pin `{ row, period }` when the loss dialog opens; also fix the missing space before the period in the dialog description (`loss-dialog.tsx`, `—${…}`, introduced by T12; found by the orchestrator) |
| fd3 | F1 (medium) | rejected — the contract is `ITEM_PERIOD_FINALIZED` (`packages/shared/src/forecast/discontinue/discontinue.schema.ts:167`, contract lock fb1918047, api.md Contract rule); the backend code in this worktree predates S9b T7, which emits the new code; the fixture follows the contract |

# fe-discontinue CODE r2 (reviewed 01f8e18a1)
## Slice fd1
Verdict: REVISE  
Summary: [Certain] Temuan fd1 sudah ditangani: simpan memakai outcome layer, dan pengiriman ulang mempertahankan kunci serta payload yang sama. Namun, konfirmasi menutup dialog saat status belum pasti tidak membuang percobaan tersimpan, sehingga dialog berikutnya tetap terkunci pada percobaan lama.

Findings:
- id: F1
  severity: medium
  rule: FS12
  path: apps/web/src/features/forecast/discontinue/components/work-order-save-dialog.tsx:147
  evidence: Setelah pengguna mengonfirmasi penutupan, handler hanya memanggil `onClose()`. Ia tidak memanggil `save.discard()`. Slot percobaan milik halaman tetap menyimpan kunci dan payload; hook yang dipasang saat dialog dibuka lagi membaca slot itu, sehingga pengguna tidak dapat memulai simpan baru setelah memeriksa data.
  fix: Pada konfirmasi penutupan, buang percobaan melalui `save.discard()` sebelum memanggil `onClose()`. Tangani kegagalan discard dengan tetap membuka dialog.
- id: F2
  severity: medium
  rule: -
  path: docs/reviews/2026-12-16-item-s9b-fe-discontinue-security.md
  evidence: Penolakan temuan fd1 F2 didukung: berkas bukti ada pada path kepemilikan S9b, `docs/reviews/2026-12-16-item-s9b-fe-discontinue-security.md`.
  fix: Tidak perlu; temuan sebelumnya ditolak dengan bukti yang sesuai.

## Slice fd2
Verdict: APPROVED
Summary: [Certain] Temuan `fd2` sudah diperbaiki: dialog menyimpan periode saat dibuka dan memakai periode itu untuk judul serta query. Delta yang ditinjau tidak menambahkan temuan.

Findings:
- none

## Slice fd3
Verdict: REVISE  
Summary: [Certain] Temuan fd3 ditolak dengan bukti yang sesuai: kontrak bersama menetapkan `ITEM_PERIOD_FINALIZED`. Temuan fd1 F1 dan fd2 F1 sudah diperbaiki. Namun, dialog masih bisa ditutup ketika permintaan pertama sedang berjalan, lalu dibuka kembali untuk mengirim perintah baru sebelum hasil pertama diketahui.

Findings:
- id: F1
  severity: high
  rule: FS10, FS12
  path: apps/web/src/features/forecast/discontinue/components/work-order-save-dialog.tsx:147
  evidence: Saat permintaan sedang berjalan, `close()` menolak penutupan pada baris 71. Namun, konfirmasi penutupan tetap dapat dibuka jika `uncertain` berubah menjadi `true` saat dialog itu masih terbuka. `onConfirm` selalu memanggil `onClose()` tanpa memeriksa `save.isSaving` (baris 147). Komponen induk meng-unmount dialog saat `saveOpen` menjadi `false` (material-tab.tsx:153), sedangkan hook membuat attempt slot baru per instance (use.discontinue-material.ts:48). Jadi, pengguna dapat menutup dialog ketika kirim ulang masih berjalan dan membuka slot baru sebelum jawaban diterima; perintah pertama mungkin sudah tersimpan.
  fix: Nonaktifkan konfirmasi tutup selama `save.isSaving` atau hapus konfirmasi ketika status kembali ke pengiriman. Pertahankan attempt di komponen yang tetap terpasang sampai hasil permintaan diketahui.

## Dispositions
| Slice | Finding | Disposition |
|---|---|---|
| fd1 | F1 (medium) | accepted — merged with fd3 F1 into one fix: the close confirm follows the outcome layer close semantics of `frontend-api-client/references/client.md` |
| fd1 | F2 (medium) | no action — the reviewer confirms the r1 rejection |
| fd2 | – | APPROVED |
| fd3 | F1 (high) | accepted — no close while a send is in flight; the attempt survives the dialog until its outcome is known |

# fe-discontinue CODE r3 (reviewed d6d0a53a7)
## Slice fd1
Verdict: REVISE
Summary: [Certain] Temuan fd1 F1 sudah diperbaiki dengan membuang attempt saat konfirmasi penutupan; temuan fd1 F2 tetap didukung bukti ronde sebelumnya. Delta memperkenalkan masalah baru: attempt slot dipertahankan di halaman, tetapi state pembukaan dialog hanya diinisialisasi sekali, sehingga dialog tidak otomatis terbuka kembali setelah tab Material di-unmount dan dipasang ulang.

Findings:
- id: F1
  severity: medium
  rule: FS12
  path: apps/web/src/features/forecast/discontinue/components/material-tab.tsx:63
  evidence: `saveOpen` hanya membaca `saveSlot.attempt` pada inisialisasi `useState`. Slot memang bertahan di `ForecastDiscontinue`, tetapi `MaterialTab` dapat di-unmount saat tab lain dipilih. Jika attempt tetap ada saat kembali ke tab Material, state baru bernilai `true`; tetapi jika tab Material tetap terpasang dan dialog ditutup, lalu attempt berubah atau menjadi tertahan setelah itu, perubahan slot tidak mengatur ulang `saveOpen`. Pengguna dapat melihat tombol Simpan dan membuka dialog secara manual, sehingga attempt lama tetap dipakai; namun kasus paling konkret adalah setelah dialog ditutup tanpa attempt (misalnya sukses, slot dilepas) lalu submit baru menjadi uncertain ketika tab tersembunyi: saat tab kembali, hook inisialisasi dari slot dan akan membuka. Risiko sebenarnya ialah perubahan slot saat komponen tab tetap mounted tidak disinkronkan. Bisa terjadi saat dialog hasil sukses tetap terbuka, lalu tab disembunyikan: MaterialTab tetap mounted berdasarkan `TabsContent`? Perlu validasi implementasi Tabs: state slot sendiri tidak berubah tanpa dialog event. Maka finding belum terbukti kuat.
- id: F2
  severity: medium
  rule: FS12
  path: apps/web/src/features/forecast/discontinue/components/work-order-save-dialog.tsx:151
  evidence: `save.discard()` dipanggil sebelum `onClose()` dan menolak ketika saving; konfirmasi hanya dapat muncul pada uncertain, sementara close guard menolak `save.isSaving`. Ini menyelesaikan fd1 F1 dan fd3 F1.
  fix: Tidak perlu; catatan review sebelumnya menyatakan temuan fd1 F2 ditolak dengan bukti pada dokumen security S9b.

## Slice fd3
Verdict: REVISE  
Summary: **[Certain]** Temuan fd3 sudah diperbaiki: slot attempt kini bertahan di halaman, dan penutupan ditolak saat pengiriman berlangsung. Namun, pengujian baru tidak membuktikan bahwa attempt tetap terkunci setelah tab Material di-unmount lalu dipasang kembali.

Findings:
- id: F1
  severity: medium
  rule: FS12
  path: apps/web/src/test/forecast/discontinue/components/material-tab.test.tsx:86
  evidence: Tes memasang `MaterialTab` dengan attempt yang sudah ada dan memastikan dialog tampil. Tes tidak mencakup hand-off dari dialog yang ditutup saat hasil belum pasti ke tab Material yang di-unmount lalu dibuka lagi. Perilaku itu penting karena `TabsContent` Material dapat di-unmount saat tab FG dipilih; `useState(() => saveSlot.attempt !== null)` hanya membaca slot saat mount. Belum ada bukti tes bahwa perintah lama tetap ditampilkan dan tidak bisa diganti setelah pergantian tab.
  fix: Tambahkan tes integrasi tingkat halaman yang memulai atau memegang attempt belum pasti, berpindah tab hingga Material di-unmount, lalu kembali dan memastikan dialog memakai payload serta slot yang sama.

## Dispositions
| Slice | Finding | Disposition |
|---|---|---|
| fd1 | F1 (medium) | accepted — the dialog open state follows the page-owned slot (derived from `saveSlot.attempt`, not a one-time `useState` init) |
| fd1 | F2 (medium) | no action — the reviewer confirms the fix and the r1 rejection |
| fd3 | F1 (medium) | accepted — page-level test: hold an uncertain attempt, switch to the FG tab (Material unmounts), switch back, the dialog shows the same payload and slot |

# fe-discontinue CODE r4 (reviewed 45d8c9ece)
## Slice fd1
Verdict: REVISE
Summary: [Certain] Delta fixes fd1 F1: the dialog now opens when a page-owned attempt appears, including after the tab mounts again. The page-level test covers the uncertain-attempt tab switch and resend; I found one new defect in the changed component.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/web/src/features/forecast/discontinue/components/material-tab.tsx:67
  evidence: The comment at lines 64 and 67 is duplicated verbatim. The second comment adds no information and appears to be an accidental duplicate.
  fix: Remove one copy of the comment.

## Slice fd3
Verdict: REVISE  
Summary: **[Certain]** Temuan fd3 F1 sudah diperbaiki: tes halaman mengganti tab saat attempt belum pasti, lalu memastikan dialog mengirim ulang payload dan key yang sama. Delta juga menambahkan pemanggilan `setState` saat render di `MaterialTab`; pola ini berisiko memicu render ulang tambahan dan bertentangan dengan aturan React proyek.

Findings:
- id: F1
  severity: medium
  rule: FT04
  path: apps/web/src/features/forecast/discontinue/components/material-tab.tsx:65
  evidence: `setSaveOpen(true)` dipanggil saat render ketika slot berisi attempt. Perubahan state saat render membuat React mengulang render komponen dan dapat menghasilkan commit ekstra; pembukaan dialog harus mengikuti perubahan slot melalui pola state yang aman, seperti state turunan.
  fix: Hindari pembaruan state selama render. Turunkan status dialog dari slot dan status hasil, atau gunakan pola sinkronisasi yang sesuai tanpa memperbarui state saat render.

## Dispositions
| Slice | Finding | Disposition |
|---|---|---|
| fd1 | F1 (low) | accepted — remove the duplicate comment in material-tab.tsx (cheap, with the fd3 fix) |
| fd3 | F1 (medium) | accepted as a simplification — FT04 (`rules.md:64`) does not forbid a render-time state adjustment and React allows it for derived state, but deriving `open = saveOpen ‖ slot holds an attempt` removes the extra render with no behavior change |

# fe-discontinue CODE r5 (reviewed 15b402b2b)
Verdict: REVISE  
Summary: [Certain] Temuan fd3 F1 masih belum diperbaiki: dialog memakai `useEffect` untuk menyalin perubahan attempt ke state, pola yang dilarang FT05. Temuan fd1 F1 sudah diperbaiki; delta tidak menunjukkan cacat lain.

Findings:
- id: F1
  severity: medium
  rule: FT05
  path: apps/web/src/features/forecast/discontinue/components/material-tab.tsx:67
  evidence: Efek memanggil `setSaveOpen(true)` saat `holdsAttempt` berubah. Ini menyalin state turunan melalui efek, padahal FT05 melarang `useEffect` untuk menurunkan atau menyalin state. Tes `material-tab.test.tsx` mencakup attempt saat mount dan setelah rerender; keduanya mengandalkan pola ini.
  fix: Turunkan status terbuka dari attempt dan status hasil secara langsung, atau ubah alur pemilik attempt agar hasil tetap ditampilkan tanpa efek penyalin state.

## Dispositions
| fd3 (r5) | F1 (medium, FT05) | accepted — no effect: open = saveOpen ‖ slot holds an attempt; the latch that keeps the result visible is set in the event handlers (Simpan, Kirim Ulang), not in an effect or render |

## Round 6 (fix-only, delta 15b402b2b..cc65f4997)
Verdict: APPROVED  
Summary: [Certain] Temuan fd3 F1 sudah diperbaiki: dialog diturunkan saat render dari slot attempt atau state `saveOpen`, tanpa efek penyalin state. Delta tidak menambah cacat yang terlihat; alur attempt dan resend tetap memakai slot serta outcome layer yang sama.

Findings:
- Tidak ada.

