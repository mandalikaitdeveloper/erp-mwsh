import { Info } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/**
 * Initial page of the RM Issuance URLs while FG Forecast is active (BR4, AC12): one info Alert, no table, no toolbar, no
 * action (DS-M01). The route guard runs first, so only a user with the read key sees it. The caller names the screen in `title`.
 */
export function RMIssuanceDisabled({ title }: { title: string }) {
    usePageTitle(title);

    return (
        <div className="flex w-full flex-col gap-5">
            <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                {title}
            </h1>
            <Alert>
                <Info aria-hidden="true" />
                <AlertTitle className="line-clamp-none">RM Issuance nonaktif karena FG Forecast aktif.</AlertTitle>
                <AlertDescription>Kebutuhan RM dihitung dari FG Forecast dan BOM.</AlertDescription>
            </Alert>
        </div>
    );
}
