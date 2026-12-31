import fs from "node:fs";
import path from "node:path";

type BumpLevel = "patch" | "minor" | "major";

const BUMP_RANK: Record<BumpLevel, number> = {
  patch: 1,
  minor: 2,
  major: 3,
};

const UMBRELLA_PACKAGES = [
  "mdast2docx",
  "@m2d/remark-docx",
  "@m2d/remark-docx-node",
  "@m2d/md2docx",
  "@m2d/cli",
] as const;

const UMBRELLA_SET = new Set<string>(UMBRELLA_PACKAGES);

/** Formats a package name for Changeset YAML frontmatter. */
const formatPkgKey = (name: string): string =>
  name.startsWith("@") || name.includes("/") ? `"${name}"` : name;

/** Parses a Changeset markdown file's frontmatter entries and body. */
const parseChangeset = (
  content: string,
): { entries: Map<string, BumpLevel>; body: string; eol: string } | null => {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---([\s\S]*)$/);
  if (!match) return null;

  const entries = new Map<string, BumpLevel>();
  for (const line of match[1].split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const entryMatch = trimmed.match(
      /^["']?([^"':]+)["']?\s*:\s*(patch|minor|major)\s*$/,
    );
    if (!entryMatch) continue;
    entries.set(entryMatch[1], entryMatch[2] as BumpLevel);
  }
  return { entries, body: match[2], eol };
};

/** Ensures every umbrella package receives at least the highest minor/major bump present in each changeset. */
const syncUmbrellaChangesets = (changesetDir: string): number => {
  if (!fs.existsSync(changesetDir)) return 0;

  let updatedCount = 0;
  for (const file of fs.readdirSync(changesetDir)) {
    if (!file.endsWith(".md") || file.toLowerCase() === "readme.md") continue;
    const filePath = path.join(changesetDir, file);
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = parseChangeset(raw);
    if (!parsed || parsed.entries.size === 0) continue;

    let highestNonUmbrella: BumpLevel | undefined;
    for (const [pkg, level] of parsed.entries) {
      if (UMBRELLA_SET.has(pkg)) continue;
      if (level === "minor" || level === "major") {
        if (
          !highestNonUmbrella ||
          BUMP_RANK[level] > BUMP_RANK[highestNonUmbrella]
        ) {
          highestNonUmbrella = level;
        }
      }
    }
    if (!highestNonUmbrella) continue;

    let changed = false;
    for (const umbrella of UMBRELLA_PACKAGES) {
      const existing = parsed.entries.get(umbrella);
      if (!existing || BUMP_RANK[existing] < BUMP_RANK[highestNonUmbrella]) {
        parsed.entries.set(umbrella, highestNonUmbrella);
        changed = true;
      }
    }
    if (!changed) continue;

    const frontmatter = Array.from(parsed.entries.entries())
      .map(([pkg, level]) => `${formatPkgKey(pkg)}: ${level}`)
      .join(parsed.eol);
    const nextContent = `---${parsed.eol}${frontmatter}${parsed.eol}---${parsed.body}`;
    fs.writeFileSync(filePath, nextContent, "utf8");
    console.log(
      `Updated ${file}: synced umbrella packages to "${highestNonUmbrella}"`,
    );
    updatedCount += 1;
  }

  if (updatedCount === 0) {
    console.log("No umbrella changeset updates needed.");
  }
  return updatedCount;
};

syncUmbrellaChangesets(path.resolve(process.cwd(), ".changeset"));
