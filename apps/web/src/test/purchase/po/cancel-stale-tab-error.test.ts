import { expect, test, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";

// T17 (BR16, DD2, AC36 web half): the stale-tab 422 holds one detail on the path ["root"]. Both the old and the new
// cancel dialog feed it to handleApiFormError, which puts the reload message in the form root.
test("the BR16 422 of a stale tab maps to the form root", () => {
    const message = "Halaman sudah usang. Muat ulang halaman, lalu ulangi pembatalan.";
    const error = new ApiClientError(422, message, { code: "VALIDATION_ERROR", message, details: [{ path: ["root"], message }] });
    const setError = vi.fn();
    const onUnmappedIssue = vi.fn();

    expect(handleApiFormError(error, setError, { onUnmappedIssue })).toBe(true);
    expect(setError.mock.calls).toEqual([["root", { type: "server", message }]]);
    expect(onUnmappedIssue).not.toHaveBeenCalled();
});
