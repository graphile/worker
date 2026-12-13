---
"graphile-worker": patch
---

Fix rare issue where "Release called on client which has already been released
to the pool." might be thrown when client is released whilst it's `LISTEN` is
still in flight.
