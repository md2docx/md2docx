import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { LayoutTab } from "fumadocs-ui/layouts/shared";
import dynamicIconImports from "lucide-react/dynamicIconImports";
import { DEFAULT_PKG_DIR } from "@/lib/source";

const toKebabCase = (str: string) =>
  str
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/^-/, "");

let cachedToggleOptions: LayoutTab[] | null = null;

/**
 * Loads and caches the sidebar package switcher tabs from `content/docs/<pkg>/meta.json`.
 */
export const getRootToggleOptions = async (): Promise<LayoutTab[]> => {
  if (cachedToggleOptions) return cachedToggleOptions;

  const docsDir = path.resolve("content/docs");
  if (!existsSync(docsDir)) return [];

  const dirs = readdirSync(docsDir).filter((f) => {
    try {
      const fullPath = path.join(docsDir, f);
      return (
        statSync(fullPath).isDirectory() &&
        existsSync(path.join(fullPath, "meta.json"))
      );
    } catch {
      return false;
    }
  });

  cachedToggleOptions = await Promise.all(
    dirs.map(async (dir) => {
      const metaPath = path.join(docsDir, dir, "meta.json");
      const meta = JSON.parse(readFileSync(metaPath, "utf8"));
      const title = meta.title || dir;
      const description = meta.description || meta.tagLine || "";
      const isDefault = dir === DEFAULT_PKG_DIR;
      const url = isDefault ? "/docs" : `/docs/${dir}`;

      const iconKey = (
        meta.icon ? toKebabCase(meta.icon) : "library-big"
      ) as keyof typeof dynamicIconImports;
      const loadIcon =
        dynamicIconImports[iconKey] ?? dynamicIconImports["library-big"];
      const { default: IconComponent } = await loadIcon();

      return {
        title,
        description,
        url,
        icon: <IconComponent className="size-4" />,
      };
    }),
  );

  return cachedToggleOptions;
};
