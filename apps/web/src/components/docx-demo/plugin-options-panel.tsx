"use client";

import {
  BarChart3,
  Check,
  ChevronDown,
  Code2,
  Copy,
  FileText,
  GitBranch,
  Image as ImageIcon,
  LayoutTemplate,
  RotateCcw,
  SlidersHorizontal,
  Table as TableIcon,
} from "lucide-react";
import { useState } from "react";
import type { DemoPluginOptions, PluginId } from "./types";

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

interface PluginOptionsPanelProps {
  options: DemoPluginOptions;
  enabledPlugins: Record<PluginId, boolean>;
  coverPage: boolean;
  infoBox: boolean;
  onChange: (next: DemoPluginOptions) => void;
  onToggleCoverPage: () => void;
  onToggleInfoBox: () => void;
  onReset: () => void;
}

const OptionHint = ({ text }: { text: string }) => (
  <span className="relative inline-flex items-center group ml-1 align-middle">
    <button
      type="button"
      aria-label={text}
      className="w-3.5 h-3.5 rounded-full border border-border text-[9px] font-bold text-muted-foreground inline-flex items-center justify-center cursor-help hover:text-foreground hover:border-foreground/40 focus:outline-none focus:ring-1 focus:ring-primary"
    >
      ?
    </button>
    <span
      role="tooltip"
      className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 w-52 px-2.5 py-1.5 rounded-lg bg-popover text-popover-foreground border border-border shadow-md text-[11px] leading-snug font-normal z-30"
    >
      {text}
    </span>
  </span>
);

const AccordionSection = ({
  id,
  title,
  icon: Icon,
  badge,
  isOpen,
  onToggle,
  disabled,
  children,
}: {
  id: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  isOpen: boolean;
  onToggle: (id: string) => void;
  disabled?: boolean;
  children: React.ReactNode;
}) => (
  <div
    className={`rounded-xl border border-border/60 bg-background/60 overflow-hidden ${
      disabled ? "opacity-55" : ""
    }`}
  >
    <button
      type="button"
      aria-expanded={isOpen}
      onClick={() => onToggle(id)}
      className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted/50 transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-2 min-w-0">
        <Icon className="w-3.5 h-3.5 text-primary shrink-0" />
        <span className="text-xs font-semibold text-foreground truncate">
          {title}
        </span>
        {badge ? (
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
            {badge}
          </span>
        ) : null}
      </div>
      <ChevronDown
        className={`w-3.5 h-3.5 text-muted-foreground transition-transform shrink-0 ${
          isOpen ? "rotate-180" : ""
        }`}
      />
    </button>
    {isOpen ? (
      <div className="px-3 pb-3 pt-2 border-t border-border/50 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
        {children}
      </div>
    ) : null}
  </div>
);

export const countCustomPluginOptions = (
  options: DemoPluginOptions,
): number => {
  let count = 0;
  const d = DEFAULT_DEMO_PLUGIN_OPTIONS;
  if (options.autoLayout.preset !== d.autoLayout.preset) count++;
  if (options.autoLayout.keepWithPrevious !== d.autoLayout.keepWithPrevious)
    count++;
  if (options.autoLayout.mergeAdjacent !== d.autoLayout.mergeAdjacent) count++;
  if (options.section.useTitle !== d.section.useTitle) count++;
  if (options.section.orientation !== d.section.orientation) count++;
  if (options.code.theme !== d.code.theme) count++;
  if (options.code.lineNumbers !== d.code.lineNumbers) count++;
  if (options.code.languageBadge !== d.code.languageBadge) count++;
  if (options.code.gutterStart !== d.code.gutterStart) count++;
  if (options.code.fontSize !== d.code.fontSize) count++;
  if (options.code.tabSize !== d.code.tabSize) count++;
  if (options.code.diffHighlight !== d.code.diffHighlight) count++;
  if (options.code.highlightInline !== d.code.highlightInline) count++;
  if (options.code.blockType !== d.code.blockType) count++;
  if (options.table.headerFill !== d.table.headerFill) count++;
  if (options.table.striped !== d.table.striped) count++;
  if (options.table.stripeFill !== d.table.stripeFill) count++;
  if (options.image.scale !== d.image.scale) count++;
  if (options.image.maxW !== d.image.maxW) count++;
  if (options.image.fallbackImageType !== d.image.fallbackImageType) count++;
  if (options.image.quality !== d.image.quality) count++;
  if (options.image.errorMode !== d.image.errorMode) count++;
  if (options.mermaid.align !== d.mermaid.align) count++;
  if (options.mermaid.transparent !== d.mermaid.transparent) count++;
  if (options.chartjs.align !== d.chartjs.align) count++;
  if (options.chartjs.dpi !== d.chartjs.dpi) count++;
  if (options.chartjs.denseRotate !== d.chartjs.denseRotate) count++;
  if (options.chartjs.denseResize !== d.chartjs.denseResize) count++;
  if (options.chartjs.backgroundColor !== d.chartjs.backgroundColor) count++;
  return count;
};

export const PluginOptionsPanel = ({
  options,
  enabledPlugins,
  coverPage,
  infoBox,
  onChange,
  onToggleCoverPage,
  onToggleInfoBox,
  onReset,
}: PluginOptionsPanelProps) => {
  const [expanded, setExpanded] = useState(false);
  const [openAccordions, setOpenAccordions] = useState<Record<string, boolean>>(
    { layout: true, code: true },
  );
  const [copied, setCopied] = useState(false);

  const overrideCount = countCustomPluginOptions(options);

  const toggleAccordion = (id: string) => {
    setOpenAccordions((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyConfig = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(options, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="mb-6 rounded-2xl border border-border/70 bg-card/70 backdrop-blur-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 text-xs font-semibold text-foreground hover:text-primary transition-colors cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-primary" />
          <span>Plugin & Layout Options</span>
          {overrideCount > 0 ? (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-primary/15 text-primary">
              {overrideCount} customized
            </span>
          ) : (
            <span className="text-[11px] font-normal text-muted-foreground">
              (Accordions for Core, Code, Table, Image, Mermaid, Chart.js)
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${
              expanded ? "rotate-180" : ""
            }`}
          />
        </button>

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={handleCopyConfig}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            title="Copy current options JSON"
          >
            {copied ? (
              <Check className="w-3 h-3 text-emerald-500" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span>{copied ? "Copied" : "Copy Config"}</span>
          </button>
          {overrideCount > 0 ? (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          ) : null}
        </div>
      </div>

      {expanded ? (
        <div className="px-4 pb-4 pt-2 border-t border-border/50 space-y-2">
          <AccordionSection
            id="layout"
            title="Page & Auto-Layout"
            icon={LayoutTemplate}
            badge={options.autoLayout.preset}
            isOpen={Boolean(openAccordions.layout)}
            onToggle={toggleAccordion}
          >
            <label className="flex flex-col gap-1">
              <span className="text-muted-foreground font-medium">
                Auto-Layout Preset
                <OptionHint text="Controls adaptive landscape rotation & scaling for wide tables, code, and charts." />
              </span>
              <select
                value={options.autoLayout.preset}
                onChange={(e) =>
                  onChange({
                    ...options,
                    autoLayout: {
                      ...options.autoLayout,
                      preset: e.target
                        .value as DemoPluginOptions["autoLayout"]["preset"],
                    },
                  })
                }
                className="bg-background border border-border rounded-md px-2 py-1 text-xs"
              >
                <option value="auto">Auto (Preset Default)</option>
                <option value="off">Off (Disabled)</option>
                <option value="fit">Fit (Scale + Rotate)</option>
                <option value="landscape">Landscape</option>
                <option value="scale">Scale Only</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-muted-foreground font-medium">
                Page Orientation
                <OptionHint text="Default orientation for the generated document sections." />
              </span>
              <select
                value={options.section.orientation}
                onChange={(e) =>
                  onChange({
                    ...options,
                    section: {
                      ...options.section,
                      orientation: e.target.value as "portrait" | "landscape",
                    },
                  })
                }
                className="bg-background border border-border rounded-md px-2 py-1 text-xs"
              >
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </label>

            <div className="flex flex-col justify-center gap-1.5">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.section.useTitle}
                  onChange={(e) =>
                    onChange({
                      ...options,
                      section: {
                        ...options.section,
                        useTitle: e.target.checked,
                      },
                    })
                  }
                  className="accent-primary"
                />
                <span>Use Title for H1</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.autoLayout.keepWithPrevious}
                  onChange={(e) =>
                    onChange({
                      ...options,
                      autoLayout: {
                        ...options.autoLayout,
                        keepWithPrevious: e.target.checked,
                      },
                    })
                  }
                  className="accent-primary"
                />
                <span>Keep Preceding Heading</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.autoLayout.mergeAdjacent}
                  onChange={(e) =>
                    onChange({
                      ...options,
                      autoLayout: {
                        ...options.autoLayout,
                        mergeAdjacent: e.target.checked,
                      },
                    })
                  }
                  className="accent-primary"
                />
                <span>Merge Adjacent & Captions</span>
              </label>
            </div>
          </AccordionSection>

          <AccordionSection
            id="code"
            title="Code (@m2d/code)"
            icon={Code2}
            badge={options.code.theme}
            isOpen={Boolean(openAccordions.code)}
            onToggle={toggleAccordion}
            disabled={!enabledPlugins.code}
          >
            <label className="flex flex-col gap-1">
              <span className="text-muted-foreground font-medium">Theme</span>
              <select
                value={options.code.theme}
                onChange={(e) =>
                  onChange({
                    ...options,
                    code: { ...options.code, theme: e.target.value },
                  })
                }
                className="bg-background border border-border rounded-md px-2 py-1 text-xs"
              >
                <option value="github-light">GitHub Light</option>
                <option value="github-dark">GitHub Dark</option>
                <option value="monokai">Monokai</option>
                <option value="dracula">Dracula</option>
                <option value="nord">Nord</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-muted-foreground font-medium">
                Block Type
              </span>
              <select
                value={options.code.blockType}
                onChange={(e) =>
                  onChange({
                    ...options,
                    code: {
                      ...options.code,
                      blockType: e.target.value as "table" | "paragraph",
                    },
                  })
                }
                className="bg-background border border-border rounded-md px-2 py-1 text-xs"
              >
                <option value="table">Table Container</option>
                <option value="paragraph">Paragraph</option>
              </select>
            </label>

            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-muted-foreground font-medium">
                  Font (hp)
                </span>
                <input
                  type="number"
                  min={12}
                  max={36}
                  value={options.code.fontSize}
                  onChange={(e) =>
                    onChange({
                      ...options,
                      code: {
                        ...options.code,
                        fontSize: Number(e.target.value) || 19,
                      },
                    })
                  }
                  className="bg-background border border-border rounded-md px-2 py-1 text-xs"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-muted-foreground font-medium">
                  Start #
                </span>
                <input
                  type="number"
                  min={1}
                  value={options.code.gutterStart}
                  onChange={(e) =>
                    onChange({
                      ...options,
                      code: {
                        ...options.code,
                        gutterStart: Number(e.target.value) || 1,
                      },
                    })
                  }
                  className="bg-background border border-border rounded-md px-2 py-1 text-xs"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-muted-foreground font-medium">
                  Tab Size
                </span>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={options.code.tabSize}
                  onChange={(e) =>
                    onChange({
                      ...options,
                      code: {
                        ...options.code,
                        tabSize: Number(e.target.value) || 2,
                      },
                    })
                  }
                  className="bg-background border border-border rounded-md px-2 py-1 text-xs"
                />
              </label>
            </div>

            <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap gap-4 pt-1">
              {(
                [
                  ["lineNumbers", "Line Numbers"],
                  ["languageBadge", "Language Badge"],
                  ["diffHighlight", "Diff Highlight"],
                  ["highlightInline", "Inline Code Styling"],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={options.code[key]}
                    onChange={(e) =>
                      onChange({
                        ...options,
                        code: { ...options.code, [key]: e.target.checked },
                      })
                    }
                    className="accent-primary"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </AccordionSection>

          <AccordionSection
            id="table"
            title="Table (@m2d/table)"
            icon={TableIcon}
            isOpen={Boolean(openAccordions.table)}
            onToggle={toggleAccordion}
            disabled={!enabledPlugins.table}
          >
            <label className="flex flex-col gap-1">
              <span className="text-muted-foreground font-medium">
                Header Shading Hex
              </span>
              <input
                type="text"
                value={options.table.headerFill}
                onChange={(e) =>
                  onChange({
                    ...options,
                    table: { ...options.table, headerFill: e.target.value },
                  })
                }
                className="bg-background border border-border rounded-md px-2 py-1 text-xs font-mono"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-muted-foreground font-medium">
                Zebra Stripe Hex
              </span>
              <input
                type="text"
                value={options.table.stripeFill}
                disabled={!options.table.striped}
                onChange={(e) =>
                  onChange({
                    ...options,
                    table: { ...options.table, stripeFill: e.target.value },
                  })
                }
                className="bg-background border border-border rounded-md px-2 py-1 text-xs font-mono disabled:opacity-50"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer self-end pb-1">
              <input
                type="checkbox"
                checked={options.table.striped}
                onChange={(e) =>
                  onChange({
                    ...options,
                    table: { ...options.table, striped: e.target.checked },
                  })
                }
                className="accent-primary"
              />
              <span>Striped Alternate Rows</span>
            </label>
          </AccordionSection>

          <AccordionSection
            id="image"
            title="Image (@m2d/image)"
            icon={ImageIcon}
            isOpen={Boolean(openAccordions.image)}
            onToggle={toggleAccordion}
            disabled={!enabledPlugins.image}
          >
            <label className="flex flex-col gap-1">
              <span className="text-muted-foreground font-medium">
                Scale Factor
                <OptionHint text="Rasterization scale for data URLs and SVG diagrams." />
              </span>
              <input
                type="number"
                min={1}
                max={6}
                step={0.5}
                value={options.image.scale}
                onChange={(e) =>
                  onChange({
                    ...options,
                    image: {
                      ...options.image,
                      scale: Number(e.target.value) || 3,
                    },
                  })
                }
                className="bg-background border border-border rounded-md px-2 py-1 text-xs"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-muted-foreground font-medium">
                Max Width (in)
              </span>
              <input
                type="number"
                min={1}
                max={12}
                step={0.5}
                value={options.image.maxW}
                onChange={(e) =>
                  onChange({
                    ...options,
                    image: {
                      ...options.image,
                      maxW: Number(e.target.value) || 6.5,
                    },
                  })
                }
                className="bg-background border border-border rounded-md px-2 py-1 text-xs"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-muted-foreground font-medium">
                Error Mode
              </span>
              <select
                value={options.image.errorMode}
                onChange={(e) =>
                  onChange({
                    ...options,
                    image: {
                      ...options.image,
                      errorMode: e.target
                        .value as DemoPluginOptions["image"]["errorMode"],
                    },
                  })
                }
                className="bg-background border border-border rounded-md px-2 py-1 text-xs"
              >
                <option value="warn">Warn Badge</option>
                <option value="silent">Silent (Drop)</option>
                <option value="placeholder">Placeholder</option>
                <option value="throw">Throw Error</option>
              </select>
            </label>
          </AccordionSection>

          <AccordionSection
            id="mermaid"
            title="Mermaid (@m2d/mermaid)"
            icon={GitBranch}
            isOpen={Boolean(openAccordions.mermaid)}
            onToggle={toggleAccordion}
            disabled={!enabledPlugins.mermaid}
          >
            <label className="flex flex-col gap-1">
              <span className="text-muted-foreground font-medium">
                Alignment
              </span>
              <select
                value={options.mermaid.align}
                onChange={(e) =>
                  onChange({
                    ...options,
                    mermaid: {
                      ...options.mermaid,
                      align: e.target.value as "center" | "left" | "right",
                    },
                  })
                }
                className="bg-background border border-border rounded-md px-2 py-1 text-xs"
              >
                <option value="center">Center</option>
                <option value="left">Left</option>
                <option value="right">Right</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer self-end pb-1">
              <input
                type="checkbox"
                checked={options.mermaid.transparent}
                onChange={(e) =>
                  onChange({
                    ...options,
                    mermaid: {
                      ...options.mermaid,
                      transparent: e.target.checked,
                    },
                  })
                }
                className="accent-primary"
              />
              <span>Transparent Background</span>
            </label>
          </AccordionSection>

          <AccordionSection
            id="chartjs"
            title="Chart.js (@m2d/chartjs)"
            icon={BarChart3}
            isOpen={Boolean(openAccordions.chartjs)}
            onToggle={toggleAccordion}
            disabled={!enabledPlugins.chartjs}
          >
            <label className="flex flex-col gap-1">
              <span className="text-muted-foreground font-medium">
                Alignment
              </span>
              <select
                value={options.chartjs.align}
                onChange={(e) =>
                  onChange({
                    ...options,
                    chartjs: {
                      ...options.chartjs,
                      align: e.target.value as "center" | "left" | "right",
                    },
                  })
                }
                className="bg-background border border-border rounded-md px-2 py-1 text-xs"
              >
                <option value="center">Center</option>
                <option value="left">Left</option>
                <option value="right">Right</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-muted-foreground font-medium">
                DPI Scale
              </span>
              <select
                value={options.chartjs.dpi}
                onChange={(e) =>
                  onChange({
                    ...options,
                    chartjs: {
                      ...options.chartjs,
                      dpi: Number(e.target.value) || 2,
                    },
                  })
                }
                className="bg-background border border-border rounded-md px-2 py-1 text-xs"
              >
                <option value={1}>1x</option>
                <option value={2}>2x (Retina)</option>
                <option value={3}>3x (Print)</option>
              </select>
            </label>

            <div className="flex flex-col justify-center gap-1.5">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.chartjs.denseRotate}
                  onChange={(e) =>
                    onChange({
                      ...options,
                      chartjs: {
                        ...options.chartjs,
                        denseRotate: e.target.checked,
                      },
                    })
                  }
                  className="accent-primary"
                />
                <span>Dense Chart Auto-Rotate</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.chartjs.denseResize}
                  onChange={(e) =>
                    onChange({
                      ...options,
                      chartjs: {
                        ...options.chartjs,
                        denseResize: e.target.checked,
                      },
                    })
                  }
                  className="accent-primary"
                />
                <span>Dense Chart Auto-Resize</span>
              </label>
            </div>
          </AccordionSection>

          <AccordionSection
            id="frontmatter"
            title="Frontmatter (@m2d/frontmatter)"
            icon={FileText}
            isOpen={Boolean(openAccordions.frontmatter)}
            onToggle={toggleAccordion}
            disabled={!enabledPlugins.frontmatter}
          >
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={coverPage}
                onChange={onToggleCoverPage}
                className="accent-primary"
              />
              <span>Generate Cover Page</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={infoBox}
                onChange={onToggleInfoBox}
                className="accent-primary"
              />
              <span>Render Metadata Info Box</span>
            </label>
          </AccordionSection>
        </div>
      ) : null}
    </div>
  );
};
