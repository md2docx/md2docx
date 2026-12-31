"use client";

import {
  Accessibility,
  BarChart3,
  BookOpen,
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
import { countCustomPluginOptions } from "./plugin-options-defaults";
import {
  AccordionSection,
  OptionCheckbox,
  OptionNumberInput,
  OptionSelect,
  OptionTextInput,
} from "./plugin-options-primitives";
import type { DemoPluginOptions, PluginId } from "./types";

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

const ALIGN_OPTIONS = [
  { value: "center", label: "Center" },
  { value: "left", label: "Left" },
  { value: "right", label: "Right" },
] as const;

/** Collapsible accordion panel exposing all plugin and layout options for the DOCX demo. */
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
            badge={options.autoLayout?.preset ?? "default"}
            isOpen={Boolean(openAccordions.layout)}
            onToggle={toggleAccordion}
          >
            <OptionSelect
              label="Auto-Layout Preset"
              hint="Controls adaptive landscape rotation & scaling for wide tables, code, and charts."
              value={options.autoLayout?.preset}
              defaultLabel="Default"
              options={[
                { value: "fit", label: "Fit (Scale + Rotate)" },
                { value: "rotate", label: "Rotate (Landscape)" },
                { value: "full", label: "Full (Scale + Rotate + A3)" },
                { value: "off", label: "Off (Disabled)" },
              ]}
              onChange={(preset) =>
                onChange({
                  ...options,
                  autoLayout: { ...options.autoLayout, preset },
                })
              }
            />

            <OptionSelect
              label="Page Orientation"
              hint="Default orientation for the generated document sections."
              value={options.section?.orientation}
              defaultLabel="Default (Portrait)"
              options={[
                { value: "portrait", label: "Portrait" },
                { value: "landscape", label: "Landscape" },
              ]}
              onChange={(orientation) =>
                onChange({
                  ...options,
                  section: { ...options.section, orientation },
                })
              }
            />

            <OptionSelect
              label="Page Numbering Start"
              hint="Choose whether page numbers appear on the title page, start from page 2, or restart after the Table of Contents."
              value={options.section?.pageNumberStart}
              defaultLabel="Page 1 (Default)"
              options={[
                { value: "page1", label: "From Page 1" },
                { value: "page2", label: "From Page 2 (Hide Title Page)" },
                {
                  value: "page2-reset",
                  label: "From Page 2 as Page 1 (Hide Title Page)",
                },
                { value: "after-toc", label: "From After ToC (Restart at 1)" },
              ]}
              onChange={(pageNumberStart) =>
                onChange({
                  ...options,
                  section: { ...options.section, pageNumberStart },
                })
              }
            />

            <div className="flex flex-col justify-center gap-1.5">
              <OptionCheckbox
                label="Use Title for H1"
                checked={options.section?.useTitle ?? true}
                onChange={(useTitle) =>
                  onChange({
                    ...options,
                    section: { ...options.section, useTitle },
                  })
                }
              />
              <OptionCheckbox
                label="Keep Preceding Heading"
                checked={options.autoLayout?.keepWithPrevious ?? true}
                onChange={(keepWithPrevious) =>
                  onChange({
                    ...options,
                    autoLayout: { ...options.autoLayout, keepWithPrevious },
                  })
                }
              />
              <OptionCheckbox
                label="Merge Adjacent & Captions"
                checked={options.autoLayout?.mergeAdjacent ?? true}
                onChange={(mergeAdjacent) =>
                  onChange({
                    ...options,
                    autoLayout: { ...options.autoLayout, mergeAdjacent },
                  })
                }
              />
              <OptionCheckbox
                label="Auto-Drop Margins (Overflow Pages)"
                checked={options.autoLayout?.autoDropMargins ?? false}
                onChange={(autoDropMargins) =>
                  onChange({
                    ...options,
                    autoLayout: { ...options.autoLayout, autoDropMargins },
                  })
                }
              />
              <OptionCheckbox
                label="Auto-Drop Header (Overflow Pages)"
                checked={options.autoLayout?.autoDropHeader ?? false}
                onChange={(autoDropHeader) =>
                  onChange({
                    ...options,
                    autoLayout: { ...options.autoLayout, autoDropHeader },
                  })
                }
              />
              <OptionCheckbox
                label="Auto-Drop Footer (Overflow Pages)"
                checked={options.autoLayout?.autoDropFooter ?? false}
                onChange={(autoDropFooter) =>
                  onChange({
                    ...options,
                    autoLayout: { ...options.autoLayout, autoDropFooter },
                  })
                }
              />
            </div>
          </AccordionSection>

          <AccordionSection
            id="code"
            title="Code (@m2d/code)"
            icon={Code2}
            badge={options.code?.theme ?? "default"}
            isOpen={Boolean(openAccordions.code)}
            onToggle={toggleAccordion}
            disabled={!enabledPlugins.code}
          >
            <OptionSelect
              label="Theme"
              value={options.code?.theme}
              defaultLabel="Default"
              options={[
                { value: "github-light", label: "GitHub Light" },
                { value: "github-dark", label: "GitHub Dark" },
                { value: "monokai", label: "Monokai" },
                { value: "dracula", label: "Dracula" },
                { value: "nord", label: "Nord" },
              ]}
              onChange={(theme) =>
                onChange({ ...options, code: { ...options.code, theme } })
              }
            />

            <OptionSelect
              label="Block Type"
              value={options.code?.blockType}
              defaultLabel="Default"
              options={[
                { value: "table", label: "Table Container" },
                { value: "paragraph", label: "Paragraph" },
              ]}
              onChange={(blockType) =>
                onChange({ ...options, code: { ...options.code, blockType } })
              }
            />

            <div className="grid grid-cols-3 gap-2">
              <OptionNumberInput
                label="Font (hp)"
                min={12}
                max={36}
                placeholder="19"
                value={options.code?.fontSize}
                onChange={(fontSize) =>
                  onChange({ ...options, code: { ...options.code, fontSize } })
                }
              />
              <OptionNumberInput
                label="Start #"
                min={1}
                placeholder="1"
                value={options.code?.gutterStart}
                onChange={(gutterStart) =>
                  onChange({
                    ...options,
                    code: { ...options.code, gutterStart },
                  })
                }
              />
              <OptionNumberInput
                label="Tab Size"
                min={1}
                max={8}
                placeholder="2"
                value={options.code?.tabSize}
                onChange={(tabSize) =>
                  onChange({ ...options, code: { ...options.code, tabSize } })
                }
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap gap-4 pt-1">
              {(
                [
                  ["lineNumbers", "Line Numbers", false],
                  ["languageBadge", "Language Badge", false],
                  ["diffHighlight", "Diff Highlight", true],
                  ["highlightInline", "Inline Code Styling", true],
                ] as const
              ).map(([key, label, defaultChecked]) => (
                <OptionCheckbox
                  key={key}
                  label={label}
                  checked={options.code?.[key] ?? defaultChecked}
                  onChange={(checked) =>
                    onChange({
                      ...options,
                      code: { ...options.code, [key]: checked },
                    })
                  }
                />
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
            <OptionTextInput
              label="Header Shading Hex"
              placeholder="#F1F5F9"
              value={options.table?.headerFill}
              onChange={(headerFill) =>
                onChange({
                  ...options,
                  table: { ...options.table, headerFill },
                })
              }
            />
            <OptionTextInput
              label="Zebra Stripe Hex"
              placeholder="#F8FAFC"
              value={options.table?.stripeFill}
              disabled={!options.table?.striped}
              onChange={(stripeFill) =>
                onChange({
                  ...options,
                  table: { ...options.table, stripeFill },
                })
              }
            />
            <OptionCheckbox
              label="Striped Alternate Rows"
              checked={options.table?.striped ?? false}
              onChange={(striped) =>
                onChange({ ...options, table: { ...options.table, striped } })
              }
              className="self-end pb-1"
            />
          </AccordionSection>

          <AccordionSection
            id="image"
            title="Image (@m2d/image)"
            icon={ImageIcon}
            isOpen={Boolean(openAccordions.image)}
            onToggle={toggleAccordion}
            disabled={!enabledPlugins.image}
          >
            <OptionNumberInput
              label="Scale Factor"
              hint="Rasterization scale for data URLs and SVG diagrams."
              min={1}
              max={6}
              step={0.5}
              placeholder="3"
              value={options.image?.scale}
              onChange={(scale) =>
                onChange({ ...options, image: { ...options.image, scale } })
              }
            />
            <OptionNumberInput
              label="Max Width (in)"
              min={1}
              max={12}
              step={0.5}
              placeholder="6"
              value={options.image?.maxW}
              onChange={(maxW) =>
                onChange({ ...options, image: { ...options.image, maxW } })
              }
            />
            <OptionSelect
              label="Error Mode"
              value={options.image?.errorMode}
              defaultLabel="Default"
              options={[
                { value: "warn", label: "Warn Badge" },
                { value: "silent", label: "Silent (Drop)" },
                { value: "placeholder", label: "Placeholder" },
                { value: "throw", label: "Throw Error" },
              ]}
              onChange={(errorMode) =>
                onChange({ ...options, image: { ...options.image, errorMode } })
              }
            />
          </AccordionSection>

          <AccordionSection
            id="mermaid"
            title="Mermaid (@m2d/mermaid)"
            icon={GitBranch}
            isOpen={Boolean(openAccordions.mermaid)}
            onToggle={toggleAccordion}
            disabled={!enabledPlugins.mermaid}
          >
            <OptionSelect
              label="Alignment"
              value={options.mermaid?.align}
              defaultLabel="Default (Center)"
              options={ALIGN_OPTIONS}
              onChange={(align) =>
                onChange({ ...options, mermaid: { ...options.mermaid, align } })
              }
            />
            <OptionCheckbox
              label="Transparent Background"
              checked={options.mermaid?.transparent ?? true}
              onChange={(transparent) =>
                onChange({
                  ...options,
                  mermaid: { ...options.mermaid, transparent },
                })
              }
              className="self-end pb-1"
            />
          </AccordionSection>

          <AccordionSection
            id="chartjs"
            title="Chart.js (@m2d/chartjs)"
            icon={BarChart3}
            isOpen={Boolean(openAccordions.chartjs)}
            onToggle={toggleAccordion}
            disabled={!enabledPlugins.chartjs}
          >
            <OptionSelect
              label="Alignment"
              value={options.chartjs?.align}
              defaultLabel="Default (Center)"
              options={ALIGN_OPTIONS}
              onChange={(align) =>
                onChange({ ...options, chartjs: { ...options.chartjs, align } })
              }
            />
            <OptionSelect
              label="DPI Scale"
              value={
                options.chartjs?.dpi !== undefined
                  ? String(options.chartjs.dpi)
                  : undefined
              }
              defaultLabel="Default (2x)"
              options={[
                { value: "1", label: "1x" },
                { value: "2", label: "2x (Retina)" },
                { value: "3", label: "3x (Print)" },
              ]}
              onChange={(dpi) =>
                onChange({
                  ...options,
                  chartjs: {
                    ...options.chartjs,
                    dpi: dpi ? Number(dpi) : undefined,
                  },
                })
              }
            />
            <div className="flex flex-col justify-center gap-1.5">
              <OptionCheckbox
                label="Dense Chart Auto-Rotate"
                checked={options.chartjs?.denseRotate ?? true}
                onChange={(denseRotate) =>
                  onChange({
                    ...options,
                    chartjs: { ...options.chartjs, denseRotate },
                  })
                }
              />
              <OptionCheckbox
                label="Dense Chart Auto-Resize"
                checked={options.chartjs?.denseResize ?? true}
                onChange={(denseResize) =>
                  onChange({
                    ...options,
                    chartjs: { ...options.chartjs, denseResize },
                  })
                }
              />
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
            <OptionCheckbox
              label="Generate Cover Page"
              checked={coverPage}
              onChange={onToggleCoverPage}
            />
            <OptionCheckbox
              label="Render Metadata Info Box"
              checked={infoBox}
              onChange={onToggleInfoBox}
            />
          </AccordionSection>

          <AccordionSection
            id="editorial"
            title="Editorial (@m2d/editorial)"
            icon={BookOpen}
            isOpen={Boolean(openAccordions.editorial)}
            onToggle={toggleAccordion}
            disabled={!enabledPlugins.editorial}
          >
            <OptionTextInput
              label="Kicker / Eyebrow"
              placeholder="Falls back to frontmatter"
              value={options.editorial?.kicker}
              onChange={(kicker) =>
                onChange({
                  ...options,
                  editorial: { ...options.editorial, kicker },
                })
              }
            />
            <OptionTextInput
              label="Subtitle"
              placeholder="Falls back to frontmatter"
              value={options.editorial?.subtitle}
              onChange={(subtitle) =>
                onChange({
                  ...options,
                  editorial: { ...options.editorial, subtitle },
                })
              }
            />
            <OptionTextInput
              label="Byline / Meta Line"
              placeholder="Falls back to author · date · vX"
              value={options.editorial?.byline}
              onChange={(byline) =>
                onChange({
                  ...options,
                  editorial: { ...options.editorial, byline },
                })
              }
            />
            <OptionNumberInput
              label="Lead Font Size (half-pts)"
              placeholder="26 (13pt)"
              min={16}
              max={48}
              value={options.editorial?.leadSize}
              onChange={(leadSize) =>
                onChange({
                  ...options,
                  editorial: { ...options.editorial, leadSize },
                })
              }
            />
            <OptionTextInput
              label="Lead Color (hex)"
              placeholder="#475569"
              value={options.editorial?.leadColor}
              onChange={(leadColor) =>
                onChange({
                  ...options,
                  editorial: { ...options.editorial, leadColor },
                })
              }
            />
            <OptionSelect
              label="Caption Alignment"
              value={options.editorial?.captionAlignment}
              defaultLabel="Center (Default)"
              options={ALIGN_OPTIONS}
              onChange={(captionAlignment) =>
                onChange({
                  ...options,
                  editorial: { ...options.editorial, captionAlignment },
                })
              }
            />
            <div className="col-span-full flex flex-wrap gap-x-5 gap-y-2 pt-1">
              <OptionCheckbox
                label="Style Lead Paragraph"
                checked={options.editorial?.leadParagraph ?? true}
                onChange={(leadParagraph) =>
                  onChange({
                    ...options,
                    editorial: { ...options.editorial, leadParagraph },
                  })
                }
              />
              <OptionCheckbox
                label="Style Figure/Table Captions"
                checked={options.editorial?.caption ?? true}
                onChange={(caption) =>
                  onChange({
                    ...options,
                    editorial: { ...options.editorial, caption },
                  })
                }
              />
              <OptionCheckbox
                label="Use Frontmatter Fallbacks"
                checked={options.editorial?.useFrontmatter ?? true}
                onChange={(useFrontmatter) =>
                  onChange({
                    ...options,
                    editorial: { ...options.editorial, useFrontmatter },
                  })
                }
              />
            </div>
          </AccordionSection>

          <AccordionSection
            id="a11y"
            title="Accessibility (@m2d/a11y)"
            icon={Accessibility}
            isOpen={Boolean(openAccordions.a11y)}
            onToggle={toggleAccordion}
            disabled={!enabledPlugins.a11y}
          >
            <div className="space-y-2.5">
              <OptionTextInput
                label="Document Language (BCP-47)"
                placeholder="en-US"
                value={options.a11y?.lang ?? ""}
                onChange={(lang) =>
                  onChange({
                    ...options,
                    a11y: { ...options.a11y, lang },
                  })
                }
              />
              <OptionCheckbox
                label="Derive Title from First H1"
                checked={options.a11y?.deriveTitle ?? true}
                onChange={(deriveTitle) =>
                  onChange({
                    ...options,
                    a11y: { ...options.a11y, deriveTitle },
                  })
                }
              />
              <OptionCheckbox
                label="Normalize Skipped Headings"
                checked={options.a11y?.normalizeHeadings ?? false}
                onChange={(normalizeHeadings) =>
                  onChange({
                    ...options,
                    a11y: { ...options.a11y, normalizeHeadings },
                  })
                }
              />
              <OptionCheckbox
                label="Auto-Generate Diagram Alt Text"
                checked={options.a11y?.autoAlt ?? true}
                onChange={(autoAlt) =>
                  onChange({
                    ...options,
                    a11y: { ...options.a11y, autoAlt },
                  })
                }
              />
              <OptionCheckbox
                label="Allow Bare URLs (Skip Cleanup)"
                checked={options.a11y?.allowBareUrls ?? false}
                onChange={(allowBareUrls) =>
                  onChange({
                    ...options,
                    a11y: { ...options.a11y, allowBareUrls },
                  })
                }
              />
              <OptionNumberInput
                label="Max Cleaned URL Length"
                min={16}
                max={120}
                step={4}
                placeholder="48"
                value={options.a11y?.maxUrlLength}
                onChange={(maxUrlLength) =>
                  onChange({
                    ...options,
                    a11y: { ...options.a11y, maxUrlLength },
                  })
                }
              />
              <OptionCheckbox
                label="Check Links"
                checked={options.a11y?.checkLinks ?? true}
                onChange={(checkLinks) =>
                  onChange({
                    ...options,
                    a11y: { ...options.a11y, checkLinks },
                  })
                }
              />
              <OptionCheckbox
                label="Check Table Headers"
                checked={options.a11y?.checkTables ?? true}
                onChange={(checkTables) =>
                  onChange({
                    ...options,
                    a11y: { ...options.a11y, checkTables },
                  })
                }
              />
              <OptionCheckbox
                label="Strict Mode (Throw on Errors)"
                checked={options.a11y?.strict ?? false}
                onChange={(strict) =>
                  onChange({
                    ...options,
                    a11y: { ...options.a11y, strict },
                  })
                }
              />
            </div>
          </AccordionSection>
        </div>
      ) : null}
    </div>
  );
};
