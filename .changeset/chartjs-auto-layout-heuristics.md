---
"@m2d/chartjs": patch
---

Refine Chart.js auto-layout density heuristics so low-cardinality bar charts with long labels, multi-series line charts, stacked bars, multi-line labels, and `radar`/`scatter`/`bubble` charts stay in portrait instead of rotating unnecessarily.
