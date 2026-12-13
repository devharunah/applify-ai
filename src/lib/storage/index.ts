import type { FileStore } from "./types";

export type { FileStore, StoredFile } from "./types";

/** R2 on Cloudflare (`FILE_STORE=r2`), the local disk everywhere else. */
export async function getFileStore(): Promise<FileStore> {
  if (process.env["FILE_STORE"] === "r2") {
    const { createR2FileStore } = await import("./r2");
    return createR2FileStore();
  }

  const { createLocalFileStore } = await import("./local");
  return createLocalFileStore(process.env["LOCAL_FILES_DIR"] ?? "local-data/files");
}
