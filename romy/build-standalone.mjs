import { build } from "esbuild";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);

export async function buildStandalone(outDir = here) {
  const scratch = mkdtempSync(join(tmpdir(), "romy-standalone-"));
  const scratchBundle = join(scratch, "bundle.js");

  try {
    await build({
      bundle: true,
      define: { "process.env.NODE_ENV": '"production"' },
      entryPoints: [join(root, "main.jsx")],
      format: "iife",
      legalComments: "eof",
      minify: true,
      outfile: scratchBundle,
      platform: "browser",
    });

    const bundle = readFileSync(scratchBundle, "utf8");
    if (bundle.includes("</script>")) {
      throw new Error("Standalone bundle contains a closing script tag");
    }

    const html = [
      "<!doctype html>",
      '<html lang="en">',
      "<head>",
      '<meta charset="UTF-8"/>',
      '<meta name="viewport" content="width=device-width, initial-scale=1.0"/>',
      "<title>Romy - AI Ecosystem Map</title>",
      '<script src="https://cdn.tailwindcss.com"></script>',
      "<script>window.__ROMY_AUTOLOAD=true;</script>",
      "</head>",
      "<body>",
      '<div id="root"></div>',
      `<script>${bundle}</script>`,
      "</body>",
      "</html>",
      "",
    ].join("\n");

    writeFileSync(join(outDir, "bundle.js"), bundle);
    writeFileSync(join(outDir, "romy-ecosystem.html"), html);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await buildStandalone();
  console.log("wrote romy/bundle.js and romy/romy-ecosystem.html");
}
