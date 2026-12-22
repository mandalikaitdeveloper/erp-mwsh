import { act } from "@testing-library/react";

/** A form of a lot opens after the read of its draft (full-inspection BR20). Without IndexedDB, or with a map in its place, the read ends here. */
export const draftRead = () => act(async () => { for (let step = 0; step < 10; step += 1) await Promise.resolve(); });
