/** @vitest-environment jsdom */
import { act, render } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { beforeEach, expect, it, vi } from "vitest";

const { success } = vi.hoisted(() => ({ success: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success } }));

import { NotificationToastProvider } from "@/components/providers/notification";
import { notificationAtom, type NotificationState } from "@/shared/store";

beforeEach(() => { success.mockReset(); });

function show(notification?: NotificationState) {
  const store = createStore();
  render(<Provider store={store}><NotificationToastProvider /></Provider>);
  if (notification) act(() => store.set(notificationAtom, notification));
}

// CODE review R2-6: every QC save sends its toast as a title only (DS-M01).
it("a notification with a title and an empty message shows its title without a description", () => {
  show({ title: "Isi BA BAH-202612-00001 tersimpan", message: "" });
  expect(success.mock.calls).toEqual([["Isi BA BAH-202612-00001 tersimpan", { duration: 4000, description: undefined }]]);
});

it("a notification with a message shows both", () => {
  show({ title: "Ubah Gudang", message: "Gudang berhasil diperbarui" });
  expect(success).toHaveBeenCalledTimes(1);
  expect(success.mock.calls[0]![0]).toBe("Ubah Gudang");
  expect(success.mock.calls[0]![1].description.props.children).toBe("Gudang berhasil diperbarui");
});

it("the empty start value shows nothing", () => {
  show();
  expect(success).not.toHaveBeenCalled();
});
