import type { IDocxProps, IPlugin, Optional } from "@m2d/core";
import type { Heading, Image, Link, Root, RootContent, Table } from "mdast";

/**
 * Identifiers for accessibility audit rules reported by `@m2d/a11y`.
 */
export type A11yRuleId =
  | "missing-title"
  | "missing-lang"
  | "empty-heading"
  | "skipped-heading"
  | "missing-alt"
  | "filename-alt"
  | "empty-link-text"
  | "generic-link-text"
  | "bare-url-link"
  | "empty-table-header"
  | "low-contrast";

/**
 * Severity levels for {@link A11yIssue}.
 */
export type A11ySeverity = "error" | "warning" | "info";

/**
 * A single accessibility finding detected during AST auditing.
 */
export interface A11yIssue {
  /** Rule identifier that triggered this finding. */
  rule: A11yRuleId;
  /** Severity classification. */
  severity: A11ySeverity;
  /** Human-readable remediation guidance. */
  message: string;
  /** MDAST node type associated with the issue, if applicable. */
  nodeType?: string;
}

/**
 * A foreground/background color pair to check against WCAG contrast ratios.
 */
export interface ContrastPair {
  /** Hex foreground color (e.g. `"#475569"`). */
  foreground: string;
  /** Hex background color (e.g. `"#ffffff"`). */
  background: string;
  /** Optional descriptive label for warnings. */
  label?: string;
  /** Minimum WCAG contrast ratio. @default `4.5` */
  minRatio?: number;
}

/**
 * Configuration options for {@link a11yPlugin} and {@link auditA11y}.
 */
export interface A11yPluginOptions {
  /**
   * Default BCP-47 language tag (e.g. `"en-US"`, `"fr-FR"`).
   * Written to `docxProps.styles.default.document.run.language` when unset.
   */
  lang?: string;
  /** Derive missing `docxProps.title` from the first H1 heading. @default `true` */
  deriveTitle?: boolean;
  /**
   * When `true`, clamps skipped heading levels (`h1` → `h3` becomes `h1` → `h2`).
   * When `false`, emits a `"skipped-heading"` warning instead. @default `false`
   */
  normalizeHeadings?: boolean;
  /** Auto-populate fallback `altText` on generated visuals (SVG, Mermaid, Chart.js) when missing. @default `true` */
  autoAlt?: boolean;
  /** Image URL patterns to mark as decorative (exempt from `"missing-alt"`). */
  decorativeUrls?: Array<string | RegExp>;
  /** Check links for empty text, generic labels, and bare URLs. @default `true` */
  checkLinks?: boolean;
  /**
   * Keep raw bare URLs / `mailto:` / `tel:` autolinks untouched and suppress `bare-url-link` notices.
   * When `false`, cleans visible display text (e.g. `https://ok.com/` → `ok.com`) and truncates long URLs.
   * @default `false`
   */
  allowBareUrls?: boolean;
  // promptshield-ignore
  /** Maximum visible length for auto-cleaned bare URL link text before truncating with `…`. @default `48` */
  maxUrlLength?: number;
  /** Check data tables for empty first-row header cells. @default `true` */
  checkTables?: boolean;
  /** Custom foreground/background hex color pairs to validate against WCAG contrast thresholds. */
  contrastPairs?: ContrastPair[];
  /** Read `lang`, `language`, and `title` from `tree.data.frontmatter` when present. @default `true` */
  useFrontmatter?: boolean;
  /** Throw an Error when any `"error"`-severity issue is detected. @default `false` */
  strict?: boolean;
  /** Callback invoked for each detected issue. */
  onIssue?: (issue: A11yIssue) => void;
  /** Callback invoked once per document with all collected issues. */
  onReport?: (issues: A11yIssue[]) => void;
}

const GENERIC_LINK_LABELS = new Set([
  "click here",
  "here",
  "read more",
  "learn more",
  "link",
  "more",
  "this link",
]);

const BARE_URL_RE = /^(?:https?:\/\/|mailto:|tel:)\S+$/i;
const FILENAME_ALT_RE =
  /^(?:img|image|dsc|screenshot|shot|photo|pic|fig|figure)?[_-]?[a-z0-9_-]*\.(?:png|jpe?g|gif|webp|svg|bmp|tiff?)$/i;
const DEFAULT_MAX_URL_LENGTH = 48;

/**
 * Formats a bare URL, `mailto:`, or `tel:` autolink into concise, screen-reader-friendly text.
 */
const formatBareUrlLabel = (rawUrl: string, maxLength: number): string => {
  let label = rawUrl
    .replace(/^https?:\/\/(?:www\.)?/i, "")
    .replace(/^(?:mailto|tel):/i, "")
    .replace(/\/+$/, "");
  if (maxLength > 1 && label.length > maxLength) {
    label = `${label.slice(0, maxLength - 1)}…`;
  }
  return label;
};

/**
 * Normalizes a BCP-47 language tag by trimming whitespace and replacing underscores with hyphens.
 */
const normalizeLangTag = (lang: string): string =>
  lang.trim().replace(/_/g, "-");

/**
 * Extracts concatenated plain text from any MDAST node.
 */
const getPlainText = (node: unknown): string => {
  if (!node || typeof node !== "object") return "";
  const record = node as { value?: unknown; children?: unknown[] };
  if (typeof record.value === "string") return record.value;
  if (Array.isArray(record.children)) {
    return record.children.map(getPlainText).join("");
  }
  return "";
};

/**
 * Parses a 3- or 6-digit hex color string into normalized RGB channels (0–255).
 */
const parseHexColor = (hex: string): [number, number, number] | undefined => {
  const cleaned = hex.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(cleaned)) {
    return [
      Number.parseInt(cleaned[0] + cleaned[0], 16),
      Number.parseInt(cleaned[1] + cleaned[1], 16),
      Number.parseInt(cleaned[2] + cleaned[2], 16),
    ];
  }
  if (/^[0-9a-f]{6}$/i.test(cleaned)) {
    return [
      Number.parseInt(cleaned.slice(0, 2), 16),
      Number.parseInt(cleaned.slice(2, 4), 16),
      Number.parseInt(cleaned.slice(4, 6), 16),
    ];
  }
  return undefined;
};

/**
 * Computes WCAG 2.1 relative luminance for a single sRGB channel value (0–255).
 */
const channelLuminance = (channel: number): number => {
  const normalized = channel / 255;
  return normalized <= 0.03928
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4;
};

/**
 * Computes the WCAG 2.1 contrast ratio between two hex colors.
 * Returns `1` if either color cannot be parsed.
 */
export const computeContrastRatio = (
  foreground: string,
  background: string,
): number => {
  const fgRgb = parseHexColor(foreground);
  const bgRgb = parseHexColor(background);
  if (!fgRgb || !bgRgb) return 1;

  const fgLum =
    0.2126 * channelLuminance(fgRgb[0]) +
    0.7152 * channelLuminance(fgRgb[1]) +
    0.0722 * channelLuminance(fgRgb[2]);
  const bgLum =
    0.2126 * channelLuminance(bgRgb[0]) +
    0.7152 * channelLuminance(bgRgb[1]) +
    0.0722 * channelLuminance(bgRgb[2]);

  const lighter = Math.max(fgLum, bgLum);
  const darker = Math.min(fgLum, bgLum);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
};

/**
 * Resolves the effective document language from plugin options or frontmatter.
 */
const resolveLanguage = (
  options: A11yPluginOptions,
  frontmatter?: Record<string, unknown>,
): string | undefined => {
  if (options.lang?.trim()) return normalizeLangTag(options.lang);
  if (options.useFrontmatter === false || !frontmatter) return undefined;
  const fmLang = frontmatter["lang"] ?? frontmatter["language"];
  return typeof fmLang === "string" && fmLang.trim()
    ? normalizeLangTag(fmLang)
    : undefined;
};

/**
 * Sets `docxProps.styles.default.document.run.language` if not already specified.
 */
const applyLanguageToDocxProps = (
  docxProps: IDocxProps | undefined,
  lang: string,
): void => {
  if (!docxProps) return;
  const mutableProps = docxProps as {
    styles?: {
      default?: {
        document?: {
          run?: { language?: { value?: string } };
        };
      };
    };
  };
  mutableProps.styles ??= {};
  mutableProps.styles.default ??= {};
  mutableProps.styles.default.document ??= {};
  mutableProps.styles.default.document.run ??= {};
  if (!mutableProps.styles.default.document.run.language?.value) {
    mutableProps.styles.default.document.run.language = { value: lang };
  }
};

/**
 * Returns `true` when an image URL matches any configured decorative URL pattern.
 */
const isDecorativeImage = (
  url: string,
  patterns?: Array<string | RegExp>,
): boolean => {
  if (!patterns || patterns.length === 0) return false;
  return patterns.some((pattern) =>
    typeof pattern === "string" ? url.includes(pattern) : pattern.test(url),
  );
};

/**
 * Generates concise fallback alt text for diagram/SVG visual nodes.
 */
const resolveFallbackVisualAlt = (node: {
  type?: string;
  data?: Record<string, unknown>;
}): string | undefined => {
  const data = node.data;
  if (typeof data?.["mermaid"] === "string") {
    return "Mermaid diagram";
  }
  if (typeof data?.["chartType"] === "string") {
    const title =
      typeof data?.["chartTitle"] === "string" && data["chartTitle"].trim()
        ? `: ${data["chartTitle"].trim()}`
        : "";
    return `${data["chartType"]} chart${title}`;
  }
  if (node.type === "svg") {
    return "Embedded vector diagram";
  }
  return undefined;
};

/**
 * Records an issue and invokes `options.onIssue` if provided.
 */
const recordIssue = (
  issues: A11yIssue[],
  options: A11yPluginOptions,
  issue: A11yIssue,
): void => {
  issues.push(issue);
  options.onIssue?.(issue);
};

/**
 * Audits and optionally enhances a single heading node for hierarchy compliance.
 */
const processHeading = (
  heading: Heading,
  state: { lastHeadingDepth: number; firstH1Title?: string },
  options: A11yPluginOptions,
  issues: A11yIssue[],
): void => {
  const text = getPlainText(heading).trim();
  if (!text) {
    recordIssue(issues, options, {
      rule: "empty-heading",
      severity: "warning",
      nodeType: "heading",
      message: `Empty H${heading.depth} heading found. Add descriptive text or remove the heading.`,
    });
    return;
  }
  if (heading.depth === 1 && !state.firstH1Title) {
    state.firstH1Title = text;
  }

  if (
    state.lastHeadingDepth > 0 &&
    heading.depth > state.lastHeadingDepth + 1
  ) {
    if (options.normalizeHeadings) {
      heading.depth = Math.min(
        6,
        state.lastHeadingDepth + 1,
      ) as Heading["depth"];
    } else {
      recordIssue(issues, options, {
        rule: "skipped-heading",
        severity: "warning",
        nodeType: "heading",
        message: `Heading level jumped from H${state.lastHeadingDepth} to H${heading.depth} ("${text || "untitled"}"). Use sequential heading levels.`,
      });
    }
  }
  state.lastHeadingDepth = heading.depth;
};

/**
 * Audits and optionally enriches an image or SVG node with alt text metadata.
 */
const processVisualNode = (
  node:
    | Image
    | {
        type: string;
        alt?: string;
        url?: string;
        data?: Record<string, unknown>;
      },
  options: A11yPluginOptions,
  issues: A11yIssue[],
): void => {
  if (!node.data) {
    node.data = {};
  }
  const data = node.data as Record<string, unknown>;
  const altTextObj = data["altText"] as
    | { name?: string; description?: string; title?: string }
    | undefined;
  const currentAlt = (
    node.alt ??
    altTextObj?.name ??
    altTextObj?.description ??
    ""
  ).trim();

  if (node.type === "image" && typeof node.url === "string") {
    if (isDecorativeImage(node.url, options.decorativeUrls)) {
      data["altText"] = { name: "", description: "", title: "" };
      data["decorative"] = true;
      return;
    }
  }

  if (currentAlt) {
    if (FILENAME_ALT_RE.test(currentAlt)) {
      recordIssue(issues, options, {
        rule: "filename-alt",
        severity: "warning",
        nodeType: node.type,
        message: `Alt text "${currentAlt}" looks like a raw filename. Provide a meaningful description instead.`,
      });
    }
    return;
  }

  if (options.autoAlt !== false) {
    const fallback = resolveFallbackVisualAlt({ type: node.type, data });
    if (fallback) {
      node.alt = fallback;
      data["altText"] = {
        name: fallback,
        description: fallback,
        title: fallback,
      };
      return;
    }
  }

  recordIssue(issues, options, {
    rule: "missing-alt",
    severity: "error",
    nodeType: node.type,
    message:
      node.type === "image" && typeof node.url === "string"
        ? `Image "${node.url}" is missing alt text.`
        : "Visual node is missing alt text.",
  });
};

/**
 * Audits a link node for empty, generic, or bare-URL link text.
 */
const processLinkNode = (
  link: Link,
  options: A11yPluginOptions,
  issues: A11yIssue[],
): void => {
  if (Array.isArray(link.children) && link.children.length > 0) {
    const firstChild = link.children[0];
    const lastChild = link.children[link.children.length - 1];
    if (firstChild?.type === "text") {
      firstChild.value = firstChild.value.trimStart();
    }
    if (lastChild?.type === "text") {
      lastChild.value = lastChild.value.trimEnd();
    }
  }

  const text = getPlainText(link).trim();
  if (
    link.title &&
    text &&
    link.title.trim().toLowerCase() === text.toLowerCase()
  ) {
    delete link.title;
  }

  if (options.checkLinks === false) return;
  if (!text) {
    recordIssue(issues, options, {
      rule: "empty-link-text",
      severity: "error",
      nodeType: "link",
      message: `Link to "${link.url}" has empty text.`,
    });
    return;
  }
  if (GENERIC_LINK_LABELS.has(text.toLowerCase())) {
    recordIssue(issues, options, {
      rule: "generic-link-text",
      severity: "warning",
      nodeType: "link",
      message: `Link text "${text}" is too generic. Use descriptive text indicating the destination.`,
    });
    return;
  }
  if (BARE_URL_RE.test(text)) {
    if (options.allowBareUrls) return;
    const cleaned = formatBareUrlLabel(
      text,
      options.maxUrlLength ?? DEFAULT_MAX_URL_LENGTH,
    );
    if (
      link.children.length === 1 &&
      link.children[0]?.type === "text" &&
      cleaned
    ) {
      link.children[0].value = cleaned;
    }
    if (cleaned.includes("/") || cleaned.endsWith("…")) {
      recordIssue(issues, options, {
        rule: "bare-url-link",
        severity: "info",
        nodeType: "link",
        message: `Link uses a bare URL ("${text}") as visible text (shortened to "${cleaned}"). Consider descriptive link text.`,
      });
    }
  }
};

/**
 * Audits a table node for empty header cells in its first row.
 */
const processTableNode = (
  table: Table,
  options: A11yPluginOptions,
  issues: A11yIssue[],
): void => {
  if (options.checkTables === false) return;
  const headerRow = table.children?.[0];
  if (!headerRow || !Array.isArray(headerRow.children)) return;
  const hasEmptyHeader = headerRow.children.some(
    (cell) => getPlainText(cell).trim().length === 0,
  );
  if (hasEmptyHeader) {
    recordIssue(issues, options, {
      rule: "empty-table-header",
      severity: "warning",
      nodeType: "table",
      message: "Table header row contains one or more empty header cells.",
    });
  }
};

/**
 * Recursively walks MDAST nodes, applying accessibility enrichments and collecting issues.
 */
const walkNodes = (
  nodes: unknown[],
  state: { lastHeadingDepth: number; firstH1Title?: string },
  options: A11yPluginOptions,
  issues: A11yIssue[],
): void => {
  for (const rawNode of nodes) {
    if (!rawNode || typeof rawNode !== "object") continue;
    const node = rawNode as RootContent & { children?: unknown[] };

    if (node.type === "heading") {
      processHeading(node as Heading, state, options, issues);
    } else if (
      node.type === "image" ||
      (node as { type: string }).type === "svg"
    ) {
      processVisualNode(node as Image, options, issues);
    } else if (node.type === "link") {
      processLinkNode(node as Link, options, issues);
    } else if (node.type === "table") {
      processTableNode(node as Table, options, issues);
    }

    if (Array.isArray(node.children)) {
      walkNodes(node.children, state, options, issues);
    }
  }
};

/**
 * Target-agnostic document metadata enriched by {@link auditMdastA11y}.
 * Works directly with `@m2p/core` `IPdfProps` and adapted `@m2d/core` `IDocxProps`.
 */
export interface A11yDocumentMeta {
  /** Document title metadata. */
  title?: string;
  /** BCP-47 document language tag (e.g. `"en-US"`). */
  lang?: string;
}

/**
 * Runs target-agnostic accessibility checks and optional AST/metadata enhancements
 * against an MDAST tree, populating `meta.title` and normalized `meta.lang`.
 */
export const auditMdastA11y = (
  tree: Root,
  meta?: A11yDocumentMeta,
  options: A11yPluginOptions = {},
): A11yIssue[] => {
  const issues: A11yIssue[] = [];
  const frontmatter = (
    tree.data as { frontmatter?: Record<string, unknown> } | undefined
  )?.frontmatter;

  const state: { lastHeadingDepth: number; firstH1Title?: string } = {
    lastHeadingDepth: 0,
  };

  if (Array.isArray(tree.children)) {
    walkNodes(tree.children, state, options, issues);
  }

  const fmTitle =
    options.useFrontmatter !== false &&
    typeof frontmatter?.["title"] === "string" &&
    frontmatter["title"].trim()
      ? frontmatter["title"].trim()
      : undefined;

  if (meta && !meta.title) {
    const derived =
      fmTitle ??
      (options.deriveTitle !== false ? state.firstH1Title : undefined);
    if (derived) {
      meta.title = derived;
    }
  }

  if (meta && !meta.title) {
    recordIssue(issues, options, {
      rule: "missing-title",
      severity: "warning",
      message: "Document is missing a title metadata field.",
    });
  }

  const resolvedLang = resolveLanguage(options, frontmatter);
  const existingLang = meta?.lang?.trim()
    ? normalizeLangTag(meta.lang)
    : undefined;
  const lang = resolvedLang ?? existingLang;
  if (lang) {
    if (meta && !existingLang) {
      meta.lang = lang;
    }
  } else {
    recordIssue(issues, options, {
      rule: "missing-lang",
      severity: "warning",
      message:
        "Document is missing a language tag (`a11y.lang` or frontmatter `lang`).",
    });
  }

  if (options.contrastPairs?.length) {
    for (const pair of options.contrastPairs) {
      const minRatio = pair.minRatio ?? 4.5;
      const ratio = computeContrastRatio(pair.foreground, pair.background);
      if (ratio < minRatio) {
        recordIssue(issues, options, {
          rule: "low-contrast",
          severity: "warning",
          message: `Low contrast${pair.label ? ` for ${pair.label}` : ""}: ${ratio}:1 (${pair.foreground} on ${pair.background}) is below ${minRatio}:1.`,
        });
      }
    }
  }

  options.onReport?.(issues);

  if (options.strict) {
    const errors = issues.filter((issue) => issue.severity === "error");
    if (errors.length > 0) {
      throw new Error(
        `Accessibility check failed with ${errors.length} error(s):\n${errors
          .map((err) => `- [${err.rule}] ${err.message}`)
          .join("\n")}`,
      );
    }
  }

  return issues;
};

/**
 * Runs accessibility checks and optional AST/metadata enhancements against an MDAST tree,
 * writing resolved `title` and `w:lang` onto `docxProps`.
 */
export const auditA11y = (
  tree: Root,
  docxProps?: IDocxProps,
  options: A11yPluginOptions = {},
): A11yIssue[] => {
  const mutableDocxProps = docxProps as
    | {
        title?: string;
        styles?: {
          default?: {
            document?: {
              run?: { language?: { value?: string } };
            };
          };
        };
      }
    | undefined;

  const meta: A11yDocumentMeta | undefined = docxProps
    ? {
        title: mutableDocxProps?.title,
        lang: mutableDocxProps?.styles?.default?.document?.run?.language?.value,
      }
    : undefined;

  const issues = auditMdastA11y(tree, meta, options);

  if (mutableDocxProps && meta) {
    if (!mutableDocxProps.title && meta.title) {
      mutableDocxProps.title = meta.title;
    }
    if (meta.lang) {
      applyLanguageToDocxProps(docxProps, meta.lang);
    }
  }

  return issues;
};

/**
 * Opt-in `@m2d/core` plugin that enriches DOCX accessibility metadata
 * (`title`, `w:lang`, fallback `altText`, heading normalization) and audits
 * MDAST content for common WCAG / Word Accessibility Checker issues.
 */
export const a11yPlugin = (
  options: A11yPluginOptions = {},
): Optional<IPlugin> => ({
  preprocess: (tree, _definitions, docxProps) => {
    auditA11y(tree, docxProps, options);
  },
});
