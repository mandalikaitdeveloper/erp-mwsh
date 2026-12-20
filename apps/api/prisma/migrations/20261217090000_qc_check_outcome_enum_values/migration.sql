-- New values of existing enums for final-decision (BR7, BR12, BR14). They are alone in this file: PostgreSQL cannot use a new
-- enum value in the transaction that adds it, and the CHECKs of the next migration name them.
ALTER TYPE "QCDecisionResult" ADD VALUE 'RECHECK';
ALTER TYPE "QCDecisionResult" ADD VALUE 'RELEASED';
ALTER TYPE "QCAttachmentOwnerType" ADD VALUE 'COUNT';
