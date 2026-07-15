import type { ColumnDef } from "@tanstack/react-table";
import {
    ArchiveRestore,
    KeyRound,
    Lock,
    MoreHorizontal,
    Pencil,
    ShieldCheck,
    Trash2,
    UserCog,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ParseDate } from "@/lib/utils";
import type { ResponseUserDTO, UserStatusDTO } from "../../user.schema";

/** Row actions surfaced from the kebab menu, dispatched up to the list page. */
export type UserRowAction =
    | "edit"
    | "position"
    | "status"
    | "reset"
    | "soft-delete"
    | "hard-delete"
    | "restore";

const statusVariant = (s: UserStatusDTO) =>
    s === "ACTIVE" ? "default" : s === "SUSPENDED" ? "destructive" : ("secondary" as const);

type ColumnsOptions = {
    onAction: (user: ResponseUserDTO, action: UserRowAction) => void;
    /** Active list vs trash — decides which row actions are offered. */
    view: "active" | "deleted";
};

export const UserColumns = ({ onAction, view }: ColumnsOptions): ColumnDef<ResponseUserDTO>[] => [
    {
        id: "email",
        accessorKey: "email",
        header: "EMAIL",
        cell: ({ row }) => {
            const { email, profile, is_restricted } = row.original;
            const name = `${profile.first_name}${profile.last_name ? ` ${profile.last_name}` : ""}`;
            return (
                <div className="flex flex-col">
                    <span className="flex items-center gap-1.5 font-medium text-foreground">
                        {email}
                        {is_restricted ? (
                            <Lock className="size-3 text-muted-foreground" aria-label="Akun terproteksi" />
                        ) : null}
                    </span>
                    <span className="text-[11px] text-muted-foreground">{name}</span>
                </div>
            );
        },
    },
    {
        id: "position",
        accessorKey: "position.name",
        header: "POSISI",
        cell: ({ row }) => (
            <Badge variant="outline" className="font-mono text-[10px]">
                {row.original.position.slug}
            </Badge>
        ),
    },
    {
        id: "status",
        accessorKey: "status",
        header: "STATUS",
        cell: ({ row }) => (
            <Badge variant={statusVariant(row.original.status)}>{row.original.status}</Badge>
        ),
    },
    {
        id: "created_at",
        accessorKey: "created_at",
        header: "DIBUAT",
        cell: ({ row }) => (
            <span className="font-mono text-xs text-muted-foreground">
                {ParseDate(row.original.created_at)}
            </span>
        ),
    },
    {
        id: "actions",
        header: "",
        cell: ({ row }) => {
            const user = row.original;
            // is_restricted (Developer/is_system) → BE 403s every mutation, so the
            // whole action menu is locked out.
            if (user.is_restricted) {
                return (
                    <div className="flex justify-end pr-2">
                        <Lock className="size-4 text-muted-foreground/50" aria-label="Aksi terkunci" />
                    </div>
                );
            }
            return (
                <div className="flex justify-end">
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" aria-label="Aksi">
                                <MoreHorizontal className="size-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
                                Aksi
                            </DropdownMenuLabel>
                            {view === "active" ? (
                                <>
                                    <DropdownMenuItem onClick={() => onAction(user, "edit")}>
                                        <Pencil className="size-4" /> Edit Profil
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => onAction(user, "position")}>
                                        <UserCog className="size-4" /> Ganti Posisi
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => onAction(user, "status")}>
                                        <ShieldCheck className="size-4" /> Ubah Status
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => onAction(user, "reset")}>
                                        <KeyRound className="size-4" /> Reset Password
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                        onClick={() => onAction(user, "soft-delete")}
                                        className="text-amber-600 focus:text-amber-600"
                                    >
                                        <Trash2 className="size-4" /> Hapus
                                    </DropdownMenuItem>
                                </>
                            ) : (
                                <>
                                    <DropdownMenuItem onClick={() => onAction(user, "restore")}>
                                        <ArchiveRestore className="size-4" /> Pulihkan
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                        onClick={() => onAction(user, "hard-delete")}
                                        className="text-destructive focus:text-destructive"
                                    >
                                        <Trash2 className="size-4" /> Hapus Permanen
                                    </DropdownMenuItem>
                                </>
                            )}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            );
        },
    },
];
