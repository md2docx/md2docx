"use client";

import { ChevronDown } from "lucide-react";

/** Renders a focusable `?` badge with a CSS hover/focus tooltip. */
export const OptionHint = ({ text }: { text: string }) => (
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

/** Collapsible accordion section for grouping plugin options. */
export const AccordionSection = ({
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

/** Labeled select control for a plugin option. */
export const OptionSelect = <T extends string>({
  label,
  hint,
  value,
  options,
  defaultLabel,
  onChange,
}: {
  label: string;
  hint?: string;
  value?: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  defaultLabel?: string;
  onChange: (value: T | undefined) => void;
}) => (
  <label className="flex flex-col gap-1">
    <span className="text-muted-foreground font-medium">
      {label}
      {hint ? <OptionHint text={hint} /> : null}
    </span>
    <select
      value={value ?? ""}
      onChange={(event) =>
        onChange(event.target.value ? (event.target.value as T) : undefined)
      }
      className="bg-background border border-border rounded-md px-2 py-1 text-xs"
    >
      {defaultLabel ? <option value="">{defaultLabel}</option> : null}
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  </label>
);

/** Labeled text input control for a plugin option. */
export const OptionTextInput = ({
  label,
  value,
  placeholder,
  disabled,
  onChange,
}: {
  label: string;
  value?: string;
  placeholder?: string;
  disabled?: boolean;
  onChange: (value: string | undefined) => void;
}) => (
  <label className="flex flex-col gap-1">
    <span className="text-muted-foreground font-medium">{label}</span>
    <input
      type="text"
      value={value ?? ""}
      placeholder={placeholder}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value || undefined)}
      className="bg-background border border-border rounded-md px-2 py-1 text-xs font-mono disabled:opacity-50"
    />
  </label>
);

/** Labeled numeric input control for a plugin option. */
export const OptionNumberInput = ({
  label,
  hint,
  value,
  min,
  max,
  step,
  placeholder,
  onChange,
}: {
  label: string;
  hint?: string;
  value?: number;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  onChange: (value: number | undefined) => void;
}) => (
  <label className="flex flex-col gap-1">
    <span className="text-muted-foreground font-medium">
      {label}
      {hint ? <OptionHint text={hint} /> : null}
    </span>
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      value={value ?? ""}
      placeholder={placeholder}
      onChange={(event) => {
        const raw = event.target.value.trim();
        if (!raw) {
          onChange(undefined);
          return;
        }
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) onChange(parsed);
      }}
      className="bg-background border border-border rounded-md px-2 py-1 text-xs"
    />
  </label>
);

/** Labeled checkbox toggle for a boolean plugin option. */
export const OptionCheckbox = ({
  label,
  checked,
  onChange,
  className = "",
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
}) => (
  <label
    className={`inline-flex items-center gap-1.5 cursor-pointer ${className}`}
  >
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="accent-primary"
    />
    <span>{label}</span>
  </label>
);
