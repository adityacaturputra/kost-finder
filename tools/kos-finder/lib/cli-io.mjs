/**
 * JSON checkpoint and Markdown file I/O helpers for the `find-kos.mjs` CLI.
 */
import fs from "node:fs/promises";
import path from "node:path";

export async function writeTextFile(filePath, content) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, "utf8");
}

export async function writeCheckpointJson(filePath, items, args) {
  const payload = JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      origin: args.origin,
      maxDistance: args.maxDistance,
      queries: args.queries,
      items,
    },
    null,
    2,
  );
  await writeTextFile(filePath, payload);
}

export async function readCheckpointJson(filePath) {
  const raw = JSON.parse(await fs.readFile(filePath, "utf8"));
  const items = Array.isArray(raw.items) ? raw.items : [];
  return { raw, items };
}
