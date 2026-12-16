import { Link } from "@tanstack/react-router";
import type { ResponseItemDTO } from "@erp/shared/item/item.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";

interface Props {
  /** `prodev_projection` of the item detail: the OPEN Projection that manages the item, null or absent for none (BR14). */
  projection: ResponseItemDTO["prodev_projection"];
}

/**
 * The note "Dikelola Prodev: <Projection>" of an FG item that an OPEN Prodev Projection manages (BR14, ui.md → Other modules).
 * The server refuses status, Others, Trash, Forecast Group, role, and recipe changes of such an item with 409.
 * The Projection name links to its detail only with `prodev:read`; the link is UX only, the route guard decides (FS01).
 */
export function FgBuilderProdevNote({ projection }: Props) {
  const { has } = usePermissions();
  if (!projection) return null;

  return (
    <Alert>
      <AlertDescription>
        {"Dikelola Prodev: "}
        {has(PERMISSIONS.prodev.read) ? (
          <Link to="/prodev/$id" params={{ id: projection.id }} className="font-bold text-primary hover:underline">
            {projection.name}
          </Link>
        ) : (
          projection.name
        )}
      </AlertDescription>
    </Alert>
  );
}
