import { Document, Packer } from "docx";
import type { Root } from "mdast";
import { toSections } from "./section";
import type { ToDocxOptions } from "./types";

/**
 * Converts an MDAST (Markdown Abstract Syntax Tree) into a DOCX document.
 * @param astInput - Single `Root` MDAST tree (may contain `type: "section"` container nodes for multi-section layouts).
 * @param options - Conversion configuration (`plugins`, `docxProps`, `sectionProps`, `autoLayout`, `outputType`).
 * @returns A DOCX document in the specified format.
 */
export const toDocx = async (astInput: Root, options?: ToDocxOptions) =>
  Packer.pack(
    new Document(await toSections(astInput, options)),
    options?.outputType ?? "uint8array",
  );

export type * from "@m2d/mdast";
export type * from "./types";
