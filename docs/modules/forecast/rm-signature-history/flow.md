# RM signature history flow

Authorize the existing history read → match the unit → merge sign-offs, WO changes and unit events → count and page → render.
Within the existing sign-off end branch, include REVOKED only for RM_GROUP. Use the recorded role to choose the event.
Leave REJECTED, EMPTY_ENDED and maker REVISED unchanged. Exclude REPLACED_STALE and active ends.
Order by occurrence and event ID descending before paging. Keep the read snapshot and fixed query count.
No state transition, activity write or background job occurs on this read.
