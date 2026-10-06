import { RmPlanningGroupSchema, RmPlanningVisibilitySchema, type RmPlanningGroupDTO, type RmPlanningVisibilityDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { Can } from "@/components/auth/can";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { PERMISSIONS } from "@/shared/permissions";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function PlanningToolbar({ group, visibility, onGroupChange, onVisibilityChange, selectedCount, hideCount, unhideCount, onHorizon, onVisibility, isPending = false }: {
  group?: RmPlanningGroupDTO; visibility: RmPlanningVisibilityDTO;
  onGroupChange: (group: RmPlanningGroupDTO | undefined) => void;
  onVisibilityChange: (visibility: RmPlanningVisibilityDTO) => void;
  selectedCount: number; hideCount: number; unhideCount: number;
  onHorizon: () => void; onVisibility: (hidden: boolean) => void; isPending?: boolean;
}) {
  return <div className="flex flex-col gap-4 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:items-center md:justify-between">
    <div className="flex flex-wrap gap-3">
      <Tabs value={group ?? "ALL"} onValueChange={(value) => { const parsed = RmPlanningGroupSchema.safeParse(value); onGroupChange(parsed.success ? parsed.data : undefined); }} className="w-full sm:w-auto">
        <TabsList aria-label="Grup supplier" className="grid h-auto w-full grid-cols-2 sm:grid-cols-4">
          <TabsTrigger value="ALL">Semua RM</TabsTrigger>
          <TabsTrigger value="FFO">FFO</TabsTrigger>
          <TabsTrigger value="FP_IMPORT">FP Import</TabsTrigger>
          <TabsTrigger value="FP_LOCAL">FP Local</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="flex flex-col gap-1"><Label htmlFor="planning-visibility" className="text-xs text-muted-foreground">Visibilitas</Label><Select value={visibility} onValueChange={(value) => { const parsed = RmPlanningVisibilitySchema.safeParse(value); if (parsed.success) onVisibilityChange(parsed.data); }}><SelectTrigger id="planning-visibility" aria-label="Visibilitas" className="h-9 min-w-36 bg-card text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="VISIBLE">Terlihat</SelectItem><SelectItem value="HIDDEN">Tersembunyi</SelectItem><SelectItem value="ALL">Semua</SelectItem></SelectContent></Select></div>
    </div>
    <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-muted-foreground">{selectedCount} RM dipilih · {hideCount + unhideCount} WO memenuhi syarat</span><Can perm={PERMISSIONS.forecastRm.adjust}>
      <Button size="sm" variant="outline" disabled={isPending || selectedCount === 0 || selectedCount > 500} onClick={onHorizon}>Atur horizon</Button>
      <Button size="sm" variant="outline" disabled={isPending || hideCount === 0 || hideCount > 500} onClick={() => onVisibility(true)}>Sembunyikan WO</Button>
      <Button size="sm" variant="outline" disabled={isPending || unhideCount === 0 || unhideCount > 500} onClick={() => onVisibility(false)}>Tampilkan WO</Button>
    </Can></div>
  </div>;
}
