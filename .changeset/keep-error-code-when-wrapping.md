---
"graphile-worker": patch
---

Keep `code` and `syscall` when wrapping a non-`Error` value, so connection
errors from another realm (e.g. under Jest's VM modules) are still retried. Adds
a test that cuts the worker's database connections during jobs, with and without
batching.

Also retry `ECONNABORTED`, which is how Windows reports a dropped connection.
