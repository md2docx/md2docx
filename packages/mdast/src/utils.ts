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
  const n = node as { value?: unknown; children?: unknown[] };
  if (typeof n.value === "string") return n.value;
  if (Array.isArray(n.children)) {
    return n.children.map(extractPlainText).join("");
  }
  return "";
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
