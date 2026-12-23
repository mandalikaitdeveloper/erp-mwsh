import { fireEvent } from "@testing-library/react";
import { onTestFinished, vi } from "vitest";

/**
 * A slow computer: a timer of 0 ms is due already when the running task ends, so it runs before each render that waits in the queue
 * of the React scheduler (setImmediate in Node). nextTick has that place. Call this before the save.
 */
export function rendersAfterTimers() {
  const later = globalThis.setTimeout;
  const spy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void, delay?: number) => (delay ? later(run, delay) : process.nextTick(run))) as typeof setTimeout);
  onTestFinished(() => { spy.mockRestore(); });
}

/**
 * A click of a user: a browser keeps `window.event` through the microtasks of the listener, so React renders each update there at once,
 * also the one before react-hook-form shows its errors. `fireEvent` cannot show that, because the test is still on the stack.
 */
export function rendersInSubmitEvent() {
  const before = Object.getOwnPropertyDescriptor(window, "event");
  Object.defineProperty(window, "event", { configurable: true, get: () => new Event("submit") });
  onTestFinished(() => {
    if (before) Object.defineProperty(window, "event", before);
    else Reflect.deleteProperty(window, "event");
  });
}

/** Each order in which the errors of a refused save can reach the screen. */
export const RENDER_ORDERS = [["a slow computer", rendersAfterTimers], ["the submit event", rendersInSubmitEvent]] as const;

/** A click of a user moves the focus to the button first, so a check of the focus after it proves the move. */
export function clickWithFocus(button: HTMLElement) {
  button.focus();
  fireEvent.click(button);
}
