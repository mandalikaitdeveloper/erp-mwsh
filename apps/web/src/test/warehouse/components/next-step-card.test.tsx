/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { WarehouseNextStepDTO } from "@erp/shared/warehouse/next-step.schema";
import { Button } from "@/components/ui/button";
import { NextStepCard } from "@/features/warehouse/components/next-step-card";

const SEND_APPROVAL_FOR_STAF: WarehouseNextStepDTO = {
    code: "APPROVE_SEND",
    label: "Setujui kirim",
    peran: "Kepala Gudang",
    warehouse: { slug: "gfg-sby", name: "Pusat SBY" },
    can_act: false,
    reason: "NO_PERMISSION",
};

const SEND_APPROVAL_FOR_KEPALA: WarehouseNextStepDTO = {
    ...SEND_APPROVAL_FOR_STAF,
    can_act: true,
    reason: null,
};

const OPNAME_DECISION_FOR_STAF: WarehouseNextStepDTO = {
    code: "DECIDE",
    label: "Setujui atau kembalikan",
    peran: "Kepala Gudang",
    warehouse: { slug: "gfg-sby", name: "Pusat SBY" },
    can_act: false,
    reason: "NO_PERMISSION",
};

describe("NextStepCard", () => {
    it("AC23: names the waiting step, its Peran Gudang and Warehouse, and shows a reason with no action button", () => {
        render(<NextStepCard steps={[SEND_APPROVAL_FOR_STAF]} />);

        expect(screen.getByText("Menunggu")).toBeDefined();
        expect(screen.getByText("Menunggu: Persetujuan kirim oleh Kepala Gudang · Pusat SBY")).toBeDefined();
        expect(screen.getByText("Anda tidak punya izin persetujuan kirim.")).toBeDefined();
        expect(screen.queryByRole("button")).toBeNull();
    });

    it("AC24: shows the action slot of a step the user can act on, with Setujui and Tolak", () => {
        const renderAction = vi.fn((_step: WarehouseNextStepDTO) => (
            <>
                <Button type="button">Setujui</Button>
                <Button type="button" variant="outline">
                    Tolak
                </Button>
            </>
        ));
        render(<NextStepCard steps={[SEND_APPROVAL_FOR_KEPALA]} renderAction={renderAction} />);

        expect(screen.getByRole("button", { name: "Setujui" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Tolak" })).toBeDefined();
        expect(renderAction).toHaveBeenCalledWith(SEND_APPROVAL_FOR_KEPALA);
        expect(screen.queryByText(/Anda tidak punya izin/)).toBeNull();
    });

    it("AC24: calls the action of the step that the action slot renders", () => {
        const onApprove = vi.fn();
        render(
            <NextStepCard
                steps={[SEND_APPROVAL_FOR_KEPALA]}
                renderAction={() => (
                    <Button type="button" onClick={onApprove}>
                        Setujui
                    </Button>
                )}
            />,
        );

        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        expect(onApprove).toHaveBeenCalledTimes(1);
    });

    it("AC28: an opname approval names Kepala Gudang and Pusat SBY, with no action button", () => {
        render(<NextStepCard steps={[OPNAME_DECISION_FOR_STAF]} />);

        expect(screen.getByText("Menunggu: Approval oleh Kepala Gudang · Pusat SBY")).toBeDefined();
        expect(screen.queryByRole("button")).toBeNull();
    });

    it("renders one line per open step", () => {
        const steps: WarehouseNextStepDTO[] = [
            SEND_APPROVAL_FOR_STAF,
            {
                code: "CONFIRM_RETURN",
                label: "Konfirmasi retur",
                peran: "Staf Gudang",
                warehouse: { slug: "gfg-bdg", name: "Bandung" },
                can_act: false,
                reason: "OUT_OF_SCOPE",
            },
        ];
        render(<NextStepCard steps={steps} />);

        const lines = screen.getAllByRole("listitem");
        expect(lines).toHaveLength(2);
        expect(lines[1]?.textContent).toContain("Menunggu: Konfirmasi retur oleh Staf Gudang · Bandung");
    });

    it("shows the OUT_OF_SCOPE reason with the Warehouse name", () => {
        render(
            <NextStepCard
                steps={[
                    {
                        code: "RECEIVE",
                        label: "Catat penerimaan",
                        peran: "Staf Gudang",
                        warehouse: { slug: "gfg-bdg", name: "Bandung" },
                        can_act: false,
                        reason: "OUT_OF_SCOPE",
                    },
                ]}
            />,
        );

        expect(screen.getByText("Gudang Bandung di luar akses Anda.")).toBeDefined();
    });

    it("shows the ACTOR_RULE reason of APPROVE_SEND from ui.md", () => {
        render(
            <NextStepCard
                steps={[
                    {
                        ...SEND_APPROVAL_FOR_STAF,
                        reason: "ACTOR_RULE",
                    },
                ]}
            />,
        );

        expect(
            screen.getByText("Anda ikut menyiapkan transfer ini. Persetujuan kirim dilakukan oleh pengguna lain."),
        ).toBeDefined();
    });

    it("shows the ACTOR_RULE reason of APPROVE_LOSS that covers both transfer BR17 bars", () => {
        render(
            <NextStepCard
                steps={[
                    {
                        code: "APPROVE_LOSS",
                        label: "Setujui kehilangan",
                        peran: "Kepala Gudang",
                        warehouse: { slug: "gfg-sby", name: "Pusat SBY" },
                        can_act: false,
                        reason: "ACTOR_RULE",
                    },
                ]}
            />,
        );

        expect(
            screen.getByText(
                "Anda mencatat kehilangan ini atau ikut mencatat penerimaan transfer ini. Persetujuan kehilangan dilakukan oleh pengguna lain.",
            ),
        ).toBeDefined();
    });

    it("shows the NOT_YET reason of an opname PJ step with the date and the PJ name", () => {
        render(
            <NextStepCard
                scheduledOn="27 Nov 2026"
                steps={[
                    {
                        code: "START",
                        label: "Mulai hitung",
                        peran: "PJ",
                        pj_name: "Ani",
                        warehouse: { slug: "gfg-sby", name: "Pusat SBY" },
                        can_act: false,
                        reason: "NOT_YET",
                    },
                ]}
            />,
        );

        expect(screen.getByText("Menunggu: Mulai hitung oleh PJ: Ani · Pusat SBY")).toBeDefined();
        expect(screen.getByText("Dijadwalkan 27 Nov 2026, PJ Ani.")).toBeDefined();
    });

    it("renders the final status COMPLETED as Transfer selesai.", () => {
        render(<NextStepCard steps={[]} final={{ status: "COMPLETED" }} />);

        expect(screen.getByText("Transfer selesai.")).toBeDefined();
    });

    it("renders the final status CANCELLED of a transfer with its reason as Transfer dibatalkan: <alasan>.", () => {
        render(<NextStepCard steps={[]} final={{ status: "CANCELLED", kind: "TRANSFER", reason: "Stok rusak" }} />);

        expect(screen.getByText("Transfer dibatalkan: Stok rusak.")).toBeDefined();
    });

    it("renders the final status CANCELLED of a transfer without a reason as Transfer dibatalkan.", () => {
        render(<NextStepCard steps={[]} final={{ status: "CANCELLED", kind: "TRANSFER", reason: null }} />);

        expect(screen.getByText("Transfer dibatalkan.")).toBeDefined();
    });

    it("renders the final status CANCELLED of an opname with its reason as Stock opname dibatalkan: <alasan>.", () => {
        render(<NextStepCard steps={[]} final={{ status: "CANCELLED", kind: "OPNAME", reason: "Salah jadwal" }} />);

        expect(screen.getByText("Stock opname dibatalkan: Salah jadwal.")).toBeDefined();
        expect(screen.queryByText(/Transfer dibatalkan/)).toBeNull();
    });

    it("renders the final status CANCELLED of an opname without a reason as Stock opname dibatalkan.", () => {
        render(<NextStepCard steps={[]} final={{ status: "CANCELLED", kind: "OPNAME", reason: null }} />);

        expect(screen.getByText("Stock opname dibatalkan.")).toBeDefined();
        expect(screen.queryByText(/Transfer dibatalkan/)).toBeNull();
    });

    it("renders the final status POSTED as Stock opname diposting.", () => {
        render(<NextStepCard steps={[]} final={{ status: "POSTED" }} />);

        expect(screen.getByText("Stock opname diposting.")).toBeDefined();
    });

    it("renders nothing when no step is open and no final status is set", () => {
        const { container } = render(<NextStepCard steps={[]} />);

        expect(container.textContent).toBe("");
    });
});
