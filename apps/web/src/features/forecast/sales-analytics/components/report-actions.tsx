import { Download, Printer } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { PERMISSIONS } from "@/shared/permissions";

interface Props {
    isPending: boolean;
    onExport: () => void;
    onPrint: () => void;
}

/** Both scopes are named: the filtered rows here, the selected rows in `SelectedReportAction` (DS-B02). */
export function FilteredReportActions({ isPending, onExport, onPrint }: Props) {
    return (
        <Can perm={PERMISSIONS.forecast.read}>
            <Button type="button" variant="outline" size="sm" disabled={isPending} onClick={onExport}>
                <Download aria-hidden="true" /> Export hasil filter
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={isPending} onClick={onPrint}>
                <Printer aria-hidden="true" /> Print hasil filter
            </Button>
        </Can>
    );
}

export function SelectedReportAction({ isPending, onExport }: Pick<Props, "isPending" | "onExport">) {
    return (
        <Can perm={PERMISSIONS.forecast.read}>
            <Button type="button" variant="outline" size="sm" disabled={isPending} onClick={onExport}>
                <Download aria-hidden="true" /> CSV Terpilih
            </Button>
        </Can>
    );
}
