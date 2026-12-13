---
"graphile-worker": patch
---

Convert an internal cache from using a Map to a WeakMap, fixing a memory leak
impacting users that call Graphile Worker's methods (e.g. `run()`) many times
and provide new options objects each time. Most users will only call `run()`
once so would not be impacted by this.
