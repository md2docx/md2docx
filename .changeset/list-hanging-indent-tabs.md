---
"@m2d/list": minor
---

Fix ordered and bullet list alignment across Word/LibreOffice by adding `hanging` indent, explicit `tabStops` matching `indent.left`, and `LevelSuffix.TAB` on every numbering level.

Add optional `indent` (`@default 0.5`) and `indentStep` (`@default 0.25`) options to `IListPluginOptions`, applied to both default ordered and bullet levels.
