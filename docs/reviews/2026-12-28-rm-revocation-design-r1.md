# DESIGN review of RM signature history

Claude Sonnet 5.6 reviewed abd5b7a5e9. APPROVED. No medium or high findings.

- F1 low. Clarified AC2 to exclude only active and REPLACED_STALE ends. Other replacements can record REVOKED.
- F2 low. Added the exact shared test, enum, label map and actor column to discovery.
- F3 low. Linked the RM events from the approval history table.
