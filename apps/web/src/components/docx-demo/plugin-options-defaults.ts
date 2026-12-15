import type { DemoPluginOptions } from "./types";

/** Default plugin and layout options for the interactive DOCX demo. */
export const DEFAULT_DEMO_PLUGIN_OPTIONS: DemoPluginOptions = {
  autoLayout: {
    preset: "auto",
    keepWithPrevious: true,
    mergeAdjacent: true,
  },
  section: {
    useTitle: true,
    orientation: "portrait",
  },
  code: {
    theme: "github-light",
    lineNumbers: false,
    languageBadge: false,
    gutterStart: 1,
    fontSize: 19,
    tabSize: 2,
    diffHighlight: true,
    highlightInline: true,
    blockType: "table",
  },
  table: {
    headerFill: "#F1F5F9",
    striped: false,
    stripeFill: "#F8FAFC",
  },
  image: {
    scale: 3,
    maxW: 6.5,
    fallbackImageType: "png",
    quality: 0.92,
    errorMode: "warn",
  },
  mermaid: {
    align: "center",
    transparent: true,
  },
  chartjs: {
    align: "center",
    dpi: 2,
    denseRotate: true,
    denseResize: true,
    backgroundColor: "#FFFFFF",
  },
};

/** Counts how many demo plugin/layout options differ from their defaults. */
export const countCustomPluginOptions = (
  options: DemoPluginOptions,
): number => {
  const d = DEFAULT_DEMO_PLUGIN_OPTIONS;
  let count = 0;
  for (const sectionKey of Object.keys(d) as Array<keyof DemoPluginOptions>) {
    const cur = options[sectionKey] as Record<string, unknown>;
    const def = d[sectionKey] as Record<string, unknown>;
    for (const k of Object.keys(def)) {
      if (cur[k] !== def[k]) count++;
    }
  }
  return count;
};
