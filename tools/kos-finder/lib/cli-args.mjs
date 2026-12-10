/**
 * Pure, unit-testable CLI argument parser and help text formatter for `find-kos.mjs`.
 */
import { DEFAULT_ORIGIN, DEFAULT_QUERIES, QUERY_PRESETS } from "./constants.mjs";

function requireValue(argv, index, flag) {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`Opsi ${flag} membutuhkan nilai.`);
  }
  return value;
}

function parseFiniteNumber(raw, flag) {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Nilai ${flag} harus berupa angka valid (diterima: "${raw}").`);
  }
  return parsed;
}

export function formatHelpText() {
  return `kos-finder — cari kosan via Google Maps (CLI)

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
`;
}

export function parseCliArgs(argv, { warn = console.warn } = {}) {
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
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const takeNext = () => {
      const val = requireValue(argv, i, arg);
      i += 1;
      return val;
    };

    switch (arg) {
      case "--origin": {
        const parts = takeNext().split(",").map(Number);
        if (parts.length !== 2 || !parts.every(Number.isFinite)) {
          throw new Error("Format --origin harus <lat,lng>.");
        }
        const [lat, lng] = parts;
        args.origin = { label: `Custom (${lat}, ${lng})`, lat, lng };
        args.customOrigin = true;
        break;
      }
      case "--lookup":
        args.lookup = takeNext();
        break;
      case "--max-distance":
        args.maxDistance = parseFiniteNumber(takeNext(), arg);
        break;
      case "--limit":
        args.limit = parseFiniteNumber(takeNext(), arg);
        break;
      case "--concurrency":
        args.concurrency = Math.max(1, parseFiniteNumber(takeNext(), arg));
        break;
      case "--zoom":
        args.zoom = parseFiniteNumber(takeNext(), arg);
        break;
      case "--queries":
        args.queries = takeNext()
          .split(",")
          .map((q) => q.trim())
          .filter(Boolean);
        break;
      case "--out":
        args.out = takeNext();
        break;
      case "--json":
        args.json = takeNext();
        break;
      case "--bbox": {
        const parts = takeNext().split(",").map(Number);
        if (parts.length !== 4 || !parts.every(Number.isFinite)) {
          throw new Error("Format --bbox harus <north,south,west,east>.");
        }
        const [north, south, west, east] = parts;
        args.bbox = { north, south, west, east };
        break;
      }
      case "--chrome":
        args.chromePath = takeNext();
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
        args.inspect = takeNext();
        break;
      case "--help":
      case "-h":
        args.help = true;
        break;
      default:
        warn(`Argumen tidak dikenal: ${arg}`);
    }
  }

  return args;
}
