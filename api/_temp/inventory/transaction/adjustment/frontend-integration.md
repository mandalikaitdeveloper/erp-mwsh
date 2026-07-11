# Inventory Transaction · Adjustment — Frontend Integration (parent)

Modul Adjustment = koreksi stok formal dengan approval gate. Per-entity scope di-document di `<scope>/frontend-integration.md` masing-masing.

## Sub-scope

- [Adjustment · RM FE Integration](./rm/frontend-integration.md) — 📋 Spec approved · 🚧 BE/FE TBD

## Pattern umum (Adjustment)

Konvensi global → [Inventory Transaction parent FE doc](../frontend-integration.md). Yang spesifik untuk Adjustment:

### State machine

```
DRAFT → PENDING → APPROVED
   │       │         │
   │       │    ┌────┘ (terminal, stock committed)
   │       │    │
   │       ├─→ REJECTED → revise() → DRAFT (revision_count++)
   │       │
   └─→ CANCELLED ←─ from DRAFT/PENDING/REJECTED
```

FE perlu render state-aware UI:

- DRAFT → add/edit/remove items + "Submit" button
- PENDING → waiting indicator (read-only)
- APPROVED → read-only + "Export CSV"
- REJECTED → "Revise" button (creator only) + reject reason shown
- CANCELLED → read-only

### Approval UX

Approve/reject is **MANAGER-only**. FE must:

- Hide approve/reject buttons for non-MANAGER
- Show reject reason input when rejecting
- On approval: confirm dialog (stock will be committed)

### Dual-path awareness

Monitoring adjust (quick-fix) and formal Adjustment coexist. FE should:

- Show both entry points in the UI
- If monitoring adjust fails with 409 (active adjustment), surface link to the active session
- If adjustment create fails with 409 (active count), surface link to the active count session

### Drift guard

On approval, BE may return 409 if stock has drifted since items were added. FE should surface this as a prompt to revise.

### entity_id mapping

Request body uses `entity_id` (not `rm_id`/`fg_id`). RM controller maps `rm_id` → `entity_id` at API boundary — FE sends `rm_id` in the RM scope, route/controller handles the mapping.
