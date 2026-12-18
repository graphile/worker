---
"graphile-worker": patch
---

Add `addJobWithClient()` and `addJobsWithClient()` to `WorkerUtils`, so you can
add jobs using your own client, for example inside your own transaction.
