Reviewer: AGY CLI, gemini-3.8-flash-high, high. Reviewed commit: 20a8516ce.

# DESIGN Review: Commit `20a8516ce`

**Branch:** `docs/compact-fiori-patterns`
**Review Target:** Commit `20a8516ce` (Fiori layout selection, dashboard guidance, screen context extensions)
**Evaluated Artifacts:**
- `.agents/skills/frontend-design/SKILL.md`
- `.agents/skills/frontend-design/references/dashboard.md`
- `.agents/skills/frontend-design/references/floorplans.md`
- `docs/plans/2026-11-25-compact-fiori-patterns.md`
- References checked: `docs/DESIGN.md`, `.agents/skills/design-board/references/wireframe.md`, `apps/web/src/features/purchase/po/components/{po-approval-filter-bar,po-detail-summary}.tsx`

---

## Evaluation Summary

### 1. Lookup by Unique Code (`Initial page`)
Moving the `Initial page` check ahead of the `Object page` in the decision hierarchy solves the shadowing bug where single-object lookups never matched `Initial page`. The added guidance for manual fallback, barcode scanner refocus, and non-match handling is sound and aligns with warehouse scanning ergonomics. However, sentence structure in the error-handling guidance contains syntactic ambiguity (see Finding 3).

### 2. Queue vs. Search (`Worklist` vs. `List report`)
The guidance properly clarifies that screen titles such as "Persetujuan PO" do not determine the floorplan. `PurchaseApprovalFilterBar` demonstrates an approval view with a search input and category filter; under `floorplans.md`, this is explicitly classified as a **List report** because a **Worklist** permits no filter row. The addition of currency and unit grouping rules for Worklist approval items aligns with `po-detail-summary.tsx`.

### 3. Overview Scope (`Overview page` vs. Module Summary)
There is a direct contradiction between `floorplans.md` (which restricts an Overview page strictly to 3+ cards across 2+ modules) and the newly added `dashboard.md`, which labels a single-module warehouse wireframe as an illustrative dashboard / overview example (see Finding 2).

### 4. Wireframe Validity
The wireframe syntax in `dashboard.md` uses valid rows and columns under `.agents/skills/design-board/references/wireframe.md`, but fails to tag interactive link elements with standard tags (`@muted` / `@primary`), leaving the drill-down action indistinguishable from a text box (see Finding 5).

### 5. Writing Standard (ASD-STE100)
Sentence lengths generally adhere to the simplified ASD-STE100 rules (procedural ≤ 20 words, descriptive ≤ 25 words). However, line 164 of `floorplans.md` packs two instructions into a single compound sentence with an ambiguous verb/adjective structure (see Finding 3).

---

## Concrete Findings

### Finding 1
- **Severity:** HIGH
- **File:Line:** `.agents/skills/frontend-design/references/floorplans.md:14` (diff line 96)
- **Issue:** Question 3 in the decision table asks: *"Does the user already have the object open, or create one directly?"* This contradicts `.agents/skills/frontend-design/SKILL.md:65` (*"Opens an object from a list, edits it, or creates one directly"*). When a designer chooses a floorplan for an object view/edit screen, the user at entry does **not** "already have the object open" (opening the screen is what displays the object). Taking this phrasing literally causes designers to answer "No" and incorrectly fall through to `Worklist` or `List report`.
- **Correction:** Align Question 3 with `SKILL.md` and standard Fiori terminology:
  ```markdown
  | 3 | Does the user open an object from a list or URL, edit it, or create one directly? | Object page (or a dialog, see `object-and-form.md`) |
  ```

---

### Finding 2
- **Severity:** MEDIUM
- **File:Line:** `.agents/skills/frontend-design/references/dashboard.md:30` (diff line 71) & `docs/plans/2026-11-25-compact-fiori-patterns.md:210`
- **Issue:** `floorplans.md:150` explicitly restricts the `Overview page` floorplan: *"Use it only with 3 or more cards from 2 or more modules. Otherwise use the module's list page."* Furthermore, `dashboard.md:3-4` correctly distinguishes that *"A role dashboard brings together work across modules. A module summary belongs with the records it explains."* However, `dashboard.md:30` presents `Ringkasan gudang` (solely containing warehouse late deliveries, pending receipts, and overdue shipments from a single module) as *"This illustrative dashboard..."*, and the plan calls it *"The overview example"*. This blurs the boundary between an Overview Page and a Module Summary.
- **Correction:** Clarify in `dashboard.md:30` that `Ringkasan gudang` is an illustrative **module summary** embedded within the warehouse list report, or replace the wireframe with a genuine multi-module role dashboard (e.g., combining Purchasing, QC Incoming, and Warehouse cards).

---

### Finding 3
- **Severity:** MEDIUM
- **File:Line:** `.agents/skills/frontend-design/references/floorplans.md:164` (diff line 158)
- **Issue:** The sentence *"Keep the attempted code available for correction and clear actions for the previous result."* violates ASD-STE100 by packing two separate instructions into one compound sentence. Additionally, the phrase *"clear actions for the previous result"* is syntactically ambiguous: "clear" can be read as an adjective modifying "actions" (i.e. provide obvious actions) or as a verb coordinating with "Keep".
- **Correction:** Separate into two concise, unambiguous imperative sentences:
  ```markdown
  - Show a message when nothing matches. Keep the attempted code available for correction. Clear the previous result and its actions.
  ```

---

### Finding 4
- **Severity:** LOW
- **File:Line:** `.agents/skills/frontend-design/SKILL.md:167` (diff line 32)
- **Issue:** In the reference table under the column `File`, all rows consistently use backticked relative file paths (`` `references/floorplans.md` ``, `` `references/list-and-table.md` ``). The new entry breaks table schema consistency by using a Markdown hyperlink with descriptive text (`[Dashboard cards and KPI summaries](references/dashboard.md)`).
- **Correction:** Revert the first column to match the established table pattern:
  ```markdown
  | `references/dashboard.md` | Choosing metrics, card order, or drill-down destinations for a dashboard or module wireframe |
  ```

---

### Finding 5
- **Severity:** LOW
- **File:Line:** `.agents/skills/frontend-design/references/dashboard.md:37` (diff line 78)
- **Issue:** In the wireframe block, line 37 (`Lihat 12 pengiriman terlambat`) represents an actionable navigation link (as described in line 40: *"identify the destination and filters behind the link"*). Under `.agents/skills/design-board/references/wireframe.md:10-12`, interactive elements should carry tags (e.g. `@muted` or `@primary`) to distinguish them from static text boxes.
- **Correction:** Add the appropriate tag to indicate an interactive navigation control:
  ```wireframe
  Lihat 12 pengiriman terlambat @muted
  ```

---

## Verdict

**REVISE**

## Author dispositions

1. Accepted. Both selection tables now cover opening one object from a list or direct link.
2. Accepted. The example identifies Purchasing and Warehouse as separate sources for three cards.
3. Accepted. The no-match instructions separate correcting the code from clearing the previous result.
4. Adapted. The table displays the relative path and preserves the requested clickable reference.
5. Adapted. Tags are optional in the wireframe grammar. The example now uses the secondary action style.
