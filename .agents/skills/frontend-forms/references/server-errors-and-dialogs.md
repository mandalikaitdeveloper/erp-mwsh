# Frontend forms — server errors, dialogs, unsaved changes

Rules: FF06, FD03, FT03, FU04.

## 5. Server errors (FF06)

`apiFetch` throws `ApiClientError(status, message, body)` for every non-2xx (FD03). A backend
validation error has status 400 (or 422) and `body.details: [{ path, message }]`.

`handleApiFormError` (`@/lib/utils/error`, real code) maps the details onto react-hook-form:

```ts
export function handleApiFormError<T extends FieldValues>(
    error: unknown,
    setError: UseFormSetError<T>,
    options?: {
        onUnmappedIssue?: (message: string) => void;
        mapPath?: (path: string | Array<string | number>) => Path<T> | null;
    },
): boolean
```

- It returns `false` (and does nothing) unless the error is an `ApiClientError` with status
  400 or 422 and an array `details`. It narrows the body with type guards (FT03).
- Each issue: the path (`"lines.0.qty"` or `["lines", 0, "qty"]`) becomes a dotted field name.
  `mapPath` renames it. A `null` from `mapPath` does not skip the issue: the helper falls back to
  the issue path. The field gets `setError(path, { type: "server", message })`.
- A path goes to `setError` when every dotted segment is non-empty. This also holds when the form
  shows no field for it. The user then sees no message.
- An empty path, or a path with an empty segment (`"items..qty"`), goes to `onUnmappedIssue`.
  Without that option, the helper drops the issue.
- A detail can name a field that the form does not show. `mapPath` cannot send it to the form
  message: a non-null result goes to `setError`, and `null` falls back to the issue path. Read the
  details before the call and send that message to `setServerError` (example below).
- It returns `true` when it handled at least one issue.

Use the return value for the rest. For an S11 write, classify the result first with
`frontend-api-client/references/client.md` → Mutation outcome states. When the outcome stays uncertain,
follow DS-M07. When it is a confirmed failure, apply the operation's own handling first (for example
the `STALE_VERSION` message of the form). Use the example and the FF06 table below for the rest.

The FF06 fallback:

```ts
} catch (err) {                                    // setErrorToast = useSetAtom(errorAtom)
    // A detail for a field that the form does not show goes to the form message.
    const hidden = hiddenFieldMessage(err, ["supplier_id"]);   // local helper: narrows err.body.details (FT03)
    if (hidden) setServerError(hidden);
    const handled = handleApiFormError(err, form.setError, {
        onUnmappedIssue: (message) => setServerError(message),        // form message (FF06)
    });
    if (!handled && err instanceof Error) setErrorToast({ message: err.message });  // errorAtom toast (FF06)
}
```

The helper narrows the body with type guards (FT03):

```ts
const hiddenFieldMessage = (err: unknown, hiddenFields: readonly string[]): string | null => {
    if (!(err instanceof ApiClientError) || typeof err.body !== "object" || err.body === null) return null;
    const details: unknown = "details" in err.body ? err.body.details : undefined;
    if (!Array.isArray(details)) return null;
    for (const issue of details) {
        if (typeof issue !== "object" || issue === null || !("path" in issue) || !("message" in issue)) continue;
        const path = Array.isArray(issue.path) ? issue.path.join(".") : String(issue.path);
        if (hiddenFields.includes(path) && typeof issue.message === "string") return issue.message;
    }
    return null;
};
```

| Case | Where it shows |
|---|---|
| 400 / 422 detail with a field path | Under the field |
| Detail path that is not a form field | `mapPath` to the right field. With no field for it, the form message: read the details first (above). An empty path: `onUnmappedIssue` → form message (FF06) |
| 409, 403, 4xx without details | `errorAtom` toast (FF06). An S11 write classifies a 4xx without a body through the outcome layer first (FS12) |
| 429 | `errorAtom` toast; the legacy `FetchError` uses the text "Anda terlalu sering melakukan permintaan, coba lagi setelah 5 menit" |
| 5xx, network | `errorAtom` toast; fields untouched. For an S11 write, the outcome layer classifies it first (FS12; `frontend-api-client/references/client.md` → Mutation outcome states) |

- `errorAtom` and `notificationAtom` live in `@/shared/store`. `ErrorToastProvider` and
  `NotificationToastProvider` (`@/components/providers`) render them with `sonner`. Features
  set the atom with `useSetAtom(errorAtom)`; they do not call `toast()` from a hook.
- `FetchError` (`@/lib/utils/error`) is the legacy helper for the old axios shape; new code uses
  `handleApiFormError` plus `errorAtom`.
- Backend messages are shown as they come; the backend writes them for users. Never render a
  stack trace (FS06).
- A 401 never reaches the form: `apiFetch` refreshes once, retries, and clears the session on
  failure (`frontend-auth`).

## 6. Forms in dialogs

- The parent owns `open` and the edited `id` (`id === null` = create). The dialog component
  owns the form.
- The form stays mounted; a `useEffect` on `open` calls `form.reset(...)` with the loaded
  record or the empty values (accepted effect, FT05). While the record loads, the submit
  button shows "Memuat..." and stays disabled.
- Close automatically only after `mutateAsync` resolves. A rejected mutation keeps the dialog open with the
  errors on the fields. A manual close follows DS-M07 while an outcome is uncertain.
- On close, the parent clears the edited id: `onOpenChange={(open) => { setFormOpen(open); if (!open) setEditId(null); }}`.
- A dialog with an idempotency key resets the key on open, except while an outcome is uncertain (FS12, `form-component.md`).
- A confirmation without fields uses `ConfirmDialog`. A notice with one action uses
  `DialogAlert` (`@/components/ui/dialog/dialog.alert`).

## 7. Unsaved changes

The PO form has the first page guard (`features/purchase/po/use.po-unsaved-guard.ts`).
For a long page form with changed data (DS-O05), use `useBlocker` from `@tanstack/react-router`.
Show its question in a shadcn `Dialog`. Never use `window.confirm`. The recipe below is the page
recipe; a side panel uses the panel guard at the end of this section.

```tsx
const isDirty = form.formState.isDirty && !form.formState.isSubmitSuccessful;
const blocker = useBlocker({
    shouldBlockFn: () => true,
    enableBeforeUnload: isDirty,
    disabled: !isDirty,
    withResolver: true,
});

<Dialog open={blocker.status === "blocked"}>
    <DialogContent>
        <DialogTitle>Perubahan belum disimpan</DialogTitle>
        <DialogDescription>Tinggalkan halaman tanpa menyimpan?</DialogDescription>
        <DialogFooter>
            <Button variant="outline" onClick={() => blocker.reset?.()}>Batal</Button>
            <Button variant="destructive" onClick={() => blocker.proceed?.()}>Tinggalkan</Button>
        </DialogFooter>
    </DialogContent>
</Dialog>
```

- Checked in react-router 1.170 `useBlocker.d.ts`: `shouldBlockFn`, `enableBeforeUnload`,
  `disabled`, `withResolver`, and the resolver `status` / `proceed` / `reset`.
- The browser shows its own dialog only for a tab close (`enableBeforeUnload`); it cannot be
  styled.
- Add the guard to long page forms and to side-panel forms (DS-F04, DS-O05), not to a confirmation `Dialog`.
- A side panel with changed data asks "Buang perubahan?" with `[Batal] [Buang]` (DS-O05).
  It asks on a close ("Batal", Esc, outside click) and on in-app navigation.
- Send `onOpenChange(false)` of the `Sheet` and the "Batal" button to one close handler.
- In that handler, apply DS-M07 first: while a save outcome is uncertain, ask the close question of DS-M07.
- Otherwise call `guard.requestClose()`. It closes a clean panel at once and asks "Buang perubahan?" for a changed one.
  Example: `closePanel` in `features/item/issuance/catat/catat-panel.tsx`.
- Use `usePanelGuard` (`@/hooks/use-panel-guard.ts`). It covers the close, in-app navigation, and a tab close.
  Example of the two questions: `ItemPanelGuardDialogs` (`features/item/components/item-panel-guard-dialogs.tsx`).
