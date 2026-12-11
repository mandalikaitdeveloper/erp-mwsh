# DESIGN review r1 — qc-arrival-single-form

Reviewed commit: e82b6c675 · Reviewer: codex gpt-6-luna, effort high (Orca worker, run run_45cd02a34cae, dispatch ctx_8ca0c076660b) · Author: claude-opus-5-5
Target: docs/modules/purchase/shipment-arrival/

```text
Verdict: REVISE
Summary: [Certain] Rancangan memuat konflik pada aturan akses dan penguncian konkurensi. Desain perlu diperjelas sebelum implementasi.

Findings:
- id: F1
  severity: high
  rule: S01, D14
  path: docs/modules/purchase/shipment-arrival/api.md:39
  evidence: Izin `qc:incoming:create` dan grant kategori `receive` disebut diperiksa sebelum file dibaca, tetapi di alur konkurensi hanya PO, shipment, dan incoming yang dikunci setelah replay dan penyimpanan file. Pada kode sekarang jalur QC `PATCH` hanya mengunci PO lalu incoming (`incoming.service.ts:808-810`), sedangkan cancel mengunci PO → shipment → incoming (`incoming.service.ts:872-876`). Karena desain juga menghapus cancel untuk incoming terkait shipment, kedua jalur perubahan terkait shipment harus memakai lock order konsisten sebelum menyatakan race shipment edit vs Terima Fisik terselesaikan.
  fix: Definisikan lock order dan titik lock pada receive, edit shipment, serta operasi QC; pastikan tiap mutasi yang berlomba mengunci baris shipment terkait dan memvalidasi ulang status.
- id: F2
  severity: medium
  rule: -
  path: docs/modules/purchase/shipment-arrival/README.md:39-106
  evidence: Codebase findings tidak menunjukkan caller terdampak untuk route kedatangan dan `reopenArrivalShipment`; keduanya masih punya caller nyata (`tracking.route.ts`, `tracking.service.ts`, `incoming.service.ts:885`). Klaim reuse arrival lock serta rencana penghapusan helper tidak menginventarisasi dependensi/caller yang harus diputus atau diubah.
  fix: Daftarkan semua caller dan test/fixture dari route serta helper tersebut, beserta perubahan atau penghapusan yang direncanakan.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; seluruh README.md, ui.md, api.md, data.md, flow.md; kedua catalogs SOP dan docs/DESIGN.md; kode tracking arrival, QC patch/cancel/receive, schema/migration constraint dan file-trigger, coverage quantity.
Limitations: Tidak menjalankan tests atau gates; review dokumen dan pembacaan kode statis.
```

## Dispositions

- F1 — accepted. Checked `incoming.service.ts:959-961` (receive: PO → incoming) and `:872-876`
  (cancel: PO → shipment → incoming). flow.md now has a `Lock order` table for every write that
  touches a linked shipment; the receive adds the shipment lock between PO and incoming; api.md
  points to it. No rule changes.
- F2 — accepted. README → Codebase findings now lists `Affected callers`: the arrival route,
  service, contract, and web callers; `reopenArrivalShipment` and its caller; and every test and
  fixture that builds incomings through the arrival service.

Candidate lessons: none new (lock order and caller inventory are covered by existing rules D13 and
the discovery checklist).

# Round 2 — reviewed commit 572fb8a4b (delta e82b6c675..572fb8a4b)

```text
Verdict: REVISE
Summary: F2 fixed. F1 not consistent: the lock rule for every write that touches a shipment has an exception for QC PATCH and cancel.
Findings:
- id: F1
  severity: high
  rule: D14
  path: docs/modules/purchase/shipment-arrival/flow.md:62-70
  evidence: QC PATCH/cancel lock only PO → incoming while receive and shipment edit lock PO → shipment → incoming; the guard does not say the link is re-read after the lock.
  fix: Lock PO → shipment → incoming for QC PATCH/cancel of a linked incoming before refusing, or limit the rule and document why the PO lock is enough.
Coverage: r1 dispositions; delta of README.md, api.md, flow.md; QC receive, cancel, patch lock sites.
```

## Dispositions (round 2)

- F1 — accepted. flow.md: QC `PATCH` and cancel lock PO → shipment (when linked) → incoming, re-read
  `tracking_shipment_id` from the locked row, and refuse before any write. Added why the link cannot
  change inside the transaction (no unlink path after BR10).

# Round 3 — reviewed commit 5b4284cd8 (delta 572fb8a4b..5b4284cd8)

```text
Verdict: APPROVED
Summary: [Certain] Round-2 F1 is fixed: QC PATCH and cancel lock PO → shipment → incoming when linked and re-read the link from the locked row. The delta adds no visible design defect.
Findings:
- No findings.
Coverage: dispositions of rounds 1 and 2; the whole delta 572fb8a4b..5b4284cd8 in flow.md; the unlink claim against BR10.
Limitations: no tests or gates; static review of the delta only.
```

DESIGN loop closed: APPROVED at 5b4284cd8 (3 rounds, cap 5). `git status` of the review worktree was clean after every round.
