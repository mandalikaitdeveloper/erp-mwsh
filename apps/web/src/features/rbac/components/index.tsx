import { useMemo } from "react";
import { Building2, ShieldCheck } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { DivisionPanel } from "@/features/rbac/division/components";
import { PositionPanel } from "@/features/rbac/position/components";

export function RbacSettingsPage() {
    usePageTitle("Divisi & Hak Akses");
    const { has } = usePermissions();
    const canDivision = has(PERMISSIONS.system.divisionManage);
    const canPosition = has(PERMISSIONS.system.positionManage);

    const tabs = useMemo(
        () =>
            [
                canDivision && { value: "division", label: "Divisi", icon: Building2 },
                canPosition && { value: "position", label: "Posisi", icon: ShieldCheck },
            ].filter(Boolean) as { value: string; label: string; icon: typeof Building2 }[],
        [canDivision, canPosition],
    );

    return (
        <div className="flex flex-col gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                    Divisi & Hak Akses
                </h1>
                <p className="text-sm text-muted-foreground font-medium">
                    Kelola struktur organisasi: divisi, posisi (jabatan), dan hak akses.
                </p>
            </div>

            {tabs.length === 0 ? (
                <Card className="rounded-md border-border shadow-none">
                    <CardContent className="p-10 text-center text-sm text-muted-foreground">
                        Anda tidak memiliki akses ke pengaturan RBAC.
                    </CardContent>
                </Card>
            ) : (
                <Tabs defaultValue={tabs[0].value}>
                    <TabsList>
                        {tabs.map((t) => (
                            <TabsTrigger key={t.value} value={t.value} className="gap-1.5">
                                <t.icon className="h-3.5 w-3.5" />
                                {t.label}
                            </TabsTrigger>
                        ))}
                    </TabsList>
                    {canDivision && (
                        <TabsContent value="division" className="mt-4">
                            <Card className="rounded-md border-border shadow-none">
                                <CardContent className="p-4 md:p-6">
                                    <DivisionPanel />
                                </CardContent>
                            </Card>
                        </TabsContent>
                    )}
                    {canPosition && (
                        <TabsContent value="position" className="mt-4">
                            <Card className="rounded-md border-border shadow-none">
                                <CardContent className="p-4 md:p-6">
                                    <PositionPanel />
                                </CardContent>
                            </Card>
                        </TabsContent>
                    )}
                </Tabs>
            )}
        </div>
    );
}
