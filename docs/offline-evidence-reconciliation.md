# Offline complaint evidence reconciliation

Each offline sync invocation records a random upload attempt ID on the existing
IndexedDB queue item before uploading evidence. Photo and audio filenames include
`attempt-{id}-` within the existing complaint folders, so Storage rules and
complaint IDs retain their current shape. The receipt remains a one-field,
write-once Firestore document. Storage rules allow authenticated listing at the
two complaint evidence folder paths for crash recovery; file write and delete
rules remain scoped to the existing paths.

When a receipt already exists, the sync skips new uploads. It lists files for
the attempt IDs still on the queue item, reads the winning issue from the server,
and deletes only those attempt-owned paths absent from the issue's `photos` and
`audioNote` manifest. The same comparison runs when another attempt wins during
this invocation. A matching path is never deleted, even if a mock adapter or
unexpected retry returned it as a new upload.

If a tab closes after uploading but before committing, the queue still holds
the attempt ID. Its next retry can list and reconcile those files. Deletion of
an already missing object counts as success. Other failures get at most three
immediate attempts; an unreadable winner or unresolved deletion rejects sync so
the existing queue and its normal backoff retain the manifest for a later try.
No second queue or external cleanup service is required.

Legacy unmarked files are never enumerated for receipt replay because their
upload ownership cannot be proved. A queue item removed outside the normal sync
flow also removes its recovery manifest. Those cases require manual Storage
maintenance if orphaned files need to be reclaimed.
