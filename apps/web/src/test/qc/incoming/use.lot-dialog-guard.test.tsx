/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type BlockerOptions = { shouldBlockFn: () => boolean; enableBeforeUnload: () => boolean };
const blocker = { status: "idle" as "idle" | "blocked", proceed: vi.fn(), reset: vi.fn() };
let options: BlockerOptions;
vi.mock("@tanstack/react-router", () => ({
  useBlocker: (given: BlockerOptions) => { options = given; return blocker; },
}));

import { useLotDialogGuard } from "@/features/qc/incoming/use.lot-dialog-guard";

const onClose = vi.fn();
const changeLot = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  blocker.status = "idle";
});

const mountGuard = (state: { dirty?: boolean; uncertain?: boolean; busy?: boolean } = {}) =>
  renderHook((props: { dirty?: boolean; uncertain?: boolean; busy?: boolean }) =>
    useLotDialogGuard({ dirty: false, uncertain: false, busy: false, onClose, ...props }), { initialProps: state });

describe("useLotDialogGuard (D5, DS-O05, DS-M07)", () => {
  it("closes and changes the lot at once when nothing was entered", () => {
    const { result } = mountGuard();

    act(() => result.current.requestClose());
    act(() => result.current.requestLot(changeLot));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(changeLot).toHaveBeenCalledTimes(1);
    expect(result.current.discard.open).toBe(false);
  });

  it("asks before a close with unsaved entries; 'Batal' keeps the dialog and 'Buang' closes it", () => {
    const { result } = mountGuard({ dirty: true });

    act(() => result.current.requestClose());
    expect(result.current.discard).toMatchObject({ open: true, uncertain: false });
    expect(onClose).not.toHaveBeenCalled();
    act(() => result.current.discard.onOpenChange(false));
    expect(result.current.discard.open).toBe(false);
    expect(onClose).not.toHaveBeenCalled();

    act(() => result.current.requestClose());
    act(() => result.current.discard.onConfirm());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(result.current.discard.open).toBe(false);
  });

  it("asks before a lot change with unsaved entries; only 'Buang' changes the lot, and the dialog stays", () => {
    const { result } = mountGuard({ dirty: true });

    act(() => result.current.requestLot(changeLot));
    expect(result.current.discard.open).toBe(true);
    act(() => result.current.discard.onOpenChange(false));
    expect(changeLot).not.toHaveBeenCalled();

    act(() => result.current.requestLot(changeLot));
    act(() => result.current.discard.onConfirm());
    expect(changeLot).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(result.current.discard.open).toBe(false);
  });

  it("guards the entries of the next lot too, after 'Buang' changed the lot", () => {
    const { result, rerender } = mountGuard({ dirty: true });
    act(() => result.current.requestLot(changeLot));
    act(() => result.current.discard.onConfirm());

    rerender({ dirty: false });
    expect(options.shouldBlockFn()).toBe(false);
    rerender({ dirty: true });

    expect(options.shouldBlockFn()).toBe(true);
    expect(options.enableBeforeUnload()).toBe(true);
    act(() => result.current.requestClose());
    expect(result.current.discard.open).toBe(true);
    act(() => result.current.discard.onConfirm());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(changeLot).toHaveBeenCalledTimes(1);
  });

  it("an uncertain save asks 'Tutup tanpa memastikan status?' on a close, and no lot change starts", () => {
    const { result } = mountGuard({ uncertain: true });

    act(() => result.current.requestLot(changeLot));
    expect(result.current.discard.open).toBe(false);
    expect(changeLot).not.toHaveBeenCalled();

    act(() => result.current.requestClose());
    expect(result.current.discard).toMatchObject({ open: true, uncertain: true });
    act(() => result.current.discard.onConfirm());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a running save ignores a close and a lot change, and its navigation question names the unknown status", () => {
    blocker.status = "blocked";
    const { result } = mountGuard({ dirty: true, busy: true });

    act(() => result.current.requestClose());
    act(() => result.current.requestLot(changeLot));

    expect(result.current.discard.open).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
    expect(changeLot).not.toHaveBeenCalled();
    expect(options.shouldBlockFn()).toBe(true);
    expect(result.current.leave).toMatchObject({ open: true, uncertain: true });
  });

  it("a navigation with unsaved entries asks first; 'Batal' stays and 'Buang' leaves", () => {
    const { result, rerender } = mountGuard({ dirty: true });
    expect(options.shouldBlockFn()).toBe(true);
    blocker.status = "blocked";
    rerender({ dirty: true });
    expect(result.current.leave).toMatchObject({ open: true, uncertain: false });

    act(() => result.current.leave.onOpenChange(false));
    expect(blocker.reset).toHaveBeenCalledTimes(1);
    act(() => result.current.leave.onConfirm());
    expect(blocker.proceed).toHaveBeenCalledTimes(1);
    expect(options.shouldBlockFn()).toBe(false);
  });
});
