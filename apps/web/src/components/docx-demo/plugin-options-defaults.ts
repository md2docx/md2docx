import type { DemoPluginOptions } from "./types";

/** Counts how many demo plugin/layout overrides are currently defined. */
export const countCustomPluginOptions = (
  options: DemoPluginOptions,
): number => {
  let count = 0;
  for (const section of Object.values(options)) {
    if (!section || typeof section !== "object") continue;
    for (const value of Object.values(section as Record<string, unknown>)) {
      if (value !== undefined) count++;
    }
  }
  return count;
};
