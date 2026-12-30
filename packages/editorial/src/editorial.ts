import type { IPlugin, Root, RootContent } from "@m2d/core";
import type { IParagraphOptions } from "docx";
import type { Paragraph } from "mdast";

/**
 * Styling options for the first text paragraph immediately after a document Title (`# Heading`).
 */
export interface LeadParagraphStyleOptions {
  /** Font size in half-points (e.g. `26` = 13pt). @default 26 */
  size?: number;
  /** Hex color (e.g. `"475569"` or `"#475569"`). @default "475569" */
  color?: string;
  /** Spacing below the lead paragraph in twips. @default 200 */
  spacingAfter?: number;
  /** Render the lead paragraph in italics. @default false */
  italic?: boolean;
  /** Additional paragraph-level overrides (alignment, borders, etc.). */
  paragraph?: Omit<IParagraphOptions, "children">;
}

/**
 * Styling options for caption paragraphs immediately following an image, diagram, chart, or table.
 */
export interface CaptionStyleOptions {
  /** Font size in half-points (e.g. `20` = 10pt). @default 20 */
  size?: number;
  /** Hex color (e.g. `"64748B"` or `"#64748B"`). @default "64748B" */
  color?: string;
  /** Render caption text in italics. @default true */
  italic?: boolean;
  /** Paragraph alignment. @default "center" */
  alignment?: IParagraphOptions["alignment"];
  /** Spacing before/after in twips. @default { before: 40, after: 160 } */
  spacing?: IParagraphOptions["spacing"];
  /** Additional paragraph-level overrides. */
  paragraph?: Omit<IParagraphOptions, "children">;
}

/**
 * Options for a kicker / eyebrow label rendered immediately above the document Title.
 */
export interface KickerOptions {
  /** Kicker / eyebrow text (falls back to `frontmatter.kicker` / `frontmatter.eyebrow`). */
  text?: string;
  /** Font size in half-points (e.g. `18` = 9pt). @default 18 */
  size?: number;
  /** Hex color (e.g. `"2563EB"` or `"#2563EB"`). @default "2563EB" */
  color?: string;
  /** Uppercase the kicker text. @default true */
  allCaps?: boolean;
  /** Render kicker text bold. @default true */
  bold?: boolean;
  /** Character spacing in twentieths of a point. @default 40 */
  characterSpacing?: number;
  /** Additional paragraph-level overrides. */
  paragraph?: Omit<IParagraphOptions, "children">;
}

/**
 * Options for a subtitle rendered immediately below the document Title.
 */
export interface SubtitleOptions {
  /** Subtitle text (falls back to `frontmatter.subtitle`). */
  text?: string;
  /** Font size in half-points (e.g. `28` = 14pt). @default 28 */
  size?: number;
  /** Hex color (e.g. `"475569"` or `"#475569"`). @default "475569" */
  color?: string;
  /** Render subtitle text in italics. @default false */
  italic?: boolean;
  /** Additional paragraph-level overrides. */
  paragraph?: Omit<IParagraphOptions, "children">;
}

/**
 * Options for a byline / metadata strip rendered below the document Title (and optional subtitle).
 */
export interface BylineOptions {
  /** Explicit pre-formatted byline text (overrides `author` / `date` / `version`). */
  text?: string;
  /** Author name(s) (falls back to `frontmatter.author` / `frontmatter.creator`). */
  author?: string;
  /** Publication or revision date (falls back to `frontmatter.date`). */
  date?: string;
  /** Document version label (falls back to `frontmatter.version`). */
  version?: string | number;
  /** Separator between metadata fields. @default " · " */
  separator?: string;
  /** Font size in half-points (e.g. `20` = 10pt). @default 20 */
  size?: number;
  /** Hex color (e.g. `"64748B"` or `"#64748B"`). @default "64748B" */
  color?: string;
  /** Spacing below the byline in twips. @default 200 */
  spacingAfter?: number;
  /** Additional paragraph-level overrides. */
  paragraph?: Omit<IParagraphOptions, "children">;
}

/**
 * Options for {@link editorialPlugin}.
 */
export interface EditorialPluginOptions {
  /**
   * Kicker / eyebrow label rendered immediately above the first H1 title.
   * Pass a string, {@link KickerOptions}, or `false` to ignore frontmatter.
   */
  kicker?: string | KickerOptions | false;
  /**
   * Subtitle rendered immediately below the first H1 title using Word's `Subtitle` style.
   * Pass a string, {@link SubtitleOptions}, or `false` to ignore frontmatter.
   */
  subtitle?: string | SubtitleOptions | false;
  /**
   * Byline / metadata strip rendered below the first H1 title (and optional subtitle).
   * Pass a string, {@link BylineOptions}, or `false` to ignore frontmatter.
   */
  byline?: string | BylineOptions | false;
  /**
   * Style the first text paragraph immediately after the first H1 title as a lead paragraph.
   * Pass `true` for defaults (13pt, `#475569`, `spacing.after: 200`), or customize with {@link LeadParagraphStyleOptions}.
   * @default true
   */
  leadParagraph?: boolean | LeadParagraphStyleOptions;
  /**
   * Style text paragraphs immediately after an image, diagram, chart, or table as captions.
   * Pass `true` for defaults (10pt, italic, centered, `#64748B`), or customize with {@link CaptionStyleOptions}.
   * @default true
   */
  caption?: boolean | CaptionStyleOptions;
  /**
   * Whether to automatically fall back to `root.data.frontmatter` (populated by `@m2d/frontmatter`)
   * for `kicker`/`eyebrow`, `subtitle`, and `byline` (`author`, `date`, `version`).
   * @default true
   */
  useFrontmatter?: boolean;
}

/** Strips an optional leading `#` from a hex color string. */
const stripHexHash = (color: string): string => color.replace(/^#/, "");

/** Extracts concatenated plain text from an MDAST node tree. */
const getPlainText = (node: RootContent): string => {
  if ("value" in node && typeof node.value === "string") return node.value;
  if ("children" in node && Array.isArray(node.children)) {
    return (node.children as RootContent[]).map(getPlainText).join("");
  }
  return "";
};

/** Returns `true` when a paragraph contains only visual nodes (image/SVG) and no text. */
const isVisualOnlyParagraph = (node: RootContent): boolean => {
  if (node.type !== "paragraph" || !Array.isArray(node.children)) return false;
  const hasVisual = node.children.some((child) => {
    const childType =
      (child as { type?: string; _type?: string })._type ?? child.type;
    return (
      childType === "image" ||
      childType === "svg" ||
      childType === "imageReference"
    );
  });
  return hasVisual && !getPlainText(node).trim();
};

/** Creates a single-text-run MDAST `paragraph` node with attached DOCX styling data. */
const createStyledParagraph = (
  text: string,
  data: Record<string, unknown>,
): Paragraph => ({
  type: "paragraph",
  children: [{ type: "text", value: text }],
  data: data as Paragraph["data"],
});

/** Resolves effective kicker text and style options from config or frontmatter. */
const resolveKicker = (
  opt: EditorialPluginOptions["kicker"],
  fm?: Record<string, unknown>,
): { text: string; opts: KickerOptions } | undefined => {
  if (opt === false) return undefined;
  const opts: KickerOptions = typeof opt === "object" ? opt : {};
  const fmKicker =
    typeof fm?.kicker === "string"
      ? fm.kicker
      : typeof fm?.eyebrow === "string"
        ? fm.eyebrow
        : undefined;
  const text = (
    typeof opt === "string" ? opt : (opts.text ?? fmKicker)
  )?.trim();
  return text ? { text, opts } : undefined;
};

/** Resolves effective subtitle text and style options from config or frontmatter. */
const resolveSubtitle = (
  opt: EditorialPluginOptions["subtitle"],
  fm?: Record<string, unknown>,
): { text: string; opts: SubtitleOptions } | undefined => {
  if (opt === false) return undefined;
  const opts: SubtitleOptions = typeof opt === "object" ? opt : {};
  const fmSubtitle = typeof fm?.subtitle === "string" ? fm.subtitle : undefined;
  const text = (
    typeof opt === "string" ? opt : (opts.text ?? fmSubtitle)
  )?.trim();
  return text ? { text, opts } : undefined;
};

/** Resolves effective byline metadata text and style options from config or frontmatter. */
const resolveByline = (
  opt: EditorialPluginOptions["byline"],
  fm?: Record<string, unknown>,
): { text: string; opts: BylineOptions } | undefined => {
  if (opt === false) return undefined;
  const opts: BylineOptions = typeof opt === "object" ? opt : {};
  if (typeof opt === "string" && opt.trim()) {
    return { text: opt.trim(), opts };
  }
  if (typeof opts.text === "string" && opts.text.trim()) {
    return { text: opts.text.trim(), opts };
  }
  if (typeof fm?.byline === "string" && fm.byline.trim()) {
    return { text: fm.byline.trim(), opts };
  }
  if (fm?.byline === false && opt === undefined) {
    return undefined;
  }

  const author = (
    opts.author ??
    (typeof fm?.author === "string"
      ? fm.author
      : typeof fm?.creator === "string"
        ? fm.creator
        : undefined)
  )?.trim();
  const date = (
    opts.date ?? (typeof fm?.date === "string" ? fm.date : undefined)
  )?.trim();
  const rawVersion =
    opts.version ??
    (typeof fm?.version === "string" || typeof fm?.version === "number"
      ? fm.version
      : undefined);

  const parts: string[] = [];
  if (author) parts.push(author);
  if (date) parts.push(date);
  if (rawVersion != null && String(rawVersion).trim()) {
    parts.push(`v${String(rawVersion).trim().replace(/^v/i, "")}`);
  }
  if (parts.length === 0) return undefined;
  return { text: parts.join(opts.separator ?? " · "), opts };
};

/** Builds the title block sequence (`kicker` → `Title` → `subtitle` → `byline`). */
const buildTitleNodes = (
  titleNode: RootContent,
  options: EditorialPluginOptions,
  fm?: Record<string, unknown>,
): RootContent[] => {
  const nodes: RootContent[] = [];
  const kicker = resolveKicker(options.kicker, fm);
  const subtitle = resolveSubtitle(options.subtitle, fm);
  const byline = resolveByline(options.byline, fm);

  if (kicker) {
    nodes.push(
      createStyledParagraph(kicker.text, {
        keepNext: true,
        spacing: { before: 0, after: 40 },
        ...kicker.opts.paragraph,
        size: kicker.opts.size ?? 18,
        color: stripHexHash(kicker.opts.color ?? "2563EB"),
        bold: kicker.opts.bold !== false,
        allCaps: kicker.opts.allCaps !== false,
        characterSpacing: kicker.opts.characterSpacing ?? 40,
      }),
    );
  }

  nodes.push(titleNode);

  if (subtitle) {
    nodes.push(
      createStyledParagraph(subtitle.text, {
        style: "Subtitle",
        keepNext: true,
        spacing: { before: 40, after: 120 },
        ...subtitle.opts.paragraph,
        size: subtitle.opts.size ?? 28,
        color: stripHexHash(subtitle.opts.color ?? "475569"),
        ...(subtitle.opts.italic ? { italics: true } : {}),
      }),
    );
  }

  if (byline) {
    nodes.push(
      createStyledParagraph(byline.text, {
        spacing: { before: 40, after: byline.opts.spacingAfter ?? 200 },
        ...byline.opts.paragraph,
        size: byline.opts.size ?? 20,
        color: stripHexHash(byline.opts.color ?? "64748B"),
      }),
    );
  }

  return nodes;
};

/** Applies lead-paragraph styling data while preserving existing spacing overrides. */
const applyLeadData = (
  node: Paragraph,
  leadOpts: LeadParagraphStyleOptions,
): void => {
  const existingData = (node.data ?? {}) as Record<string, unknown>;
  const { spacing: existingSpacing, ...restExistingData } = existingData;
  node.data = {
    ...leadOpts.paragraph,
    size: leadOpts.size ?? 26,
    color: stripHexHash(leadOpts.color ?? "475569"),
    ...(leadOpts.italic ? { italics: true } : {}),
    ...restExistingData,
    spacing: {
      after: leadOpts.spacingAfter ?? 200,
      ...(typeof existingSpacing === "object" && existingSpacing
        ? (existingSpacing as Record<string, unknown>)
        : {}),
    },
  } as Paragraph["data"];
};

/** Applies caption styling data to a paragraph immediately following a visual or table. */
const applyCaptionData = (
  node: Paragraph,
  captionOpts: CaptionStyleOptions,
): void => {
  const existingData = (node.data ?? {}) as Record<string, unknown>;
  node.data = {
    style: "Caption",
    alignment: captionOpts.alignment ?? "center",
    spacing: captionOpts.spacing ?? { before: 40, after: 160 },
    ...captionOpts.paragraph,
    size: captionOpts.size ?? 20,
    color: stripHexHash(captionOpts.color ?? "64748B"),
    ...(captionOpts.italic !== false ? { italics: true } : {}),
    ...existingData,
  } as Paragraph["data"];
};

/**
 * Transforms a list of block children in place to apply editorial constructs
 * (`kicker`, `subtitle`, `byline`, `leadParagraph`, and `caption`).
 */
const applyEditorialToChildren = (
  children: RootContent[],
  options: EditorialPluginOptions,
  fm: Record<string, unknown> | undefined,
  state: { titleHandled: boolean },
): RootContent[] => {
  const leadEnabled = Boolean(options.leadParagraph ?? true);
  const captionEnabled = Boolean(options.caption ?? true);
  const leadOpts: LeadParagraphStyleOptions =
    typeof options.leadParagraph === "object" ? options.leadParagraph : {};
  const captionOpts: CaptionStyleOptions =
    typeof options.caption === "object" ? options.caption : {};

  let expectLead = false;
  let expectCaption = false;
  const out: RootContent[] = [];

  for (const node of children) {
    if (
      (node as { type?: string }).type === "section" &&
      "children" in node &&
      Array.isArray(node.children)
    ) {
      expectLead = false;
      expectCaption = false;
      node.children = applyEditorialToChildren(
        node.children as RootContent[],
        options,
        fm,
        state,
      ) as typeof node.children;
      out.push(node);
      continue;
    }

    if (node.type === "heading" && node.depth === 1 && !state.titleHandled) {
      state.titleHandled = true;
      out.push(...buildTitleNodes(node, options, fm));
      expectLead = leadEnabled;
      expectCaption = false;
      continue;
    }

    if (node.type === "paragraph") {
      const isVisualOnly = isVisualOnlyParagraph(node);
      if (expectLead && !isVisualOnly && leadEnabled) {
        applyLeadData(node, leadOpts);
        expectLead = false;
        expectCaption = false;
      } else if (expectCaption && !isVisualOnly && captionEnabled) {
        applyCaptionData(node, captionOpts);
        expectLead = false;
        expectCaption = false;
      } else {
        expectLead = false;
        expectCaption = captionEnabled && isVisualOnly;
      }
      out.push(node);
      continue;
    }

    expectLead = false;
    expectCaption = node.type === "table" && captionEnabled;
    out.push(node);
  }

  return out;
};

/**
 * `@m2d/editorial` plugin adding opt-in editorial typography constructs:
 * `kicker` (eyebrow), `subtitle`, `byline` (config-driven + frontmatter),
 * `leadParagraph` (first text paragraph after H1), and `caption` (paragraph after image/table).
 */
export const editorialPlugin = (
  options: EditorialPluginOptions = {},
): IPlugin => ({
  preprocess: (root: Root) => {
    if (!Array.isArray(root.children)) return;
    const fm =
      options.useFrontmatter !== false
        ? (root.data as { frontmatter?: Record<string, unknown> } | undefined)
            ?.frontmatter
        : undefined;
    root.children = applyEditorialToChildren(root.children, options, fm, {
      titleHandled: false,
    });
  },
});
