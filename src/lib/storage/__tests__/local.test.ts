/** @jest-environment node */
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { createLocalFileStore } from "../local";

describe("local file store", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "filestore-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("stores, reads back and deletes a file", async () => {
    const store = createLocalFileStore(root);
    const data = new TextEncoder().encode("hello");

    await store.put("resumes/a.pdf", data, "application/pdf");
    const found = await store.get("resumes/a.pdf");

    expect(found?.contentType).toBe("application/pdf");
    expect(new TextDecoder().decode(found?.data)).toBe("hello");

    await store.delete("resumes/a.pdf");
    expect(await store.get("resumes/a.pdf")).toBeNull();
  });

  it("refuses keys that could escape the folder", async () => {
    const store = createLocalFileStore(root);

    await expect(store.get("../secrets.txt")).rejects.toThrow("Unsafe storage key");
    await expect(store.get("/etc/passwd")).rejects.toThrow("Unsafe storage key");
  });
});
