import type { InputDataType } from "docx";
import JSZip from "jszip";

/** Semantic document roles that can be mapped to template `w:styleId` values. */
export type TemplateStyleRole =
  | "title"
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "h5"
  | "h6"
  | "normal"
  | "codeBlock"
  | "code"
  | "quote"
  | "listParagraph"
  | "table";

/** Mapping from semantic document roles to `.docx` template `w:styleId` strings. */
export type TemplateStyleMap = Partial<Record<TemplateStyleRole, string>>;

const STYLE_NAME_TO_ROLE: Record<string, TemplateStyleRole> = {
  title: "title",
  "heading 1": "h1",
  heading1: "h1",
  "heading 2": "h2",
  heading2: "h2",
  "heading 3": "h3",
  heading3: "h3",
  "heading 4": "h4",
  heading4: "h4",
  "heading 5": "h5",
  heading5: "h5",
  "heading 6": "h6",
  heading6: "h6",
  normal: "normal",
  "code block": "codeBlock",
  codeblock: "codeBlock",
  "source code": "codeBlock",
  code: "code",
  "inline code": "code",
  quote: "quote",
  "block text": "quote",
  "intense quote": "quote",
  "list paragraph": "listParagraph",
  listparagraph: "listParagraph",
  "table grid": "table",
  tablegrid: "table",
  "normal table": "table",
};

/** Extracts an XML attribute value from an opening tag slice without backtracking regexes. */
const extractXmlAttr = (tag: string, attrName: string): string | undefined => {
  const token = `${attrName}=`;
  const idx = tag.indexOf(token);
  if (idx === -1) return undefined;
  const quote = tag[idx + token.length];
  if (quote !== '"' && quote !== "'") return undefined;
  const start = idx + token.length + 1;
  const end = tag.indexOf(quote, start);
  return end === -1 ? undefined : tag.slice(start, end);
};

/**
 * Inspects `word/styles.xml` inside a `.docx` template buffer and resolves
 * semantic roles (`title`, `h1`..`h6`, `normal`, `codeBlock`, `code`, `quote`,
 * `listParagraph`, `table`) to the template's actual `w:styleId` values.
 */
export const inspectTemplateStyles = async (
  data: InputDataType,
): Promise<TemplateStyleMap> => {
  const resolved: TemplateStyleMap = {};
  let stylesXml = "";
  try {
    const zip = await JSZip.loadAsync(
      data as Parameters<typeof JSZip.loadAsync>[0],
    );
    stylesXml = (await zip.file("word/styles.xml")?.async("string")) ?? "";
  } catch {
    return resolved;
  }

  if (!stylesXml) return resolved;

  let pos = 0;
  while (pos < stylesXml.length) {
    const styleStart = stylesXml.indexOf("<w:style ", pos);
    if (styleStart === -1) break;
    const openEnd = stylesXml.indexOf(">", styleStart);
    if (openEnd === -1) break;
    const closeIdx = stylesXml.indexOf("</w:style>", openEnd + 1);
    const blockEnd = closeIdx === -1 ? openEnd + 1 : closeIdx + 10;

    const openTag = stylesXml.slice(styleStart, openEnd + 1);
    const styleId = extractXmlAttr(openTag, "w:styleId");
    const block = stylesXml.slice(
      openEnd + 1,
      closeIdx === -1 ? openEnd + 1 : closeIdx,
    );

    if (styleId) {
      let role = STYLE_NAME_TO_ROLE[styleId.toLowerCase()];
      const nameTagIdx = block.indexOf("<w:name ");
      if (!role && nameTagIdx !== -1) {
        const nameTagEnd = block.indexOf(">", nameTagIdx);
        if (nameTagEnd !== -1) {
          const val = extractXmlAttr(
            block.slice(nameTagIdx, nameTagEnd + 1),
            "w:val",
          );
          if (val) {
            role = STYLE_NAME_TO_ROLE[val.toLowerCase()];
          }
        }
      }
      if (role && !resolved[role]) {
        resolved[role] = styleId;
      }
    }

    pos = blockEnd;
  }

  return resolved;
};
