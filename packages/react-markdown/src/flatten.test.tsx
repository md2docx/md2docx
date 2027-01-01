import type { RootContent } from "mdast";
import type { JSX } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  type AstSerializableComponent,
  type FlattenDiagnostic,
  flattenToUnifiedAst,
} from "./flatten";

const LinkPreview: ((props: { url: string; title: string }) => JSX.Element) &
  AstSerializableComponent<{ url: string; title: string }> = ({
  url,
  title,
}) => (
  <a href={url} className="link-preview">
    {title}
  </a>
);
LinkPreview.toMdString = ({ url, title }) => `> [${title}](${url})`;

const MetricBadge: ((props: { label: string; value: string }) => JSX.Element) &
  AstSerializableComponent<{ label: string; value: string }> = ({
  label,
  value,
}) => (
  <span>
    {label}: {value}
  </span>
);
MetricBadge.toAst = ({ label, value }) => ({
  type: "paragraph",
  children: [
    { type: "strong", children: [{ type: "text", value: `${label}: ` }] },
    { type: "text", value },
  ],
});

const ClientWidget: (() => JSX.Element) & AstSerializableComponent = () => (
  <button type="button">Interactive</button>
);
ClientWidget.clientOnly = true;

const StaticCard = ({ title }: { title: string }) => (
  <div data-card={title}>{title}</div>
);

const BrokenSsrComponent = () => {
  throw new Error("window is not defined");
};

describe("flattenToUnifiedAst", () => {
  it("flattens deeply nested intrinsic JSX and Markdown strings into one root AST", () => {
    const ast = flattenToUnifiedAst(
      <article className="doc">
        <section>
          <div>
            {"# Heading 1"}
            <ul>
              <li>{"**Nested** item"}</li>
            </ul>
          </div>
        </section>
      </article>,
    );

    expect(ast.type).toBe("root");
    expect(ast.children[0]).toEqual({
      type: "html",
      value: '<article class="doc">',
    });
    expect(ast.children.at(-1)).toEqual({ type: "html", value: "</article>" });

    const hasHeading = ast.children.some(
      (n: RootContent) => n.type === "heading" && n.depth === 1,
    );
    const hasParagraph = ast.children.some(
      (n: RootContent) => n.type === "paragraph",
    );
    expect(hasHeading).toBe(true);
    expect(hasParagraph).toBe(true);
  });

  it("strips intrinsic wrappers when preserveIntrinsicWrappers is false", () => {
    const ast = flattenToUnifiedAst(
      <div>
        <section>{"# Pure Heading"}</section>
      </div>,
      { preserveIntrinsicWrappers: false },
    );

    expect(ast.children).toHaveLength(1);
    expect(ast.children[0]).toMatchObject({ type: "heading", depth: 1 });
  });

  it("uses component toAst and toMdString hooks before HTML fallback", () => {
    const ast = flattenToUnifiedAst(
      <>
        <MetricBadge label="Latency" value="4ms" />
        <LinkPreview url="https://example.com" title="Example Docs" />
      </>,
      { renderHtml: renderToStaticMarkup },
    );

    expect(ast.children[0]).toMatchObject({ type: "paragraph" });
    expect(ast.children[1]).toMatchObject({ type: "blockquote" });
  });

  it("delegates components without hooks to renderHtml as raw html MDAST node", () => {
    const ast = flattenToUnifiedAst(<StaticCard title="Alpha" />, {
      renderHtml: renderToStaticMarkup,
    });

    expect(ast.children).toEqual([
      { type: "html", value: '<div data-card="Alpha">Alpha</div>' },
    ]);
  });

  it("skips clientOnly components and captures diagnostics", () => {
    const diagnostics: FlattenDiagnostic[] = [];
    const ast = flattenToUnifiedAst(
      <div>
        {"Before"}
        <ClientWidget />
        {"After"}
      </div>,
      {
        renderHtml: renderToStaticMarkup,
        diagnostics,
        onFallback: (d) => ({
          type: "html",
          value: `<!-- skipped:${d.component}:${d.reason} -->`,
        }),
      },
    );

    expect(diagnostics).toEqual([
      { component: "ClientWidget", reason: "client-only" },
    ]);
    expect(
      ast.children.some(
        (n) =>
          n.type === "html" &&
          n.value === "<!-- skipped:ClientWidget:client-only -->",
      ),
    ).toBe(true);
  });

  it("catches SSR render errors gracefully and records render-error diagnostic", () => {
    const diagnostics: FlattenDiagnostic[] = [];
    const ast = flattenToUnifiedAst(<BrokenSsrComponent />, {
      renderHtml: renderToStaticMarkup,
      diagnostics,
    });

    expect(ast.children).toHaveLength(0);
    expect(diagnostics).toEqual([
      {
        component: "BrokenSsrComponent",
        reason: "render-error",
        message: "window is not defined",
      },
    ]);
  });
});
