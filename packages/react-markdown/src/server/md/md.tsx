import {
  AstRefTruncator,
  createProcessor,
  Markdown,
  type MdProps,
  renderWithWrapper,
} from "../../utils";

/**
 * The Markdown renderer component.
 * Provides a safe, SSR-compatible way to render markdown with support for:
 * - Custom wrappers
 * - Plugin pipelines (remark + rehype)
 * - Component overrides
 * - Optional raw HTML stripping
 */
export const Md = ({ children, ...props }: MdProps) =>
  renderWithWrapper(props, (markdownProps) => {
    const processor = createProcessor(
      markdownProps.remarkPlugins,
      markdownProps.rehypePlugins,
      markdownProps.remarkRehypeOptions,
      markdownProps.skipHtml,
    );
    return (
      <>
        <Markdown {...markdownProps} chunkIndex={0} processor={processor}>
          {children}
        </Markdown>
        {props.astRef ? (
          <AstRefTruncator astRef={props.astRef} cursor={{ index: 1 }} />
        ) : null}
      </>
    );
  });
