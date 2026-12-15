---
"@m2d/chartjs": patch
"@m2d/image": patch
"@m2d/image-node": patch
---

Pass pre-rendered Chart.js PNG bytes directly from `@m2d/chartjs` to `@m2d/image` and `@m2d/image-node` via `node.data.imageBuffer` (`Uint8Array`), eliminating base64 `data:` URL encoding and decoding overhead.
