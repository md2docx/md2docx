import type { RootContent } from "mdast";

type AnyFunction = (...args: never[]) => unknown;

export type Optional<T> = {
  // skipcq: JS-0296
  // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
  [K in keyof T]?: T[K] extends object
    ? T[K] extends AnyFunction
      ? T[K]
      : Optional<T[K]>
    : T[K];
};

export type Required<T> = {
  // skipcq: JS-0296
  // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
  [K in keyof T]-?: T[K] extends object
    ? T[K] extends AnyFunction
      ? T[K]
      : Required<T[K]>
    : T[K];
};

export type Mutable<T> = {
  -readonly [K in keyof T]: T[K] extends object
    ? T[K] extends AnyFunction
      ? T[K]
      : Mutable<T[K]>
    : T[K];
};

export type Immutable<T> = {
  readonly [K in keyof T]: T[K] extends object
    ? T[K] extends AnyFunction
      ? T[K]
      : Immutable<T[K]>
    : T[K];
};

/**
 * Recursively extracts plain text from an MDAST node for length and caption checks.
 */
export const extractPlainText = (node: unknown): string => {
  if (!node || typeof node !== "object") return "";
  const record = node as { value?: unknown; children?: unknown[] };
  if (typeof record.value === "string") return record.value;
  if (Array.isArray(record.children)) {
    return record.children.map(extractPlainText).join("");
  }
  return "";
};

/**
 * Zero-dependency recursive AST visitor.
 * Returning `false` from `visitor` skips descending into `node.children`.
 */
export const visitAst = <TNode extends { type: string; children?: unknown[] }>(
  node: TNode,
  visitor: (node: TNode, index?: number, parent?: TNode) => boolean | undefined,
  index?: number,
  parent?: TNode,
): void => {
  if (visitor(node, index, parent) === false) return;
  if (Array.isArray(node.children)) {
    for (let childIndex = 0; childIndex < node.children.length; childIndex++) {
      const child = node.children[childIndex];
      if (child && typeof child === "object" && "type" in child) {
        visitAst(child as TNode, visitor, childIndex, node);
      }
    }
  }
};

export interface CodeFenceMeta {
  width?: number;
  height?: number;
  maxWidth?: number;
  maxHeight?: number;
  align?: "center" | "left" | "right";
  layout?: unknown;
  theme?: string;
  fallbackMode?: "code" | "warn" | "silent";
  unbreakable?: boolean;
}

/** Parses a numeric pixel or inch dimension into rounded pixels. */
const parseDimension = (value: unknown): number | undefined => {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === "string") {
    const match = /^(\d+(?:\.\d+)?)(px|in)?$/i.exec(value.trim());
    if (!match) return undefined;
    const numericValue = Number.parseFloat(match[1]);
    return match[2]?.toLowerCase() === "in"
      ? Math.round(numericValue * 96)
      : Math.round(numericValue);
  }
  return undefined;
};

/** Parses a boolean or `"true"`/`"false"` string value. */
const parseBoolean = (value: unknown): boolean | undefined => {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
};

/** Parses a horizontal alignment value (`"left" | "center" | "right"`). */
const parseAlign = (value: unknown): CodeFenceMeta["align"] =>
  value === "left" || value === "center" || value === "right"
    ? value
    : undefined;

/** Parses a render-failure fallback mode (`"code" | "warn" | "silent"`). */
const parseFallback = (value: unknown): CodeFenceMeta["fallbackMode"] =>
  value === "code" || value === "warn" || value === "silent"
    ? value
    : undefined;

/** Parses an auto-layout preset, boolean, or configuration object. */
const parseLayout = (value: unknown): unknown => {
  if (value === false || value === "false") return false;
  if (value === true || value === "true") return true;
  if (value === "fit" || value === "rotate" || value === "landscape") {
    return value;
  }
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  return undefined;
};

/**
 * Parses JSON or `key=value` / flag fence metadata on fenced code blocks.
 */
export const parseCodeFenceMeta = (meta?: string | null): CodeFenceMeta => {
  if (!meta) return {};
  const trimmed = meta.trim();
  if (!trimmed) return {};

  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const width = parseDimension(parsed.width ?? parsed.w);
      const height = parseDimension(parsed.height ?? parsed.h);
      const maxWidth = parseDimension(parsed.maxWidth ?? parsed.maxW);
      const maxHeight = parseDimension(parsed.maxHeight ?? parsed.maxH);
      const align = parseAlign(parsed.align);
      const layout = parseLayout(parsed.layout);
      const theme = typeof parsed.theme === "string" ? parsed.theme : undefined;
      const fallbackMode = parseFallback(parsed.fallbackMode);
      const unbreakable = parseBoolean(parsed.unbreakable);
      return {
        ...(width !== undefined ? { width } : {}),
        ...(height !== undefined ? { height } : {}),
        ...(maxWidth !== undefined ? { maxWidth } : {}),
        ...(maxHeight !== undefined ? { maxHeight } : {}),
        ...(align ? { align } : {}),
        ...(layout !== undefined ? { layout } : {}),
        ...(theme ? { theme } : {}),
        ...(fallbackMode ? { fallbackMode } : {}),
        ...(unbreakable !== undefined ? { unbreakable } : {}),
      };
    } catch {
      // Fall through to key=value parsing
    }
  }

  const out: CodeFenceMeta = {};
  const tokens = trimmed.split(/\s+/);
  for (const token of tokens) {
    if (token === "unbreakable") {
      out.unbreakable = true;
      continue;
    }
    const eqIdx = token.indexOf("=");
    if (eqIdx === -1) continue;
    const rawKey = token.slice(0, eqIdx).toLowerCase();
    const rawVal = token.slice(eqIdx + 1).replace(/^(['"])(.*)\1$/, "$2");
    if (rawKey === "width" || rawKey === "w")
      out.width = parseDimension(rawVal);
    else if (rawKey === "height" || rawKey === "h")
      out.height = parseDimension(rawVal);
    else if (rawKey === "maxwidth" || rawKey === "maxw")
      out.maxWidth = parseDimension(rawVal);
    else if (rawKey === "maxheight" || rawKey === "maxh")
      out.maxHeight = parseDimension(rawVal);
    else if (rawKey === "align") out.align = parseAlign(rawVal.toLowerCase());
    else if (rawKey === "layout")
      out.layout = parseLayout(rawVal.toLowerCase());
    else if (rawKey === "theme") out.theme = rawVal;
    else if (rawKey === "fallbackmode" || rawKey === "fallback")
      out.fallbackMode = parseFallback(rawVal.toLowerCase());
    else if (rawKey === "unbreakable")
      out.unbreakable = parseBoolean(rawVal.toLowerCase());
  }
  return out;
};

/**
 * Returns `true` when `node` is a short paragraph or blockquote within `maxChars`.
 */
export const isShortIntro = (node: RootContent, maxChars = 200): boolean => {
  if (node.type !== "paragraph" && node.type !== "blockquote") return false;
  const text = extractPlainText(node).trim();
  return text.length > 0 && text.length <= maxChars;
};

/**
 * Returns `true` when `node` is a trailing caption/note suitable for keeping on a rotated page.
 */
export const isTrailingCaption = (
  node: RootContent,
  maxChars = 280,
): boolean => {
  if (node.type === "blockquote") {
    return isShortIntro(node, maxChars);
  }
  if (node.type === "paragraph") {
    const text = extractPlainText(node).trim();
    if (!text || text.length > maxChars) return false;
    return /^(?:note|source|caption|figure|table)\s*:/i.test(text);
  }
  return false;
};

export interface IAutoLayoutGroupItem<TPayload = unknown> {
  node: RootContent;
  /** Non-null key when this item triggers its own rotated/resized page; `null` for normal flow items. */
  groupKey: string | null;
  payload: TPayload;
}

export type IAutoLayoutGroupedChunk<TPayload = unknown> =
  | { kind: "plain"; item: IAutoLayoutGroupItem<TPayload> }
  | { kind: "grouped"; key: string; items: IAutoLayoutGroupItem<TPayload>[] };

export interface IGroupAutoLayoutOptions {
  /** Keep preceding heading (and optional short intro under it) with the grouped item. @default true */
  keepWithPrevious?: boolean | { maxChars?: number };
  /** Merge adjacent compatible grouped items and attach trailing captions (`maxCaptionChars` default `280`). @default true */
  mergeAdjacent?: boolean | { maxCaptionChars?: number };
}

/**
 * Groups auto-rotated/resized MDAST items with preceding headings/short intros
 * and merges adjacent compatible groups + trailing captions.
 */
export const groupAutoLayoutItems = <TPayload>(
  items: IAutoLayoutGroupItem<TPayload>[],
  options?: IGroupAutoLayoutOptions,
): IAutoLayoutGroupedChunk<TPayload>[] => {
  const keepPrev = options?.keepWithPrevious !== false;
  const maxIntroChars =
    typeof options?.keepWithPrevious === "object"
      ? (options.keepWithPrevious.maxChars ?? 200)
      : 200;
  const mergeAdj = options?.mergeAdjacent !== false;
  const maxCaptionChars =
    typeof options?.mergeAdjacent === "object"
      ? (options.mergeAdjacent.maxCaptionChars ?? 280)
      : 280;

  const out: IAutoLayoutGroupedChunk<TPayload>[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.groupKey === null) {
      out.push({ kind: "plain", item });
      continue;
    }

    const pulled: IAutoLayoutGroupItem<TPayload>[] = [];
    if (keepPrev && out.length > 0) {
      const prevEntry = out[out.length - 1];
      if (prevEntry.kind === "plain") {
        if (prevEntry.item.node.type === "heading") {
          pulled.unshift(
            (
              out.pop() as {
                kind: "plain";
                item: IAutoLayoutGroupItem<TPayload>;
              }
            ).item,
          );
        } else if (isShortIntro(prevEntry.item.node, maxIntroChars)) {
          const prev2 = out[out.length - 2];
          if (
            prev2 &&
            prev2.kind === "plain" &&
            prev2.item.node.type === "heading"
          ) {
            pulled.unshift(
              (
                out.pop() as {
                  kind: "plain";
                  item: IAutoLayoutGroupItem<TPayload>;
                }
              ).item,
            );
            pulled.unshift(
              (
                out.pop() as {
                  kind: "plain";
                  item: IAutoLayoutGroupItem<TPayload>;
                }
              ).item,
            );
          }
        }
      }
    }

    const prevOut = out[out.length - 1];
    if (
      mergeAdj &&
      prevOut?.kind === "grouped" &&
      prevOut.key === item.groupKey
    ) {
      prevOut.items.push(...pulled, item);
    } else {
      out.push({
        kind: "grouped",
        key: item.groupKey,
        items: [...pulled, item],
      });
    }

    if (mergeAdj && i + 1 < items.length) {
      const nextItem = items[i + 1];
      if (
        nextItem.groupKey === null &&
        maxCaptionChars > 0 &&
        isTrailingCaption(nextItem.node, maxCaptionChars)
      ) {
        const currentOut = out[out.length - 1];
        if (currentOut?.kind === "grouped") {
          currentOut.items.push(nextItem);
          i++;
        }
      }
    }
  }

  return out;
};
