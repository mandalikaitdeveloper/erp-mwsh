import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
}));

import { apiFetch } from "@/lib/api";
import * as myTasksService from "@/features/warehouse/my-tasks/my-tasks.service";

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => {
    apiFetchMock.mockReset();
});

describe("myTasksService.count (BR17, C8)", () => {
    it("GETs /warehouse/my-tasks/count with no other call and returns the counts the API sends", async () => {
        apiFetchMock.mockResolvedValueOnce({ transfer: 1 } as never);

        const result = await myTasksService.count();

        expect(apiFetchMock.mock.calls).toEqual([["/warehouse/my-tasks/count"]]);
        expect(result).toEqual({ transfer: 1 });
    });

    it("returns an answer without an absent field as it is (AB3: no count of another scope)", async () => {
        apiFetchMock.mockResolvedValueOnce({ opname: 2 } as never);

        const result = await myTasksService.count();

        expect(result).toEqual({ opname: 2 });
        expect(result.transfer).toBeUndefined();
    });
});
