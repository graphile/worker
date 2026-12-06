---
"graphile-worker": patch
---

Fix the listening client being released twice when the runner stops while its
`LISTEN` is still in flight and the connection then fails. pg-pool threw
"Release called on client which has already been released to the pool." as an
unhandled rejection, which crashes Node by default.
