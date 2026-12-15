import { codePlugin } from "@m2d/code";
import { codeLowlightPlugin } from "@m2d/code-lowlight";
import { createCodeShikiPlugin } from "@m2d/code-shiki";
import type { CodeEngine, DemoPluginOptions } from "./types";

let cachedShikiPromise: ReturnType<typeof createCodeShikiPlugin> | null = null;

/**
 * Retrieves or initializes the shared Shiki highlighter plugin singleton.
 */
export const getShikiPlugin = () => {
  if (!cachedShikiPromise) {
    cachedShikiPromise = createCodeShikiPlugin({
      langs: [
        "javascript",
        "typescript",
        "python",
        "json",
        "html",
        "css",
        "sql",
        "sh",
        "diff",
        "markdown",
      ],
      themes: ["github-light", "github-dark", "monokai"],
    });
  }
  return cachedShikiPromise;
};

/**
 * Resolves the code highlighting plugin for the selected syntax engine.
 */
export const resolveCodePlugin = async (
  codeEngine: CodeEngine = "code",
  codeOptions?: DemoPluginOptions["code"],
) => {
  if (codeEngine === "lowlight") return codeLowlightPlugin(codeOptions);
  if (codeEngine === "shiki") return await getShikiPlugin();
  return codePlugin(codeOptions);
};
