import prisma from "../../../config/prisma.js";
import { UnauthorizedError } from "../../../lib/errors.js";

export async function findUserOrThrow(accountId: string) {
    const user = await prisma.user.findUnique({
        where: { account_id: accountId },
        include: {
            account: {
                select: {
                    id:         true,
                    email:      true,
                    status:     true,
                    created_at: true,
                    position: {
                        select: {
                            name:     true,
                            slug:     true,
                            division: { select: { name: true } },
                        },
                    },
                },
            },
        },
    });
    if (!user) throw new UnauthorizedError("Account not found");
    return user;
}

export async function resolveUserId(accountId: string): Promise<string> {
    const user = await prisma.user.findUnique({
        where: { account_id: accountId },
        select: { id: true },
    });
    if (!user) throw new UnauthorizedError("Account not found");
    return user.id;
}
