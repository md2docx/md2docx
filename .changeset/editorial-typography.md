---
"@m2d/editorial": minor
"@m2d/frontmatter": minor
---

Add the new `@m2d/editorial` plugin supporting `kicker`, `subtitle`, `byline` (config-driven and frontmatter-derived), `leadParagraph`, and `caption`, keeping `@m2d/core` lean.

Expose parsed frontmatter metadata on `tree.data.frontmatter` in `@m2d/frontmatter` so downstream plugins can consume it cleanly.
