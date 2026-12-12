---
"graphile-worker": patch
---

Wait for job outcomes to be written before a graceful shutdown completes when
`completeJobBatchDelay`/`failJobBatchDelay` are unset. Previously jobs aborted
(or finished) during shutdown could be left locked until the stale-lock sweep,
because the process could exit before their `failJob`/`completeJob` query ran.
