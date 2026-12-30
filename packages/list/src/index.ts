import type { EmptyNode, IPlugin, Optional } from "@m2d/core";
import {
  AlignmentType,
  convertInchesToTwip,
  type ILevelsOptions,
  LevelFormat,
  LevelSuffix,
  TabStopType,
} from "docx";

/**
 * Default options for the list plugin.
 */
interface IDefaultListPluginOptions {
  /** Defines the numbering styles for ordered lists. */
  levels: ILevelsOptions[];
  /** Defines the numbering styles for bullet lists (optional). */
  bulletLevels?: ILevelsOptions[];
  /**
   * Bullet characters used for unordered lists.
   * These closely match the default bullets in Microsoft Word.
   */
  bullets: string[];
  /** If true, uses Word's default bullet styles instead of custom ones. */
  defaultBullets: boolean;
  /** Base text indentation in inches for the first list level. @default 0.5 */
  indent: number;
  /** Additional indentation in inches per nested list level. @default 0.25 */
  indentStep: number;
}

/** Type representing optional list plugin options. */
export type IListPluginOptions = Optional<IDefaultListPluginOptions>;

const levelFormats: (typeof LevelFormat)[keyof typeof LevelFormat][] = [
  LevelFormat.DECIMAL,
  LevelFormat.DECIMAL,
  LevelFormat.DECIMAL,
  LevelFormat.DECIMAL,
  LevelFormat.UPPER_LETTER,
  LevelFormat.LOWER_LETTER,
  LevelFormat.LOWER_ROMAN,
  LevelFormat.UPPER_ROMAN,
];

/**
 * Generates a list of numbering levels for ordered lists.
 *
 * @param levelFormats - An array of level formats defining the numbering style at each level.
 * @param indent - The starting indentation in inches for the first level.
 * @param indentStep - The incremental indentation added for each subsequent level.
 * @returns An array of `ILevelsOptions` defining the hierarchical numbering style.
 *
 * Example:
 * - Level 1: "1."
 * - Level 2: "1.1."
 * - Level 3: "1.1.1."
 * - Level 4: "A."
 * - Level 5: "a."
 */
export const createLevels = (
  levelFormats: (typeof LevelFormat)[keyof typeof LevelFormat][],
  indent = 0.5, // Base text indent in inches (720 twips, matches Word default)
  indentStep = 0.25, // Additional indentation per level
) => {
  let cumulativeLeft = indent;
  return levelFormats.map((format, i) => {
    const isBullet = format === LevelFormat.BULLET;
    const isDecimal = format === LevelFormat.DECIMAL;
    if (i > 0) {
      cumulativeLeft += isDecimal ? Math.max(indentStep, 0.35) : indentStep;
    }
    const left = convertInchesToTwip(cumulativeLeft);
    const hanging = convertInchesToTwip(
      isBullet || !isDecimal ? 0.25 : Math.min(0.25 + i * 0.12, 0.65),
    );
    return {
      level: i,
      format,
      text:
        // skipcq: JS-0246
        `${
          isDecimal
            ? Array(i + 1)
                .fill(0)
                .map((_, i) => `%${i + 1}`)
                .join(".") // Generates hierarchical decimal numbering (e.g., "1.1.1")
            : `%${i + 1}`
        }.`,
      alignment: AlignmentType.START,
      suffix: LevelSuffix.TAB,
      style: {
        paragraph: {
          indent: { left, hanging },
          tabStops: [{ type: TabStopType.LEFT, position: left }],
        },
      },
    };
  });
};

/** Default numbering levels for ordered lists (1., 1.1, A) */
const levels = createLevels(levelFormats);

/** Commonly used bullet characters in Word */
const bullets = ["●", "○", "■", "◆", "▶", "◉", "⬤", "♦", "◦", "▪"];

/** Default plugin options */
const defaultListPluginOptions: IDefaultListPluginOptions = {
  levels,
  bullets,
  defaultBullets: false,
  indent: 0.5,
  indentStep: 0.25,
};

/**
 * A plugin that enables support for ordered and unordered lists in DOCX.
 *
 * @param options - Optional configuration for customizing lists.
 * @returns An `IPlugin` instance for handling lists in the document.
 */
export const listPlugin: (options?: IListPluginOptions) => IPlugin = (
  options,
) => {
  const uId = crypto.randomUUID();
  const numReference = `numbering-${uId}`;
  const bulletReference = `bullet-${uId}`;
  const { bullets, defaultBullets, indent, indentStep } = {
    ...defaultListPluginOptions,
    ...options,
  } as IDefaultListPluginOptions;
  const resolvedLevels: ILevelsOptions[] =
    (options?.levels as ILevelsOptions[] | undefined) ??
    createLevels(levelFormats, indent, indentStep);
  const bulletLevels = options?.bulletLevels as ILevelsOptions[] | undefined;

  let instance = 0;

  return {
    /**
     * Processes block-level list nodes.
     *
     * @param node - The list node from the MDAST tree.
     * @param paraProps - Paragraph properties to apply.
     * @param blockChildrenProcessor - Function to process child list items.
     * @returns Processed paragraphs representing the list.
     */
    block: (node, paraProps, blockChildrenProcessor) => {
      if (node.type !== "list") return [];

      const level = (paraProps.bullet?.level ?? -1) + 1;

      paraProps.numbering = defaultBullets
        ? undefined
        : {
            level,
            reference: node.ordered ? numReference : bulletReference,
            instance: instance++,
          };

      paraProps.bullet = { level };

      (node as unknown as EmptyNode)._type = node.type;
      // @ts-expect-error -- setting type to empty string to avoid recomputation
      node.type = "";
      node.data = { ...node.data, tag: node.ordered ? "ol" : "ul" };
      // @ts-expect-error -- Adding additional props
      return blockChildrenProcessor(node, { ...paraProps, ...node.data });
    },

    /**
     * Configures document-level numbering and bullet styles during AST preprocessing.
     *
     * @param _tree - The MDAST root tree (unused).
     * @param _definitions - Link definitions (unused).
     * @param props - The document properties object.
     */
    preprocess: (_tree, _definitions, props) => {
      if (!props) return;
      const existing = props.numbering?.config ?? [];
      if (existing.some((c) => c.reference === numReference)) return;
      props.numbering = {
        config: [
          ...existing,
          {
            reference: numReference,
            levels: resolvedLevels,
          },
          {
            reference: bulletReference,
            levels:
              bulletLevels ??
              resolvedLevels.map((level, i) => {
                const left = convertInchesToTwip(indent + i * indentStep);
                const hanging = convertInchesToTwip(0.25);
                return {
                  ...level,
                  text: bullets[i] ?? "•",
                  format: LevelFormat.BULLET,
                  suffix: LevelSuffix.TAB,
                  style: {
                    ...level.style,
                    paragraph: {
                      ...level.style?.paragraph,
                      indent: { left, hanging },
                      tabStops: [{ type: TabStopType.LEFT, position: left }],
                    },
                  },
                };
              }),
          },
        ],
      };
    },
  };
};
