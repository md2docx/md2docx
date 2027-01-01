import type { Root as MdastRoot, RootContent } from "mdast";
import { Fragment, isValidElement, type ReactNode } from "react";
import type { PluggableList } from "unified";
import { createProcessor, type MarkdownProcessor } from "./utils";

/**
 * Optional static serialization hooks attached to custom React components
 * so `flattenToUnifiedAst` can convert them cleanly into a single MDAST tree.
 */
export interface AstSerializableComponent<P = Record<string, unknown>> {
  /**
   * Return MDAST node(s) directly (preferred for `mdast2docx` export).
   */
  toAst?: (props: P) => RootContent | RootContent[] | MdastRoot;
  /**
   * Return a Markdown string parsed via the shared `unified()` processor.
   */
  toMdString?: (props: P) => string;
  /**
   * Explicit hint marking a component as strictly client-only so fallback
   * `renderHtml` is skipped safely on the server.
   */
  clientOnly?: boolean;
}

export interface FlattenDiagnostic {
  /** Component display name or tag name. */
  component: string;
  /** Why fallback serialization could not produce full AST content. */
  reason: "client-only" | "no-renderer" | "render-error";
  /** Optional error message when `reason === "render-error"`. */
  message?: string;
}

export interface FlattenToUnifiedAstOptions {
  /**
   * Optional pre-configured unified processor. If omitted, a processor is
   * created once from `remarkPlugins` and reused across all string chunks.
   */
  processor?: MarkdownProcessor;
  /**
   * Optional `remark` plugins used when constructing the shared processor.
   */
  remarkPlugins?: PluggableList;
  /**
   * Optional HTML renderer (e.g. `renderToStaticMarkup` from `react-dom/server`)
   * used as a fallback for custom components that implement neither `toAst` nor
   * `toMdString`. Output is emitted as `{ type: "html", value }` MDAST nodes
   * for `@m2d/html` to handle.
   */
  renderHtml?: (node: ReactNode) => string;
  /**
   * If true, emits opening/closing `{ type: "html", value }` wrapper nodes
   * around intrinsic HTML elements (`div`, `section`, `article`, etc.) that
   * contain Markdown children. Defaults to `true`.
   */
  preserveIntrinsicWrappers?: boolean;
  /**
   * If true, collects skipped client-only or failing component diagnostics.
   */
  diagnostics?: FlattenDiagnostic[];
  /**
   * Optional override for placeholder generation when a component is client-only
   * or fails SSR fallback. Return `null` to omit the node completely.
   */
  onFallback?: (diagnostic: FlattenDiagnostic) => RootContent | null;
}

const CLIENT_REFERENCE_SYMBOL = Symbol.for("react.client.reference");

/**
 * Checks whether a component reference is a React Server Component client boundary.
 */
const isClientReference = (type: unknown): boolean =>
  (typeof type === "function" || (typeof type === "object" && type !== null)) &&
  (type as { $$typeof?: symbol }).$$typeof === CLIENT_REFERENCE_SYMBOL;

const getComponentName = (type: unknown): string => {
  if (typeof type === "string") return type;
  if (typeof type === "function") {
    return (
      (type as { displayName?: string; name?: string }).displayName ||
      type.name ||
      "AnonymousComponent"
    );
  }
  return "UnknownComponent";
};

const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

const serializeAttrValue = (value: unknown): string | null => {
  if (value === null || value === undefined || value === false) return null;
  if (value === true) return "";
  if (typeof value === "string" || typeof value === "number") {
    return String(value).replace(/"/g, "&quot;");
  }
  return null;
};

const formatOpeningTag = (
  tag: string,
  props: Record<string, unknown>,
): string => {
  const attrs: string[] = [];
  for (const [rawKey, value] of Object.entries(props)) {
    if (
      rawKey === "children" ||
      rawKey === "key" ||
      rawKey === "ref" ||
      rawKey === "dangerouslySetInnerHTML" ||
      rawKey.startsWith("on")
    ) {
      continue;
    }
    const key =
      rawKey === "className" ? "class" : rawKey === "htmlFor" ? "for" : rawKey;
    const serialized = serializeAttrValue(value);
    if (serialized === null) continue;
    attrs.push(serialized === "" ? key : `${key}="${serialized}"`);
  }
  return attrs.length ? `<${tag} ${attrs.join(" ")}>` : `<${tag}>`;
};

const normalizeAstOutput = (
  output: RootContent | RootContent[] | MdastRoot,
): RootContent[] => {
  if (Array.isArray(output)) return output;
  if (output.type === "root") return output.children;
  return [output];
};

const parseMarkdownNodes = (
  markdown: string,
  processor: MarkdownProcessor,
): RootContent[] => {
  if (!markdown) return [];
  const parsed = processor.parse(markdown) as MdastRoot;
  return parsed.children;
};

const recordFallback = (
  diagnostic: FlattenDiagnostic,
  target: RootContent[],
  options: FlattenToUnifiedAstOptions,
) => {
  options.diagnostics?.push(diagnostic);
  if (options.onFallback) {
    const node = options.onFallback(diagnostic);
    if (node) target.push(node);
  }
};

/**
 * Recursively flattens a mixed React (JSX + Markdown string) tree into a
 * single unified MDAST `Root` node suitable for `mdast2docx`.
 *
 * Resolution priority for custom components:
 * 1. `Component.toAst(props)` — returns MDAST node(s) directly
 * 2. `Component.toMdString(props)` — parsed via the shared `unified()` processor
 * 3. `clientOnly` / React client reference — skipped or handled by `onFallback`
 * 4. `options.renderHtml(element)` — emitted as `{ type: "html", value }` for `@m2d/html`
 *
 * Intrinsic HTML elements are preserved as open/close `{ type: "html", value }`
 * wrapper nodes around recursively flattened children, keeping full Markdown
 * semantics intact at arbitrary nesting depth.
 */
export const flattenToUnifiedAst = (
  children: ReactNode,
  options: FlattenToUnifiedAstOptions = {},
): MdastRoot => {
  const processor =
    options.processor ?? createProcessor(options.remarkPlugins ?? []);
  const preserveIntrinsicWrappers = options.preserveIntrinsicWrappers ?? true;
  const collected: RootContent[] = [];

  const walk = (node: ReactNode, out: RootContent[]) => {
    if (node === null || node === undefined || typeof node === "boolean") {
      return;
    }

    if (typeof node === "string") {
      out.push(...parseMarkdownNodes(node, processor));
      return;
    }

    if (typeof node === "number") {
      out.push(...parseMarkdownNodes(String(node), processor));
      return;
    }

    if (Array.isArray(node)) {
      for (const child of node) {
        walk(child, out);
      }
      return;
    }

    if (!isValidElement(node)) {
      return;
    }

    const { type, props } = node;
    const elProps = (props ?? {}) as Record<string, unknown>;

    // Unwrap React.Fragment and recurse directly into its children
    if (type === Fragment) {
      walk(elProps.children as ReactNode, out);
      return;
    }

    // Intrinsic HTML tag: preserve wrapper as raw HTML nodes for @m2d/html
    if (typeof type === "string") {
      if (VOID_TAGS.has(type)) {
        if (preserveIntrinsicWrappers) {
          out.push({ type: "html", value: formatOpeningTag(type, elProps) });
        }
        return;
      }

      const innerNodes: RootContent[] = [];
      walk(elProps.children as ReactNode, innerNodes);

      if (preserveIntrinsicWrappers && innerNodes.length > 0) {
        out.push({ type: "html", value: formatOpeningTag(type, elProps) });
        out.push(...innerNodes);
        out.push({ type: "html", value: `</${type}>` });
      } else {
        out.push(...innerNodes);
      }
      return;
    }

    // Custom React component
    const serializable = type as AstSerializableComponent;
    const componentName = getComponentName(type);

    if (typeof serializable.toAst === "function") {
      out.push(...normalizeAstOutput(serializable.toAst(elProps)));
      return;
    }

    if (typeof serializable.toMdString === "function") {
      const md = serializable.toMdString(elProps);
      out.push(...parseMarkdownNodes(md, processor));
      return;
    }

    if (serializable.clientOnly || isClientReference(type)) {
      recordFallback(
        { component: componentName, reason: "client-only" },
        out,
        options,
      );
      return;
    }

    if (typeof options.renderHtml === "function") {
      try {
        const html = options.renderHtml(node);
        if (html) {
          out.push({ type: "html", value: html });
        }
      } catch (err) {
        recordFallback(
          {
            component: componentName,
            reason: "render-error",
            message: err instanceof Error ? err.message : String(err),
          },
          out,
          options,
        );
      }
      return;
    }

    recordFallback(
      { component: componentName, reason: "no-renderer" },
      out,
      options,
    );
  };

  walk(children, collected);

  return {
    type: "root",
    children: collected,
  };
};
