import type { PRESETS } from "./constants";

export type PresetId = (typeof PRESETS)[number]["id"];

export type TargetId = "md2docx" | "mdast2docx" | "remark-docx";

export type CodeEngine = "code" | "lowlight" | "shiki";

export type ImageEngine = "worker" | "main" | "wasm";

export interface CodeEngineOption {
  id: CodeEngine;
  name: string;
  badge: string;
  pkg: string;
  desc: string;
}

export interface ImageEngineOption {
  id: ImageEngine;
  name: string;
  badge: string;
  pkg: string;
  desc: string;
}

export interface TargetOption {
  id: TargetId;
  name: string;
  badge: string;
  desc: string;
  isServer?: boolean;
}

export type PluginId =
  | "code"
  | "frontmatter"
  | "editorial"
  | "a11y"
  | "math"
  | "mermaid"
  | "chartjs"
  | "image"
  | "table"
  | "list"
  | "html"
  | "emoji";

export interface PluginDefinition {
  id: PluginId;
  name: string;
  fnName: string;
  icon: React.ComponentType<{ className?: string }>;
  desc: string;
}

export type ViewMode =
  "edit" | "preview" | "tiptap" | "metadata" | "code" | "docx";

export type ExecutionMode = "client" | "server";

export type HeaderFooterMode =
  "docx" | "ast" | "markdown" | "frontmatter" | "section" | "none";

export interface FrontmatterLayoutOptions {
  coverPage: boolean;
  infoBox: boolean;
}

/**
 * Auto-layout preset choices matching `@m2d/core` (`AutoLayoutPreset` plus `"off"` to disable).
 */
export type AutoLayoutPresetChoice = "off" | "rotate" | "fit" | "full";

export interface DemoPluginOptions {
  autoLayout?: {
    preset?: AutoLayoutPresetChoice;
    keepWithPrevious?: boolean;
    mergeAdjacent?: boolean;
    autoDropMargins?: boolean;
    autoDropHeader?: boolean;
    autoDropFooter?: boolean;
  };
  section?: {
    useTitle?: boolean;
    orientation?: "portrait" | "landscape";
    pageNumberStart?: "page1" | "page2" | "page2-reset" | "after-toc";
  };
  code?: {
    theme?: string;
    lineNumbers?: boolean;
    languageBadge?: boolean;
    gutterStart?: number;
    fontSize?: number;
    tabSize?: number;
    diffHighlight?: boolean;
    highlightInline?: boolean;
    blockType?: "table" | "paragraph";
  };
  table?: {
    headerFill?: string;
    striped?: boolean;
    stripeFill?: string;
  };
  image?: {
    scale?: number;
    maxW?: number;
    fallbackImageType?: "png" | "jpg";
    quality?: number;
    errorMode?: "warn" | "silent" | "throw" | "placeholder";
  };
  mermaid?: {
    align?: "center" | "left" | "right";
    transparent?: boolean;
  };
  chartjs?: {
    align?: "center" | "left" | "right";
    dpi?: number;
    denseRotate?: boolean;
    denseResize?: boolean;
    backgroundColor?: string;
  };
  editorial?: {
    kicker?: string;
    subtitle?: string;
    byline?: string;
    leadParagraph?: boolean;
    leadSize?: number;
    leadColor?: string;
    caption?: boolean;
    captionAlignment?: "center" | "left" | "right";
    useFrontmatter?: boolean;
  };
  a11y?: {
    lang?: string;
    deriveTitle?: boolean;
    normalizeHeadings?: boolean;
    autoAlt?: boolean;
    allowBareUrls?: boolean;
    maxUrlLength?: number;
    checkLinks?: boolean;
    checkTables?: boolean;
    strict?: boolean;
  };
}

export type TimingResult = {
  mode: "client" | "server";
  targetName: string;
  renderTimeMs: number;
  networkTimeMs?: number;
  totalTimeMs: number;
  sizeKb: number;
};
