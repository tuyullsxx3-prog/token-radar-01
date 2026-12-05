// Token Radar entrypoint — Node 22, standard library only, no network.
// Reads the sealed snapshot, builds the ranked board, writes the
// dashboard's data, copies the dashboard and screenshots, and writes the
// dossier with the kit's buildDossier. Deterministic: no clock, no
// randomness, no network — two runs write the same bytes.
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-board.ts";
import { buildBoard } from "./lib/model.ts";
import type { Snapshot } from "./lib/model.ts";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
}

function main(): void {
  const repoRoot = dirname(fileURLToPath(import.meta.url));
  const inputPath =
    arg("--input") ??
    (process.env.MAKEFUN_INPUT_DIR ? join(process.env.MAKEFUN_INPUT_DIR, "snapshot.json") : "/input/snapshot.json");
  const outDir = arg("--output") ?? process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  const snap = JSON.parse(readFileSync(inputPath, "utf8")) as Snapshot;
  const board = buildBoard(snap);

  mkdirSync(join(outDir, "dashboard"), { recursive: true });
  mkdirSync(join(outDir, "screenshots"), { recursive: true });

  // board.json: the ranked board plus the model, held-out tests and
  // integrity strip as extra top-level keys (the gate allows extra keys).
  const boardJson = {
    generated_from: "DefiLlama protocols snapshot, as of " + snap.as_of,
    as_of: snap.as_of,
    model: {
      formula: "implied_value = 10^(a + b*log10(tvl)) * (category_median_ratio / global_median_ratio)^0.25 * (1 + 0.25*clamp(change_7d,-20,20)/100)",
      a: board.model.a,
      b: board.model.b,
      global_median_mcap_tvl: board.model.globalRatio,
      fitted_on_launched_peers: board.model.nLaunched,
      residual_median_abs_log_error: board.model.residualMedianAbs,
      terms_tested: "log-log TVL (kept); category ratio, 7d growth (kept at quarter strength); age, chain count (tested held-out, dropped — they lost in every split)",
    },
    held_out_tests: board.heldOut,
    integrity: board.integrity,
    stats: board.stats,
    rows: board.rows,
  };
  writeFileSync(join(outDir, "board.json"), JSON.stringify(boardJson, null, 2) + "\n", "utf8");

  // data.js: the dashboard's data, beside the page (not inside
  // dashboard/, so it stays out of the dossier's 64 KB source text).
  const data = {
    meta: {
      title: "Token Radar — which pre-token protocol is worth farming next",
      as_of: snap.as_of,
      source: "DefiLlama protocols snapshot, as of " + snap.as_of,
      floor_usd: snap.floor_usd,
      stats: board.stats,
      model_formula: boardJson.model.formula,
      model_a: board.model.a,
      model_b: board.model.b,
      model_n: board.model.nLaunched,
      global_median_ratio: board.model.globalRatio,
      held_out_tests: board.heldOut,
      integrity: board.integrity,
      notes: [
        "Every protocol here records no token in the snapshot. That is the record, never proof it has none.",
        "Implied value is this entry's own claim from the snapshot's figures. It is not a prediction of whether or when a token launches.",
        "Token odds are descriptive: how often protocols in the same category record a launched token.",
      ],
    },
    rows: board.rows,
  };
  writeFileSync(join(outDir, "data.js"), "window.RADAR = " + JSON.stringify(data) + ";\n", "utf8");

  // Copy the dashboard and screenshots exactly as shipped.
  const dashSrc = join(repoRoot, "dashboard");
  const shotSrc = join(repoRoot, "screenshots");
  if (!existsSync(join(dashSrc, "index.html"))) throw new Error("dashboard/index.html missing");
  cpSync(dashSrc, join(outDir, "dashboard"), { recursive: true });
  if (existsSync(shotSrc)) cpSync(shotSrc, join(outDir, "screenshots"), { recursive: true });

  // The dossier, byte for byte as the kit's library writes it.
  const dossier = buildDossier(outDir, { text_max_bytes: 65536 });
  writeFileSync(join(outDir, "dossier.json"), dossier);
}

main();
