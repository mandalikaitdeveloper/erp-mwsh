import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { PermissionScope } from "../../permission/permission-scopes";

export function PermissionScopePanel({
    scopes,
    selected,
    onToggle,
    onToggleScope,
}: {
    scopes: readonly PermissionScope[];
    selected: ReadonlySet<string>;
    onToggle: (key: string) => void;
    onToggleScope: (keys: readonly string[]) => void;
}) {
    return (
        <div className="flex flex-col gap-3 overflow-y-auto">
            {scopes.map((scope) => {
                const keys = scope.items.map((item) => item.key);
                const allOn = keys.length > 0 && keys.every((key) => selected.has(key));
                const someOn = keys.some((key) => selected.has(key));
                return (
                    <section key={scope.id} aria-label={scope.label} className="rounded-md border border-border p-3">
                        <div className="mb-2 flex items-center justify-between gap-2">
                            <div>
                                <h3 className="text-xs font-bold">{scope.label}</h3>
                                <p className="text-[10px] text-muted-foreground">{scope.breadcrumb.join(" / ")}</p>
                            </div>
                            <Button type="button" variant="ghost" size="sm" aria-pressed={allOn} disabled={keys.length === 0} onClick={() => onToggleScope(keys)}>
                                {allOn ? "Kosongkan scope" : someOn ? "Lengkapi scope" : "Pilih scope"}
                            </Button>
                        </div>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                            {scope.items.map((item) => {
                                const id = `permission-scope-${item.key.replaceAll(":", "-")}`;
                                return <div key={item.key} className="flex items-start gap-2 text-xs"><Checkbox id={id} checked={selected.has(item.key)} onCheckedChange={() => onToggle(item.key)} /><Label htmlFor={id} className="cursor-pointer"><span className="font-medium">{item.description}</span><span className="block font-mono text-[9px] text-muted-foreground">{item.key}</span></Label></div>;
                            })}
                        </div>
                    </section>
                );
            })}
        </div>
    );
}
