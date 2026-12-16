---
"@m2d/cache": patch
---

Reuse a single shared IndexedDB connection promise, throttle `last-accessed` metadata writes on cache hits, default `parallel` to `false` to skip redundant generator execution, and evict rejected promises from in-memory caches.
