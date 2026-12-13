import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { type FileStore, assertSafeKey } from "./types";

/** Files on disk under `local-data/`, which is git-ignored. Development and tests only. */
export function createLocalFileStore(root = "local-data/files"): FileStore {
  const resolve = (key: string) => {
    assertSafeKey(key);
    return path.join(root, key);
  };

  return {
    async put(key, data, contentType) {
      const file = resolve(key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, data);
      await writeFile(`${file}.type`, contentType);
    },
    async get(key) {
      const file = resolve(key);
      try {
        const [data, contentType] = await Promise.all([
          readFile(file),
          readFile(`${file}.type`, "utf8"),
        ]);
        return { data: new Uint8Array(data), contentType };
      } catch {
        return null;
      }
    },
    async delete(key) {
      const file = resolve(key);
      await rm(file, { force: true });
      await rm(`${file}.type`, { force: true });
    },
  };
}
