import { type CacheConfigType, createPersistentCache } from "@m2d/cache";
import type {
  Code,
  Image,
  IPlugin,
  Parent,
  PhrasingContent,
  Root,
  RootContent,
  SVG,
} from "@m2d/core";
import { createConcurrencyLimiter } from "@m2d/core/utils";

/**
 * Supported return types from a `codeToImagePlugin` renderer.
 * Returning `null` or `undefined` leaves the code node untouched so subsequent plugins
 * (e.g. `@m2d/code` or `@m2d/code-shiki`) can handle it.
 */
export type CodeImageSource = ArrayBuffer | Uint8Array | string;

/**
 * Configuration options for `codeToImagePlugin`.
 */
export interface ICodeToImagePluginOptions {
  /**
   * Renders a MDAST `code` node into image bytes (`Uint8Array` / `ArrayBuffer`) or an SVG string.
   * Return `null` or `undefined` to fall through to subsequent code plugins.
   */
  render: (
    node: Code,
  ) =>
    | CodeImageSource
    | null
    | undefined
    | Promise<CodeImageSource | null | undefined>;

  /**
   * Optional language filter. When provided, only code blocks whose `lang` matches
   * (case-insensitive) are passed to `render`.
   */
  langs?: readonly string[];

  /**
   * Horizontal alignment of the rendered image paragraph.
   * @default "center"
   */
  align?: "center" | "left" | "right";

  /**
   * Maximum number of concurrent render calls.
   * @default 4
   */
  concurrency?: number;

  /**
   * Optional in-memory cache object for sharing across runs.
   */
  cache?: Record<string, Promise<unknown>>;

  /**
   * Optional persistent cache configuration.
   */
  cacheConfig?: CacheConfigType<CodeImageSource | null | undefined>;

  /**
   * Enable warning logs when `render` throws an error.
   * @default false
   */
  debug?: boolean;
}

const NAMESPACE = "code-to-img";

const defaultCacheConfig = {
  cacheMode: "both",
  ignoreKeys: ["type"],
  parallel: true,
};

const toUint8Array = (data: ArrayBuffer | Uint8Array): Uint8Array =>
  data instanceof Uint8Array ? data : new Uint8Array(data);

const detectMimeFromBytes = (
  bytes: Uint8Array,
): "png" | "jpg" | "gif" | "bmp" | "svg" | undefined => {
  if (bytes.length >= 4) {
    if (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    ) {
      return "png";
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return "jpg";
    }
    if (
      bytes[0] === 0x47 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x38
    ) {
      return "gif";
    }
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
      return "bmp";
    }
  }
  const head = new TextDecoder()
    .decode(bytes.subarray(0, 256))
    .trimStart()
    .toLowerCase();
  if (
    head.startsWith("<svg") ||
    (head.startsWith("<?xml") && head.includes("<svg"))
  ) {
    return "svg";
  }
  return undefined;
};

const uint8ToBase64 = (bytes: Uint8Array): string => {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(
      bytes.buffer,
      bytes.byteOffset,
      bytes.byteLength,
    ).toString("base64");
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
};

const collectCodeNodes = (
  node: Root | RootContent | PhrasingContent,
  allowedLangs: Set<string> | null,
  out: Code[],
): void => {
  if (node.type === "code") {
    const lang = (node.lang ?? "").trim().toLowerCase();
    if (!allowedLangs || (lang && allowedLangs.has(lang))) {
      out.push(node);
    }
    return;
  }
  const children = (node as Parent).children;
  if (children) {
    for (const child of children) {
      collectCodeNodes(child, allowedLangs, out);
    }
  }
};

const toImageOrSvgNode = (
  source: CodeImageSource,
  codeNode: Code,
): Image | SVG => {
  if (typeof source === "string") {
    const trimmed = source.trim();
    if (trimmed.startsWith("<")) {
      return {
        type: "svg",
        value: trimmed,
        data: { ...codeNode.data },
      };
    }
    return {
      type: "image",
      url: trimmed,
      alt: codeNode.lang ?? undefined,
      data: { ...codeNode.data },
    };
  }

  const bytes = toUint8Array(source);
  const mime = detectMimeFromBytes(bytes);

  if (mime === "svg") {
    return {
      type: "svg",
      value: new TextDecoder().decode(bytes),
      data: { ...codeNode.data },
    };
  }

  const imgType = mime ?? "png";
  const mimeHeader = imgType === "jpg" ? "image/jpeg" : `image/${imgType}`;
  const dataUrl = `data:${mimeHeader};base64,${uint8ToBase64(bytes)}`;

  return {
    type: "image",
    url: dataUrl,
    alt: codeNode.lang ?? undefined,
    data: {
      ...codeNode.data,
      imageBuffer: bytes,
      imageType: imgType,
    } as Image["data"],
  };
};

/**
 * Generic plugin to render fenced `code` blocks as images (SVG, PNG, JPEG, GIF, BMP)
 * using a custom `render` callback.
 *
 * Inspired by `inokawa/remark-docx`'s `codeToImagePlugin` primitive.
 * Returning `null` or `undefined` from `render` leaves the code block untouched
 * so subsequent plugins (such as `@m2d/code` or `@m2d/code-shiki`) handle it.
 */
export const codeToImagePlugin = (
  options: ICodeToImagePluginOptions,
): IPlugin => {
  const allowedLangs = options.langs?.length
    ? new Set(options.langs.map((l) => l.trim().toLowerCase()).filter(Boolean))
    : null;
  const align = options.align ?? "center";
  const limit = createConcurrencyLimiter(options.concurrency ?? 4);

  const cacheConfig = {
    cache: options.cache ?? undefined,
    ...defaultCacheConfig,
    ...options.cacheConfig,
  } as CacheConfigType<CodeImageSource | null | undefined>;

  const cachedRender = createPersistentCache(
    async (
      key: string,
      codeNode: Code,
    ): Promise<CodeImageSource | null | undefined> => {
      void key;
      return options.render(codeNode);
    },
    NAMESPACE,
    {
      ...cacheConfig,
      shouldCache: (res) => res != null,
    },
  );

  return {
    preprocess: async (root: Root) => {
      const codeNodes: Code[] = [];
      collectCodeNodes(root, allowedLangs, codeNodes);
      if (codeNodes.length === 0) return;

      await Promise.all(
        codeNodes.map((codeNode) =>
          limit(async () => {
            const cacheKey = JSON.stringify([
              codeNode.lang ?? "",
              codeNode.meta ?? "",
              codeNode.value,
            ]);
            let rendered: CodeImageSource | null | undefined;
            try {
              rendered = await cachedRender(cacheKey, codeNode);
            } catch (err) {
              if (options.debug) {
                console.warn(
                  `[@m2d/code-to-image] Failed to render ${codeNode.lang ?? "code"}:`,
                  err,
                );
              }
              return;
            }
            if (rendered == null) return;

            const childNode = toImageOrSvgNode(rendered, codeNode);
            Object.assign(codeNode, {
              type: "paragraph",
              children: [childNode],
              data: { alignment: align },
            });
          }),
        ),
      );
    },
  };
};
