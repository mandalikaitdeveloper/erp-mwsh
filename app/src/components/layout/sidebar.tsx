import { LogOut, Shield, User, Settings, ChevronsUpDown } from "lucide-react";
import { SidebarNav } from "./sidebar-nav";
import { useActionAuth, useAuthQuery } from "@/features/auth/use.auth";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * Sidebar shell — brand, scrollable nav, user footer. Rendered as a fixed column
 * on desktop and inside a Sheet drawer on mobile (see the layout route). `onNavigate`
 * lets the mobile drawer close itself after a link is followed.
 */
export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
    const { user } = useAuthQuery();
    const { logout } = useActionAuth();

    const initials = user
        ? `${user.profile.first_name[0]}${user.profile.last_name ? user.profile.last_name[0] : ""}`.toUpperCase()
        : "??";

    return (
        <div className="relative flex h-full w-full flex-col bg-sidebar text-sidebar-foreground">
            {/* Gold hairline on the inner edge (desktop only) */}
            <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-px bg-gradient-to-b from-transparent via-gold/30 to-transparent lg:block" />

            {/* Brand */}
            <div className="flex h-14 shrink-0 items-center gap-3 px-5">
                <span className="grid size-8 place-items-center rounded-md bg-gradient-to-br from-[#e6c65a] to-[#a9831f] text-[15px] font-black text-[#1a1813] shadow-[0_2px_10px_-2px_rgba(200,160,46,0.6)]">
                    M
                </span>
                <div className="flex flex-col leading-none">
                    <span className="text-sm font-bold tracking-tight">ERP Mandalika</span>
                    <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.2em] text-sidebar-foreground/40">
                        v1.0.0
                    </span>
                </div>
            </div>

            <div className="mx-5 h-px gold-rule" />

            <SidebarNav onNavigate={onNavigate} />

            {/* User chip */}
            <div className="shrink-0 border-t border-white/[0.06] p-3">
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <button
                            type="button"
                            className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-white/[0.04]"
                        >
                            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary/20 text-xs font-bold text-gold ring-1 ring-gold/30">
                                {initials}
                            </span>
                            <span className="flex min-w-0 flex-1 flex-col leading-tight">
                                <span className="truncate text-[13px] font-semibold">
                                    {user?.profile.first_name} {user?.profile.last_name}
                                </span>
                                <span className="truncate text-[11px] text-sidebar-foreground/45">
                                    {user?.role}
                                </span>
                            </span>
                            <ChevronsUpDown className="size-3.5 text-sidebar-foreground/30" />
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent side="right" align="end" className="w-64" sideOffset={12}>
                        <DropdownMenuLabel className="font-normal">
                            <div className="flex flex-col space-y-1">
                                <p className="text-sm font-semibold leading-none">
                                    {user?.profile.first_name} {user?.profile.last_name}
                                </p>
                                <p className="text-muted-foreground text-xs leading-none">
                                    {user?.email}
                                </p>
                                <div className="mt-1 flex items-center gap-1">
                                    <Shield className="size-3 text-gold/80" />
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-gold/80">
                                        {user?.role}
                                    </span>
                                </div>
                            </div>
                        </DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <DropdownMenuGroup>
                            <DropdownMenuItem>
                                <User />
                                <span>Profil Saya</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem>
                                <Settings />
                                <span>Pengaturan</span>
                            </DropdownMenuItem>
                        </DropdownMenuGroup>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            variant="destructive"
                            onClick={() => logout.mutate()}
                            disabled={logout.isPending}
                        >
                            <LogOut />
                            <span>{logout.isPending ? "Keluar..." : "Keluar Sistem"}</span>
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>
        </div>
    );
}
