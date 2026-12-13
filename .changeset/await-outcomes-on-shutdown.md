---
"graphile-worker": patch
---

Fix bug where leaving `completeJobBatchDelay`/`failJobBatchDelay` unset might
result in in-progress jobs being left locked on shutdown.
