import { Layers, Plus, Wand2 } from "lucide-react";
import { CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";

interface GroupWorkspaceHeaderProps {
    onBootstrapOpen: () => void;
    onCreateNew: () => void;
}

export function GroupWorkspaceHeader({ onBootstrapOpen, onCreateNew }: GroupWorkspaceHeaderProps) {
    return (
        <CardHeader className="flex flex-row items-center gap-3 p-6">
            <div className="p-2.5 bg-primary/10 rounded-md">
                <Layers className="size-5 text-primary" />
            </div>
            <div className="flex flex-1 items-center justify-between">
                <div>
                    <div className="text-base font-bold text-foreground">Grup FG</div>
                    <p className="text-[11px] text-muted-foreground">
                        Kelola grup Finish Good untuk forecast.
                    </p>
                </div>
                <Can perm={PERMISSIONS.forecast.settingsManage}>
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={onBootstrapOpen}
                            className="h-8 text-xs"
                        >
                            <Wand2 className="mr-1 size-3.5" />
                            Saran Grup
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            onClick={onCreateNew}
                            className="h-8 text-xs"
                        >
                            <Plus className="mr-1 size-3.5" />
                            Buat Grup
                        </Button>
                    </div>
                </Can>
            </div>
        </CardHeader>
    );
}
