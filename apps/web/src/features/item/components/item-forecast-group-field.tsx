import { useId, useState } from "react";
import { FORECAST_ROLE_LABEL, ForecastRoleEnumSchema } from "@erp/shared";
import { useGroup } from "@/features/forecast/settings/use.settings";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ForecastFormValues } from "../fg/builder/builder-forecast";
import { ItemForecastGroupPicker } from "./item-forecast-group-picker";

const labelClass = "block text-[10px] font-extrabold uppercase text-muted-foreground";
const NO_GROUP = "none";

type GroupValue = ForecastFormValues["group"];

interface ItemForecastGroupFieldProps {
  value: GroupValue;
  /** The name of the picked group goes with the value, so the review shows it without a second read. */
  onChange: (value: GroupValue, name?: string) => void;
  /** The server or local error of the group field (id or version). */
  error?: string;
  roleError?: string;
  /** The name of the group the item already holds, for the label before the list has it. */
  storedName?: string;
  /** The stored version of the loaded group is not loaded yet: the group and role stay as they are. */
  locked?: boolean;
  /** Called after Muat ulang grup read the group again, with the fresh version. */
  onReloaded?: (version: number) => void;
}

/**
 * The group and the role of the step "Forecast" (BR12). The group list is paged (`GET /forecast/settings/groups`).
 * The control is the old FG picker: Tanpa grup, search, and Sebelumnya / Berikutnya.
 */
export function ItemForecastGroupField({ value, onChange, error, roleError, storedName, locked = false, onReloaded }: ItemForecastGroupFieldProps) {
  const id = useId();
  const [reloadError, setReloadError] = useState<string>();
  const [pickedName, setPickedName] = useState<{ id: string; name: string }>();
  const detail = useGroup(value?.id);
  const selectedName = (pickedName?.id === value?.id ? pickedName?.name : undefined) ?? detail.data?.name ?? storedName ?? "Grup terpilih";

  const reload = async () => {
    setReloadError(undefined);
    const result = await detail.refetch();
    if (result.isError || !result.data) {
      setReloadError("Gagal memuat grup terpilih. Coba lagi.");
      return;
    }
    onReloaded?.(result.data.version);
  };

  return (
    <fieldset disabled={locked} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label className={labelClass} htmlFor={`${id}-group`}>Grup Forecast</Label>
        <ItemForecastGroupPicker
          id={`${id}-group`}
          ariaLabel="Grup Forecast"
          invalid={Boolean(error)}
          placeholder="Pilih grup forecast"
          value={value?.id ?? NO_GROUP}
          leadingOptions={[{ value: NO_GROUP, label: "Tanpa grup" }]}
          selectedLabel={value ? selectedName : undefined}
          onChange={(key, group) => {
            if (key === NO_GROUP) {
              onChange(null);
              return;
            }
            if (group) {
              setPickedName({ id: group.id, name: group.name });
              onChange({ id: group.id, version: group.version, role: null }, group.name);
            }
          }}
        />
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <p className="text-xs text-muted-foreground">Opsional. Item tanpa grup tetap punya parameter forecast.</p>
        {locked && <p role="status" className="text-xs text-muted-foreground">Memuat grup item...</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label className={labelClass} htmlFor={`${id}-role`}>Peran</Label>
        <Select
          disabled={!value}
          value={value?.role ?? "none"}
          onValueChange={(key) => {
            if (!value) return;
            const role = ForecastRoleEnumSchema.safeParse(key);
            onChange({ ...value, role: role.success ? role.data : null }, selectedName);
          }}
        >
          <SelectTrigger id={`${id}-role`} aria-label="Peran" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Belum ditentukan</SelectItem>
            {ForecastRoleEnumSchema.options.map((role) => <SelectItem key={role} value={role}>{FORECAST_ROLE_LABEL[role]}</SelectItem>)}
          </SelectContent>
        </Select>
        {roleError && <p role="alert" className="text-xs text-destructive">{roleError}</p>}
      </div>
      {value && (
        <div className="flex flex-col items-start gap-1">
          {reloadError && <p role="alert" className="text-xs text-destructive">{reloadError}</p>}
          <Button type="button" variant="outline" size="sm" disabled={detail.isFetching} onClick={() => void reload()}>Muat ulang grup</Button>
        </div>
      )}
    </fieldset>
  );
}
