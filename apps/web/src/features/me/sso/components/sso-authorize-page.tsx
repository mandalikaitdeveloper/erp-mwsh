import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ssoAuthorizeRefusal, type SsoAuthorizeRefusal } from "../sso.labels";
import { isSafeRedirectTarget, parseSsoAuthorizeQuery } from "../sso.authorize";
import { leaveToApp } from "../sso.navigation";
import { useActionSso } from "../use.sso";

// docs/modules/sso/ui.md → Authorize. The messages name the app by its client code. Only the two refusals the
// server confirmed show it; the busy state never echoes client_id (it is unchecked until the API answers).
const MESSAGES: Record<SsoAuthorizeRefusal, (app: string) => string> = {
    invalid_request: () => "Permintaan login dari aplikasi tidak valid. Hubungi admin aplikasi tersebut.",
    access_denied: (app) => `Anda tidak punya akses ke ${app}. Minta admin ERP menambahkan akses ke Jabatan Anda.`,
    client_inactive: (app) => `${app} sedang tidak aktif di ERP. Hubungi admin ERP.`,
    unavailable: () => "Login ke aplikasi belum bisa diproses. Coba lagi beberapa saat lagi.",
};

export function SsoAuthorizePage() {
    usePageTitle("Masuk ke aplikasi");
    const searchStr = useLocation({ select: (location) => location.searchStr });
    const request = parseSsoAuthorizeQuery(searchStr);
    const { authorize } = useActionSso();
    const [refusal, setRefusal] = useState<SsoAuthorizeRefusal | null>(request ? null : "invalid_request");
    // One request per page load: a second one would issue a second code (StrictMode runs effects twice in dev).
    const started = useRef(false);

    useEffect(() => {
        if (!request || started.current) return;
        started.current = true;
        authorize.mutateAsync(request).then(
            ({ redirect_to }) => {
                if (isSafeRedirectTarget(redirect_to)) leaveToApp(redirect_to);
                else setRefusal("unavailable");
            },
            (error: unknown) => setRefusal(ssoAuthorizeRefusal(error)),
        );
    }, [request, authorize]);

    // Unknown client: show no client data (AC2, AC3).
    const app = request?.client_id ?? "aplikasi";

    return (
        <div className="flex w-full flex-col gap-5">
            <h1 className="text-xl font-bold tracking-tight text-foreground">Masuk ke aplikasi</h1>
            {refusal ? (
                <>
                    <Alert className="border-warning/25 bg-warning/10 text-warning">
                        <AlertDescription className="text-warning">{MESSAGES[refusal](app)}</AlertDescription>
                    </Alert>
                    <div>
                        <Button asChild><Link to="/">Kembali ke ERP</Link></Button>
                    </div>
                </>
            ) : (
                <div role="status" aria-busy="true" className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    <span>Mengarahkan ke aplikasi…</span>
                </div>
            )}
        </div>
    );
}
