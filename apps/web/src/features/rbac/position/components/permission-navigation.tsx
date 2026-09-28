import type { PermissionScope } from "../../permission/permission-scopes";

export function PermissionNavigation({
    scopes,
    activeScope,
    onScopeChange,
}: {
    scopes: readonly PermissionScope[];
    activeScope: string;
    onScopeChange: (scope: string) => void;
}) {
    return (
        <nav aria-label="Scope permission" className="flex gap-1 overflow-x-auto border-b border-border pb-2 sm:flex-col sm:overflow-visible sm:border-b-0 sm:border-r sm:pr-3">
            <button type="button" className={`shrink-0 rounded px-2 py-1 text-left text-xs ${activeScope === "all" ? "bg-primary/10 font-bold text-primary" : "text-muted-foreground"}`} onClick={() => onScopeChange("all")}>Semua scope</button>
            {scopes.map((scope) => (
                <button key={scope.id} type="button" className={`shrink-0 rounded px-2 py-1 text-left text-xs ${activeScope === scope.id ? "bg-primary/10 font-bold text-primary" : "text-muted-foreground"}`} onClick={() => onScopeChange(scope.id)}>
                    {scope.label}
                </button>
            ))}
        </nav>
    );
}
