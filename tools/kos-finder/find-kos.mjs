#!/usr/bin/env node
/**
 * kos-finder (CLI)
 * ------------------------------------------------------------------
 * Wrapper tipis di atas core logic di ./lib — logika yang sama dipakai
 * oleh webapp (src/app/api/kos/*).
 *
 *   node find-kos.mjs                       # cari di sekitar XL Smart Tower
 *   node find-kos.mjs --origin -6.2,106.8 --max-distance 3000
 *   node find-kos.mjs --lookup "Tebet Jakarta" --max-distance 3000
 *   node find-kos.mjs --resume              # lanjutkan dari checkpoint JSON
 *   node find-kos.mjs --render-only         # bikin ulang Markdown dari JSON
 *   node find-kos.mjs --inspect "<url>"     # bedah 1 tempat (debug)
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  DEFAULT_BBOX,
  DEFAULT_ORIGIN,
  DEFAULT_QUERIES,
  QUERY_PRESETS,
  bboxAround,
} from "./lib/constants.mjs";
import { renderMarkdown } from "./lib/markdown.mjs";
import {
  resolveChromePath,
  openBrowser,
  createPage,
  readPlaceDetails,
  geocodePlace,
} from "./lib/scraper.mjs";
import { searchKos, enrichItems, serializeItem } from "./lib/pipeline.mjs";

function parseArgs(argv) {
  const args = {
    origin: { ...DEFAULT_ORIGIN },
    customOrigin: false,
    maxDistance: 5000,
    limit: 10000,
    concurrency: 3,
    zoom: 15,
    queries: DEFAULT_QUERIES,
    out: null,
    json: null,
    headed: false,
    debug: false,
    includeNonKos: false,
    resume: false,
    refresh: false,
    renderOnly: false,
    inspect: null,
    lookup: null,
    chromePath: null,
    bbox: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[++i];
    switch (arg) {
      case "--origin": {
        const [lat, lng] = next().split(",").map(Number);
        args.origin = { label: `Custom (${lat}, ${lng})`, lat, lng };
        args.customOrigin = true;
        break;
      }
      case "--lookup":
        args.lookup = next();
        break;
      case "--max-distance":
        args.maxDistance = Number(next());
        break;
      case "--limit":
        args.limit = Number(next());
        break;
      case "--concurrency":
        args.concurrency = Math.max(1, Number(next()));
        break;
      case "--zoom":
        args.zoom = Number(next());
        break;
      case "--queries":
        args.queries = next()
          .split(",")
          .map((q) => q.trim())
          .filter(Boolean);
        break;
      case "--out":
        args.out = next();
        break;
      case "--json":
        args.json = next();
        break;
      case "--bbox": {
        const [north, south, west, east] = next().split(",").map(Number);
        args.bbox = { north, south, west, east };
        break;
      }
      case "--chrome":
        args.chromePath = next();
        break;
      case "--show":
        args.headed = true;
        break;
      case "--debug":
        args.debug = true;
        break;
      case "--include-non-kos":
        args.includeNonKos = true;
        break;
      case "--resume":
        args.resume = true;
        break;
      case "--refresh":
        args.refresh = true;
        break;
      case "--render-only":
        args.renderOnly = true;
        break;
      case "--inspect":
        args.inspect = next();
        break;
      case "--help":
      case "-h":
        printHelp();
        process.exit(0);
        break;
      default:
        console.warn(`Argumen tidak dikenal: ${arg}`);
    }
  }
  return args;
}

function printHelp() {
  console.log(`kos-finder — cari kosan via Google Maps (CLI)

Opsi:
  --origin <lat,lng>     Titik acuan manual (default XL Smart Tower)
  --lookup <nama>        Cari koordinat dari nama tempat, lalu jadikan origin
  --max-distance <m>     Radius maksimum (default 5000)
  --queries <a,b,c>      Kata kunci pencarian
  --limit <n>            Maksimum listing yang detailnya diambil
  --concurrency <n>      Tab Chrome paralel (default 3)
  --zoom <n>             Zoom peta Google Maps (default 15)
  --out <file.md>        Lokasi output Markdown
  --json <file.json>     Lokasi output JSON
  --bbox <n,s,w,e>       Batas wilayah (default: dari radius)
  --resume               Lanjutkan dari checkpoint JSON
  --refresh              Paksa ambil ulang semua detail
  --render-only          Render ulang Markdown dari JSON
  --inspect <url>        Bedah satu URL tempat
  --chrome <path>        Path binary Chrome/Chromium
  --show                 Tampilkan jendela Chrome
  -h, --help             Bantuan

Preset kata kunci: ${QUERY_PRESETS.join(", ")}
`);
}

async function writeJson(filePath, items, args) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(
    filePath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        origin: args.origin,
        maxDistance: args.maxDistance,
        queries: args.queries,
        items,
      },
      null,
      2,
    ),
    "utf8",
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const outPath = path.resolve(
    args.out ?? path.join(process.cwd(), "out", "kos-list.md"),
  );
  const jsonPath = path.resolve(
    args.json ?? path.join(path.dirname(outPath), "kos-list.json"),
  );

  // --- Mode render-only (tanpa browser) --------------------------------
  if (args.renderOnly) {
    const raw = JSON.parse(await fs.readFile(jsonPath, "utf8"));
    const items = Array.isArray(raw.items) ? raw.items : [];
    const markdown = renderMarkdown(items, {
      origin: raw.origin ?? args.origin,
      originLabel: raw.origin?.label ?? args.origin.label,
      maxDistance: raw.maxDistance ?? args.maxDistance,
    });
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, markdown, "utf8");
    console.log(`✅ Markdown: ${outPath} (${items.length} kosan)`);
    return;
  }

  const chromePath = await resolveChromePath(args.chromePath);
  console.log(`• Chrome : ${chromePath}`);

  // --- Mode inspect ----------------------------------------------------
  if (args.inspect) {
    const browser = await openBrowser({ chromePath, headless: !args.headed });
    try {
      const page = await createPage(browser);
      const details = await readPlaceDetails(page, args.inspect);
      console.log(JSON.stringify(details, null, 2));
    } finally {
      await browser.close();
    }
    return;
  }

  const browser = await openBrowser({ chromePath, headless: !args.headed });
  try {
    const page = await createPage(browser);

    // --- Mode lookup (tentukan origin dari nama tempat) ----------------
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

    // --- Fase 1: pencarian --------------------------------------------
    let items = [];
    if (args.resume) {
      try {
        const raw = JSON.parse(await fs.readFile(jsonPath, "utf8"));
        items = (raw.items ?? []).map((item) => ({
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
      await writeJson(jsonPath, items, args);
    }

    // --- Fase 2: detail ------------------------------------------------
    if (args.refresh) {
      items = items.map((item) => ({
        ...item,
        enriched: false,
        waChecked: false,
      }));
    }

    await enrichItems({
      browser,
      items,
      limit: args.limit,
      concurrency: args.concurrency,
      onProgress: (p) => {
        if (p.phase !== "enrich") return;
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
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, markdown, "utf8");
    await writeJson(jsonPath, serialized, args);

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
    await browser.close();
  }
}

main().catch((error) => {
  console.error(`\n❌ Gagal: ${error.message}`);
  process.exit(1);
});

