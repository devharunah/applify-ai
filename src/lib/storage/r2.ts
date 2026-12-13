import { type FileStore, assertSafeKey } from "./types";

/** The slice of Cloudflare's R2 binding this app uses. */
interface R2BucketLike {
  put(
    key: string,
    value: Uint8Array,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<{
    arrayBuffer(): Promise<ArrayBuffer>;
    httpMetadata?: { contentType?: string };
  } | null>;
  delete(key: string): Promise<void>;
}

export async function createR2FileStore(): Promise<FileStore> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = await getCloudflareContext({ async: true });
  const bucket = (env as unknown as { FILES?: R2BucketLike }).FILES;

  if (!bucket) {
    throw new Error("The FILES R2 binding is missing. See wrangler.jsonc.");
  }

  return {
    async put(key, data, contentType) {
      assertSafeKey(key);
      await bucket.put(key, data, { httpMetadata: { contentType } });
    },
    async get(key) {
      assertSafeKey(key);
      const object = await bucket.get(key);
      if (!object) return null;
      return {
        data: new Uint8Array(await object.arrayBuffer()),
        contentType: object.httpMetadata?.contentType ?? "application/octet-stream",
      };
    },
    async delete(key) {
      assertSafeKey(key);
      await bucket.delete(key);
    },
  };
}
