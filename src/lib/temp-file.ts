import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Matches beam-cli's own per-file cap (src/client.ts `boundedFile`) so inline content is
// rejected here with a clear error instead of failing deeper inside the CLI subprocess.
export const MAX_CONTENT_BYTES = 2_000_000;

/**
 * Writes `content` to a private temp file (0600, in a freshly created temp dir) for the
 * duration of `fn`, then deletes the directory unconditionally. Used only to hand inline
 * tool input to `beam scan`, which takes a file path rather than stdin.
 */
export async function withTempFile<T>(content: string, extension: string, fn: (path: string) => Promise<T>): Promise<T> {
  if (Buffer.byteLength(content, "utf8") > MAX_CONTENT_BYTES) {
    throw new Error(`Content exceeds ${MAX_CONTENT_BYTES / 1_000_000} MB. Scan a smaller excerpt or use agentbeam_scan_path instead.`);
  }
  const dir = await mkdtemp(join(tmpdir(), "agentbeam-mcp-"));
  const filePath = join(dir, `input${extension}`);
  try {
    await writeFile(filePath, content, { encoding: "utf8", mode: 0o600 });
    return await fn(filePath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
