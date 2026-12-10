#!/usr/bin/env node
/**
 * kos-finder (CLI)
 * ------------------------------------------------------------------
 * Thin CLI wrapper over the shared core logic in ./lib — the same logic
 * used by the Express backend server (`server/src/`).
 *
 *   node find-kos.mjs                       # search around XL Smart Tower
 *   node find-kos.mjs --origin -6.2,106.8 --max-distance 3000
 *   node find-kos.mjs --lookup "Tebet Jakarta" --max-distance 3000
 *   node find-kos.mjs --resume              # resume from JSON checkpoint
 *   node find-kos.mjs --render-only         # regenerate Markdown from JSON
 *   node find-kos.mjs --inspect "<url>"     # inspect a single place (debug)
 */
import path from "node:path";
import { formatHelpText, parseCliArgs } from "./lib/cli-args.mjs";
import {
  readCheckpointJson,
  writeCheckpointJson,
  writeTextFile,
} from "./lib/cli-io.mjs";
import { DEFAULT_BBOX, bboxAround } from "./lib/constants.mjs";
import { PIPELINE_PHASE } from "./lib/item-model.mjs";
import { renderMarkdown } from "./lib/markdown.mjs";
import { enrichItems, searchKos, serializeItem } from "./lib/pipeline.mjs";
import {
  createPage,
  geocodePlace,
  openBrowser,
  readPlaceDetails,
  resolveChromePath,
} from "./lib/scraper.mjs";

async function runRenderOnly(jsonPath, outPath, args) {
  const { raw, items } = await readCheckpointJson(jsonPath);
  const markdown = renderMarkdown(items, {
    origin: raw.origin ?? args.origin,
    originLabel: raw.origin?.label ?? args.origin.label,
    maxDistance: raw.maxDistance ?? args.maxDistance,
  });
  await writeTextFile(outPath, markdown);
  console.log(`✅ Markdown: ${outPath} (${items.length} kosan)`);
}

async function runInspect(chromePath, args) {
  const browser = await openBrowser({ chromePath, headless: !args.headed });
  let page = null;
  try {
    page = await createPage(browser);
    const details = await readPlaceDetails(page, args.inspect);
    console.log(JSON.stringify(details, null, 2));
  } finally {
    await page?.close().catch(() => {});
    await browser.close();
  }
}

async function runSearchAndEnrich(chromePath, jsonPath, outPath, args) {
  const browser = await openBrowser({ chromePath, headless: !args.headed });
  let page = null;
  try {
    page = await createPage(browser);

    if (args.lookup) {
      const found = await geocodePlace(page, args.lookup);
      if (!found) {
        console.error("❌ Tempat tidak ditemukan.");
        return;
      }
      args.origin = { label: found.label, lat: found.lat, lng: found.lng };
      args.customOrigin = true;
      console.log(`• Origin : ${found.label} (${found.lat}, ${found.lng})`);
    }

    console.log(`• Acuan  : ${args.origin.label}`);
    console.log(`• Radius : ${args.maxDistance} m`);
    console.log(`• Query  : ${args.queries.join(", ")}`);

    let items = [];
    if (args.resume) {
      try {
        const checkpoint = await readCheckpointJson(jsonPath);
        items = checkpoint.items.map((item) => ({
          ...item,
          website: item.website === "authority" ? null : item.website,
        }));
        console.log(`• Resume : ${items.length} kosan dari ${jsonPath}`);
      } catch {
        console.log("• Resume : checkpoint tidak ada, mulai dari awal");
      }
    }

    if (items.length === 0) {
      items = await searchKos({
        page,
        origin: args.origin,
        queries: args.queries,
        zoom: args.zoom,
        maxDistance: args.maxDistance,
        includeNonKos: args.includeNonKos,
        bbox:
          args.bbox ??
          (args.customOrigin
            ? bboxAround(args.origin.lat, args.origin.lng, args.maxDistance)
            : DEFAULT_BBOX),
        onProgress: (p) => {
          if (!p.queryTotal) return;
          console.log(
            `  [${p.queryIndex}/${p.queryTotal}] ${p.message}${p.seen ? ` · unik: ${p.seen}` : ""}`,
          );
        },
      });
      await writeCheckpointJson(jsonPath, items, args);
    }

    // Close the Phase 1 tab before Phase 2 opens parallel tabs (saves RAM).
    await page.close().catch(() => {});
    page = null;

    if (args.refresh) {
      items = items.map((item) => ({ ...item, enriched: false, waChecked: false }));
    }

    await enrichItems({
      browser,
      items,
      limit: args.limit,
      concurrency: args.concurrency,
      onProgress: (p) => {
        if (p.phase !== PIPELINE_PHASE.ENRICH) return;
        process.stdout.write(
          `\r  detail ${String(p.done).padStart(3)}/${p.total} — ${String(
            p.message,
          )
            .slice(0, 38)
            .padEnd(38)} (kontak: ${p.found})`,
        );
        if (p.done === p.total) process.stdout.write("\n");
      },
    });

    const serialized = items
      .map(serializeItem)
      .sort((a, b) => a.distance - b.distance);

    const markdown = renderMarkdown(serialized, {
      origin: args.origin,
      originLabel: args.origin.label,
      maxDistance: args.maxDistance,
    });
    await writeTextFile(outPath, markdown);
    await writeCheckpointJson(jsonPath, serialized, args);

    if (args.debug) {
      console.log("\n— DEBUG (40 terdekat) —");
      serialized.slice(0, 40).forEach((item) => {
        console.log(
          `${String(Math.round(item.distance)).padStart(6)} m | ${item.rating ?? "-"}★ | ${item.name}`,
        );
      });
    }

    console.log(`\n✅ Markdown : ${outPath}`);
    console.log(`✅ Raw JSON : ${jsonPath}`);
    console.log(
      `   ${serialized.length} kosan · ${
        serialized.filter((i) => i.phone).length
      } telepon · ${serialized.filter((i) => i.whatsappLink).length} WhatsApp · ${
        serialized.filter((i) => i.rating).length
      } punya rating`,
    );
  } finally {
    await page?.close().catch(() => {});
    await browser.close();
  }
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    console.log(formatHelpText());
    return;
  }

  const outPath = path.resolve(
    args.out ?? path.join(process.cwd(), "out", "kos-list.md"),
  );
  const jsonPath = path.resolve(
    args.json ?? path.join(path.dirname(outPath), "kos-list.json"),
  );

  if (args.renderOnly) {
    await runRenderOnly(jsonPath, outPath, args);
    return;
  }

  const chromePath = await resolveChromePath(args.chromePath);
  console.log(`• Chrome : ${chromePath}`);

  if (args.inspect) {
    await runInspect(chromePath, args);
    return;
  }

  await runSearchAndEnrich(chromePath, jsonPath, outPath, args);
}

main().catch((error) => {
  console.error(`\n❌ Gagal: ${error.message}`);
  process.exit(1);
});
