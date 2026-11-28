// The server bars every actor of a PREPARE or REQUEST_SEND event from the send decision (BR6,
// `assertNotPreparer`). The web app reads the same events to hide an action the user can never use.
// UX only: the server stays the authority (FS01).
const PREPARER_ACTIONS: ReadonlySet<string> = new Set(["PREPARE", "REQUEST_SEND"]);

interface TransferTimeline {
    timeline?: readonly { action: string; actor: { id: string } }[];
}

export function isTransferPreparer(transfer: TransferTimeline, userId: string | undefined): boolean {
    if (!userId) return false;
    return (transfer.timeline ?? []).some((event) => PREPARER_ACTIONS.has(event.action) && event.actor.id === userId);
}
