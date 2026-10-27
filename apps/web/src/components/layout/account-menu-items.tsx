import { MapPin, Settings, User } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { DropdownMenuGroup, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Can } from "@/components/auth/can";
import { SYSTEM_ADMIN_PERMS } from "./sidebar.config";

type AccountMenuItemsProps = {
  /** Called after a link is followed, so the mobile drawer can close itself. */
  onNavigate?: () => void;
};

/**
 * Own-account links of the profile menu (DS-L06: account pages live here, not in the
 * sidebar groups). Shared by the sidebar footer and the topbar avatar menu.
 */
export function AccountMenuItems({ onNavigate }: AccountMenuItemsProps) {
  return (
    <DropdownMenuGroup>
      <DropdownMenuItem asChild>
        <Link to="/me" onClick={onNavigate}>
          <User />
          <span>Profil Saya</span>
        </Link>
      </DropdownMenuItem>
      <DropdownMenuItem asChild>
        <Link to="/me/address" onClick={onNavigate}>
          <MapPin />
          <span>Daftar Alamat</span>
        </Link>
      </DropdownMenuItem>
      <Can anyOf={SYSTEM_ADMIN_PERMS}>
        <DropdownMenuItem asChild>
          <Link to="/settings" onClick={onNavigate}>
            <Settings />
            <span>Pengaturan</span>
          </Link>
        </DropdownMenuItem>
      </Can>
    </DropdownMenuGroup>
  );
}
