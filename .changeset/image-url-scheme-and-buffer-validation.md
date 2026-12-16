---
"@m2d/image": patch
"@m2d/image-wasm": patch
---

Validate fetchable URL schemes in `imagePlugin` and `wasmImagePlugin`, normalize `imageBuffer` via `toArrayBuffer()`, reject missing image URLs without buffers, and respect explicit `layout: false`.
