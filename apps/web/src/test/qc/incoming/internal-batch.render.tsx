import { useState } from "react";
import { act, renderHook } from "@testing-library/react";
import type { ResponseQCInternalBatchSuggestionDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError } from "@/lib/api";
import { useInternalBatchSuggestion } from "@/features/qc/incoming/use.incoming";
import { signedIn } from "./render-incoming-hook";

// Shared by the hook tests of "Nomor tanpa batch" (use.incoming-internal-batch*.test.tsx). Each test file mocks the service.
export const answer = (number: string | null, stored = false): ResponseQCInternalBatchSuggestionDTO => ({ number, stored });
export const refusal = (status: number, code: string) => new ApiClientError(status, code, { code });

export function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
    return { promise, resolve, reject };
}

export type SuggestionProps = { receivedOn: string | undefined; enabled: boolean; held?: boolean };

/**
 * The field of the dialog holds the value; the hook fills it from the suggestion. Only an event reads (FT05): the mount of a
 * live field is the first mark, and `change` is a change event of the dialog (a mark, an unmark, a new date). A plain
 * `rerender` changes the props only, as a close, a hold, or a release does.
 */
export const mountSuggestion = (initialProps: SuggestionProps) => {
    const { wrapper, store, client } = signedIn(["qc:incoming:receive"]);
    const fills: string[] = [];
    const view = renderHook((props: SuggestionProps) => {
        const [value, setValue] = useState("");
        const fill = (number: string) => {
            fills.push(number);
            setValue(number);
        };
        const suggestion = useInternalBatchSuggestion("inc-1", { held: false, ...props, value, fill });
        // The warehouse types or pastes into "Nomor tanpa batch": the change handler of the field marks the edit.
        const type = (number: string) => {
            setValue(number);
            suggestion.markEdited();
        };
        return { value, setValue, type, suggestion };
    }, { wrapper, initialProps });
    const send = (props: SuggestionProps) => act(() => {
        const { suggestion } = view.result.current;
        if (props.enabled) suggestion.activate();
        else suggestion.deactivate();
    });
    const change = (props: SuggestionProps) => {
        view.rerender(props);
        send(props);
    };
    send(initialProps);
    return { ...view, store, client, fills, change };
};
