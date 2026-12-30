---
"@m2d/core": patch
"@m2d/table": patch
---

Fix solid black table header backgrounds by using `ShadingType.CLEAR` instead of `ShadingType.SOLID` (with a neutral `#F1F5F9` default header fill and `#CBD5E1` borders), and render tables inside document headers/footers as borderless, unshaded layout tables without inner-cell divider borders.
