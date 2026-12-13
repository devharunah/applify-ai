export const MAX_RESUME_BYTES = 5 * 1024 * 1024;

export type ResumeKind = "pdf" | "docx";

export type ResumeCheck =
  | { ok: true; kind: ResumeKind; contentType: string }
  | { ok: false; error: string };

const CONTENT_TYPES: Record<ResumeKind, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/**
 * Decides from the file's own first bytes, not its name or the browser's claimed type,
 * whether it is a PDF or a Word document.
 */
export function checkResumeFile(data: Uint8Array): ResumeCheck {
  if (data.byteLength === 0) return { ok: false, error: "That file is empty." };
  if (data.byteLength > MAX_RESUME_BYTES) return { ok: false, error: "Files can be up to 5 MB." };

  const head = String.fromCharCode(...data.subarray(0, 5));

  if (head === "%PDF-") return { ok: true, kind: "pdf", contentType: CONTENT_TYPES.pdf };
  // A .docx is a zip archive; "PK\x03\x04" opens every zip.
  if (data[0] === 0x50 && data[1] === 0x4b && data[2] === 0x03 && data[3] === 0x04) {
    return { ok: true, kind: "docx", contentType: CONTENT_TYPES.docx };
  }

  return { ok: false, error: "Upload a PDF or a Word (.docx) file." };
}
