import { useId, useState } from "react";
import { FORECAST_ROLE_LABEL, ForecastRoleEnumSchema } from "@erp/shared";
import { useGroup, useGroups } from "@/features/forecast/settings/use.settings";
import { useDebounce } from "@/shared/hooks";
import { Button } from "@/components/ui/button";
import { SelectFilter } from "@/components/ui/form/select";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ForecastFormValues } from "../fg/builder/builder-forecast";

const GROUP_TAKE = 25;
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
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [reloadError, setReloadError] = useState<string>();
  const debouncedSearch = useDebounce(search, 300);
  const groups = useGroups({ search: debouncedSearch || undefined, page, take: GROUP_TAKE });
  const detail = useGroup(value?.id);
  const options = groups.data?.items ?? [];
  const selectedName = options.find((group) => group.id === value?.id)?.name ?? detail.data?.name ?? storedName ?? "Grup terpilih";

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
        <SelectFilter
          id={`${id}-group`}
          aria-label="Grup Forecast"
          aria-invalid={Boolean(error)}
          variant="outline"
          value={value?.id ?? NO_GROUP}
          placeholder="Pilih grup forecast"
          canSearching
          isLoading={groups.isLoading}
          searchMaxLength={100}
          onSearchChange={(next) => { if (next !== search) { setSearch(next); setPage(1); } }}
          options={[
            { value: NO_GROUP, label: "Tanpa grup" },
            ...(value && !options.some((group) => group.id === value.id) ? [{ value: value.id, label: selectedName }] : []),
            ...options.map((group) => ({ value: group.id, label: `${group.name} (${group.member_count} FG)` })),
          ]}
          footer={Boolean(groups.data && groups.data.total > GROUP_TAKE) && (
            <div className="flex items-center justify-between gap-2 border-t border-border p-2">
              <Button type="button" variant="outline" size="sm" disabled={page === 1 || groups.isFetching} onClick={() => setPage((p) => p - 1)}>Sebelumnya</Button>
              <span className="text-xs text-muted-foreground">Halaman {page}</span>
              <Button type="button" variant="outline" size="sm" disabled={page * GROUP_TAKE >= (groups.data?.total ?? 0) || groups.isFetching} onClick={() => setPage((p) => p + 1)}>Berikutnya</Button>
            </div>
          )}
          onChange={(key) => {
            if (key === NO_GROUP) {
              onChange(null);
              return;
            }
            const group = options.find((candidate) => candidate.id === key);
            if (group) onChange({ id: group.id, version: group.version, role: null }, group.name);
          }}
        />
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <p className="text-xs text-muted-foreground">Opsional. Item tanpa grup tetap punya parameter forecast.</p>
        {locked && <p role="status" className="text-xs text-muted-foreground">Memuat grup item...</p>}
        {groups.isError && (
          <div role="alert" className="text-xs text-destructive">
            Gagal memuat daftar grup.{" "}
            <Button type="button" variant="outline" size="sm" onClick={() => void groups.refetch()}>Coba lagi</Button>
          </div>
        )}
        {!groups.isLoading && !groups.isError && options.length === 0 && <p className="text-xs text-muted-foreground">Tidak ada grup yang cocok.</p>}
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
