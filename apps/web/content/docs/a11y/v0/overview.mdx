# @m2d/a11y <img src="https://raw.githubusercontent.com/mayank1513/mayank1513/main/popper.png" style="height: 40px"/>

<p className="flex gap-2">
  <a href="https://github.com/md2docx/md2docx/actions/workflows/ci.yml" rel="noopener noreferrer">
    <img alt="CI" src="https://github.com/md2docx/md2docx/actions/workflows/ci.yml/badge.svg" />
  </a>
  <a href="https://codecov.io/gh/md2docx/md2docx/tree/main/packages/@m2d/a11y" rel="noopener noreferrer">
    <img alt="codecov" src="https://codecov.io/gh/md2docx/md2docx/graph/badge.svg?flag=@m2d/a11y" />
  </a> 
  <a href="https://npmjs.com/package/@m2d/a11y" rel="noopener noreferrer">
    <img alt="npm version" src="https://img.shields.io/npm/v/@m2d/a11y" />
  </a>
  <a href="https://npmjs.com/package/@m2d/a11y" rel="noopener noreferrer">
    <img alt="npm downloads" src="https://img.shields.io/npm/d18m/@m2d/a11y" />
  </a>
  <a href="https://npmjs.com/package/@m2d/a11y" rel="noopener noreferrer">
    <img alt="npm bundle size" src="https://img.shields.io/bundlephobia/minzip/@m2d/a11y" />
  </a>
  <img alt="license" src="https://img.shields.io/npm/l/@m2d/a11y" />
</p>

> @m2d/a11y: Opt-in accessibility plugin for `@m2d/core` — enriches DOCX accessibility metadata (`w:lang`, `title`, fallback `altText`, heading normalization) and audits MDAST content against common WCAG / Word Accessibility Checker rules.

---

## ✨ Why @m2d/a11y?

- **Enriches output automatically**: Sets default document language (`w:lang`), derives missing `docxProps.title` from frontmatter or the first H1, populates fallback `altText` on generated visuals (SVG, Mermaid, Chart.js), marks decorative images, and optionally normalizes skipped heading levels.
- **Audits before export**: Reports missing titles/languages, skipped headings, missing alt text, empty/generic/bare-URL links, empty table header cells, and WCAG 2.1 contrast ratio failures via `onIssue`, `onReport`, or `strict` mode.

---

## 📦 Installation

```bash
$ pnpm add @m2d/core @m2d/a11y
```

**_or_**

```bash
$ npm install @m2d/core @m2d/a11y
```

**_or_**

```bash
$ yarn add @m2d/core @m2d/a11y
```

> `@m2d/core` is a peer dependency (`^2.0.0`). Umbrella packages (`mdast2docx`, `@m2d/remark-docx`, `@m2d/remark-docx-node`, `@m2d/md2docx`, `@m2d/cli`) already include `@m2d/core` and expose `a11y` as an opt-in option.

## Usage

```ts
import { toDocx } from "@m2d/core";
import { a11yPlugin } from "@m2d/a11y";

const bytes = await toDocx(
  mdast,
  {},
  {},
  {
    plugins: [
      a11yPlugin({
        lang: "en-US",
        normalizeHeadings: true,
        decorativeUrls: [/divider\.svg$/],
        contrastPairs: [
          {
            foreground: "#475569",
            background: "#ffffff",
            label: "body caption",
          },
        ],
        onReport: (issues) => {
          if (issues.length > 0) console.warn("A11y issues:", issues);
        },
      }),
    ],
  },
);
```

### Standalone Auditing

```ts
import { auditA11y } from "@m2d/a11y";

const issues = auditA11y(mdast, docxProps, { lang: "en-US" });
```

## What It Does

| Feature                                                           | Type               | Default                    |
| :---------------------------------------------------------------- | :----------------- | :------------------------- |
| Document language (`w:lang`) from option or frontmatter           | Auto-enrich + Warn | Enabled                    |
| Derive missing `docxProps.title` from first H1 / frontmatter      | Auto-enrich + Warn | `deriveTitle: true`        |
| Heading hierarchy (`h1` → `h3`)                                   | Warn or Normalize  | `normalizeHeadings: false` |
| Fallback `altText` for generated visuals (SVG, Mermaid, Chart.js) | Auto-enrich        | `autoAlt: true`            |
| Decorative image exemption (`decorativeUrls`)                     | Auto-enrich        | Disabled                   |
| Empty, generic, or bare-URL link text                             | Audit              | `checkLinks: true`         |
| Empty table header cells                                          | Audit              | `checkTables: true`        |
| WCAG 2.1 contrast ratio checks (`contrastPairs`)                  | Audit              | Optional                   |
| Fail build on `"error"` issues (`strict`)                         | Enforce            | `strict: false`            |

## License

This library is licensed under the MIT open-source license.

<hr />

<p align="center">with 💖 by <a href="https://mayankchaudhari.com" target="_blank">Mayank Kumar Chaudhari</a></p>
