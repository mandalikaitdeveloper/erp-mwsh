import type { ResponseQCInternalBatchSuggestionDTO } from "@erp/shared/qc/incoming/incoming.schema";

// The states of "Nomor tanpa batch" (final-decision BR57–BR59). useInternalBatchSuggestion (use.incoming.ts) sends the events
// and runs the reads; this file holds no side effect.

/** The read of the current activation. At most one read of an activation runs at a time. */
export type SuggestionRead =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "answered"; answer: ResponseQCInternalBatchSuggestionDTO }
  | { status: "failed" };

/**
 * `inactive`: no marked line, a closed dialog, or no date: no read. `held`: an attempt holds the number it sent (FS12): no read,
 * no fill. `active`: the field shows and the activation reads.
 */
export type SuggestionPhase = "inactive" | "held" | "active";

export type SuggestionState = {
  phase: SuggestionPhase;
  /** Bumped per activation. Only the end of a read of the current activation changes the state. */
  activationId: number;
  /** The query key of the last activation or hold; null before the first one. */
  key: string | null;
  /** The session scope of the last activation: a new scope ends the edit. */
  scope: string;
  read: SuggestionRead;
  /** Set only by the change handler of the field. A new scope, a reset, and a replacement answer end it; a new date keeps it (AC79). */
  userEdited: boolean;
  /** The number refused with QC_INTERNAL_BATCH_TAKEN, until an answer replaces it, an edit, a reset, or a new key (BR59). */
  pendingRefusal: string | null;
};

export type SuggestionEvent =
  /** The field is live and no attempt holds it: the first mark, a mark after an unmark, a reopen, a new date or scope, a release. */
  | { type: "show"; key: string; scope: string }
  /** No marked line, a close, an unmount. */
  | { type: "deactivate" }
  /** A send holds the number (FS12). */
  | { type: "hold"; key: string }
  /** "Coba Lagi" or a replacement: a new read in the current activation, unless one runs. */
  | { type: "read" }
  | { type: "refuse"; number: string }
  | { type: "answer"; activationId: number; answer: ResponseQCInternalBatchSuggestionDTO }
  | { type: "fail"; activationId: number }
  | { type: "edit" }
  /** A reset of the form; `edited` is true when the reset puts a number (the values of a kept attempt). */
  | { type: "reset"; edited: boolean };

const IDLE: SuggestionRead = { status: "idle" };
const LOADING: SuggestionRead = { status: "loading" };

export const initialSuggestionState = (scope: string, edited: boolean): SuggestionState =>
  ({ phase: "inactive", activationId: 0, key: null, scope, read: IDLE, userEdited: edited, pendingRefusal: null });

/** A new key ends a pending refusal; a new session scope also ends the edit. */
function activate(state: SuggestionState, key: string, scope: string): SuggestionState {
  const newScope = scope !== state.scope;
  return {
    ...state,
    phase: "active",
    activationId: state.activationId + 1,
    key,
    scope,
    read: LOADING,
    userEdited: newScope ? false : state.userEdited,
    pendingRefusal: newScope || key !== state.key ? null : state.pendingRefusal,
  };
}

export function suggestionTransition(state: SuggestionState, event: SuggestionEvent): SuggestionState {
  switch (event.type) {
    case "show":
      if (state.key === event.key && state.phase === "active") return state;
      // A held attempt that had an answer keeps it at its release; one without an answer reads again.
      if (state.key === event.key && state.phase === "held" && state.read.status === "answered") return { ...state, phase: "active" };
      return activate(state, event.key, event.scope);
    case "deactivate":
      return state.phase === "inactive" ? state : { ...state, phase: "inactive", read: IDLE };
    case "hold": {
      const sameKey = state.key === event.key;
      return {
        ...state,
        phase: "held",
        key: event.key,
        read: sameKey && state.read.status === "answered" ? state.read : IDLE,
        pendingRefusal: sameKey ? state.pendingRefusal : null,
      };
    }
    case "read":
      return state.phase !== "active" || state.read.status === "loading" ? state : { ...state, read: LOADING };
    case "refuse":
      return state.phase !== "active" ? state : { ...state, pendingRefusal: event.number };
    case "answer":
    case "fail": {
      if (state.phase !== "active" || state.activationId !== event.activationId || state.read.status !== "loading") return state;
      if (event.type === "fail") return { ...state, read: { status: "failed" } };
      // A successful read goes over a refused value and ends both flags.
      const replaces = state.pendingRefusal !== null;
      return {
        ...state,
        read: { status: "answered", answer: event.answer },
        userEdited: replaces ? false : state.userEdited,
        pendingRefusal: null,
      };
    }
    case "edit":
      return { ...state, userEdited: true, pendingRefusal: null };
    case "reset":
      return { ...state, userEdited: event.edited, pendingRefusal: null };
  }
}

/**
 * What goes into the field, or null to leave it. An edited or held field stays. An untouched field shows the answer of the
 * current activation, and is empty while that read runs, after it fails, and while the field is inactive.
 */
export function fieldTarget(state: SuggestionState): string | null {
  if (state.phase === "held" || state.userEdited) return null;
  return state.phase === "active" && state.read.status === "answered" ? state.read.answer.number ?? "" : "";
}
