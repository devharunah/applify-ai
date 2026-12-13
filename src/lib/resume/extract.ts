import { strFromU8, unzipSync } from "fflate";

import type { ResumeKind } from "./validate";

const XML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
};

/** A .docx is a zip; the words live in `word/document.xml`, one `<w:p>` per paragraph. */
export function extractDocxText(data: Uint8Array): string {
  const files = unzipSync(data, { filter: (file) => file.name === "word/document.xml" });
  const xml = files["word/document.xml"];
  if (!xml) throw new Error("That Word file has no document body.");

  return strFromU8(xml)
    .replace(/<w:tab\b[^>]*\/>/g, "\t")
    .replace(/<w:br\b[^>]*\/>/g, "\n")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|apos);/g, (entity) => XML_ENTITIES[entity] ?? entity)
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

export async function extractPdfText(data: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  // pdf.js takes ownership of the buffer it is given, so hand it a copy.
  const pdf = await getDocumentProxy(new Uint8Array(data));
  const { text } = await extractText(pdf, { mergePages: true });

  return text.trim();
}

export async function extractResumeText(data: Uint8Array, kind: ResumeKind): Promise<string> {
  return kind === "pdf" ? extractPdfText(data) : extractDocxText(data);
}
