import { useEffect, useRef, useState } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

type ConflictReloadOptions = {
    open: boolean;
    slug: string;
    version: number;
    refreshAfterConflict: (slug: string) => Promise<ResponsePurchaseOrderDTO>;
};

export function useConflictReload({
    open,
    slug,
    version,
    refreshAfterConflict,
}: ConflictReloadOptions) {
    const [currentVersion, setCurrentVersion] = useState(version);
    const [isStale, setIsStale] = useState(false);
    const [isReloading, setIsReloading] = useState(false);
    const reloadRequest = useRef(0);

    useEffect(() => {
        if (open) {
            setCurrentVersion(version);
            setIsStale(false);
            setIsReloading(false);
        }
        reloadRequest.current += 1;
    }, [open, slug, version]);

    useEffect(() => () => {
        reloadRequest.current += 1;
    }, []);

    const reload = async (): Promise<ResponsePurchaseOrderDTO | null> => {
        const request = ++reloadRequest.current;
        setIsReloading(true);
        try {
            const latest = await refreshAfterConflict(slug);
            if (request !== reloadRequest.current) return null;
            setCurrentVersion(latest.version);
            setIsStale(false);
            return latest;
        } catch (error) {
            if (request === reloadRequest.current) setIsStale(true);
            throw error;
        } finally {
            if (request === reloadRequest.current) setIsReloading(false);
        }
    };

    return {
        currentVersion,
        isStale,
        isReloading,
        markStale: () => setIsStale(true),
        reload,
    };
}
