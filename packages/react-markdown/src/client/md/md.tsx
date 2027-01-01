import equal from "fast-deep-equal";
import { memo } from "react";
import {
  createMarkdownRecursive,
  Markdown,
  type MarkdownProcessor,
  type MdProps,
  type MdxProps,
  renderRecursiveMarkdown,
} from "../../utils";

type MemoizedMarkdownProps = MdProps & {
  chunkIndex?: number;
  processor?: MarkdownProcessor;
};

const areMarkdownPropsEqual = (
  prev: MemoizedMarkdownProps,
  next: MemoizedMarkdownProps,
) =>
  prev.children === next.children &&
  prev.chunkIndex === next.chunkIndex &&
  prev.skipHtml === next.skipHtml &&
  equal(prev.remarkPlugins, next.remarkPlugins) &&
  equal(prev.rehypePlugins, next.rehypePlugins) &&
  equal(prev.remarkRehypeOptions, next.remarkRehypeOptions) &&
  equal(prev.components, next.components);

const MarkdownRecursive = createMarkdownRecursive(
  memo(Markdown, areMarkdownPropsEqual),
  true,
);

/**
 * The Markdown renderer component.
 * Provides a safe, SSR-compatible way to render markdown with support for:
 * - Custom wrappers
 * - Plugin pipelines (remark + rehype)
 * - Component overrides
 * - Optional raw HTML stripping
 */
export const Md = ({ children, ...props }: MdxProps) =>
  renderRecursiveMarkdown(props, children, MarkdownRecursive);
