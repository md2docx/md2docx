# @m2d/cache

## 2.0.1

### Patch Changes

- [#41](https://github.com/md2docx/md2docx/pull/41) [`90e8a9f`](https://github.com/md2docx/md2docx/commit/90e8a9f0cf9169d7563b21d47ebbbd0f1a7d263a) Thanks [@mayank1513](https://github.com/mayank1513)! - Reuse a single shared IndexedDB connection promise, throttle `last-accessed` metadata writes on cache hits, default `parallel` to `false` to skip redundant generator execution, and evict rejected promises from in-memory caches.

## 2.0.0

### Major Changes

- [`e1ceb83`](https://github.com/md2docx/md2docx/commit/e1ceb83f6afce43775820d31f28450cccaff00d4) Thanks [@mayank1513](https://github.com/mayank1513)! - **Breaking Change (v2):** Align ecosystem wrapper, CLI, plugin, and utility packages with `@m2d/core` v2 (`IPlugin` signatures without `docx` first argument) and `docx@^9.15.3`.

## 0.1.0

### Minor Changes

- [`ba608e8`](https://github.com/md2docx/md2docx/commit/ba608e8b1c9dcd51a3a332ba60e7d5c84735106f) Thanks [@mayank1513](https://github.com/mayank1513)! - Extract persistent caching engine into `@m2d/cache` and re-export from `@m2d/core/cache` with deprecation notice for non-breaking backward compatibility.
