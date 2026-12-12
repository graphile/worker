---
"graphile-worker": patch
---

Retry database calls that fail because Postgres restarted (`57P01`,
`ECONNREFUSED`, `ECONNRESET` and "Connection terminated unexpectedly") instead
of exiting the worker. A retried `failJob` now only applies to the attempt it
was for, so a replay after a lost reply can't unlock the job's next attempt.
