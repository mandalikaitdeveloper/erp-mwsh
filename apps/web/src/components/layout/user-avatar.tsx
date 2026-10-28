import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { SparkleFrame } from "@/components/ui/sparkle-frame";
import { useAuthQuery } from "@/features/auth/use.auth";
import { useMe } from "@/features/me/use.me";
import { hasSparkleFrame } from "./avatar-frame";

/**
 * Shell avatar (topbar + sidebar). The photo comes from `/me` because it returns a
 * presigned URL — `/auth/me` only carries the raw storage key — and photo
 * upload/delete already invalidate the `["me"]` query. Accounts listed in
 * `avatar-frame.ts` get the decorative SparkleFrame; that gate reads the email from
 * the auth session so the frame does not depend on the `/me` photo presign.
 */
export function UserAvatar({ initials, className, fallbackClassName }: {
    initials: string;
    className?: string;
    fallbackClassName?: string;
}) {
    const photo = useMe().data?.profile.photo ?? null;
    const email = useAuthQuery().user?.email;
    const avatar = (
        <Avatar className={className}>
            {photo && <AvatarImage src={photo} alt="Foto profil" className="object-cover" />}
            <AvatarFallback className={fallbackClassName}>{initials}</AvatarFallback>
        </Avatar>
    );
    return hasSparkleFrame(email) ? <SparkleFrame>{avatar}</SparkleFrame> : avatar;
}
