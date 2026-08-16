import initial from "./001_initial.ts"
import blobIdentity from "./003_blob_identity.ts"
import reviewDecisions from "./20260816000107_review_decisions.ts"

/**
 * Ids are global, not per module. The shells run one ledger across every
 * module's migrations, and a migration only applies when its id is above the
 * highest already applied — so the original per-module prefixes (catalog 1xxx,
 * collections 2xxx) meant a new catalog migration numbered 1002 would sort below
 * an applied 2001 and never run on an existing database.
 *
 * New migrations take the next id above every module's, whichever module they
 * belong to.
 */
export const migrations = {
  "1001_initial": initial,
  "3001_blob_identity": blobIdentity,
  "20260816000107_review_decisions": reviewDecisions
} as const
