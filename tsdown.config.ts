import { readFileSync } from "node:fs";
import { defineConfig } from "tsdown";

// Include the BSD notice with the bundled HTML character-reference decoder.
const footer = { js: `/*! entities\n${readFileSync("node_modules/entities/LICENSE", "utf8")}*/` };

const deps = { neverBundle: ["marked"], onlyBundle: ["entities"] };

export default defineConfig([
  {
    entry: { index: "src/index.ts" },
    footer,
    outDir: "dist/lib",
    platform: "node",
    format: ["cjs"],
    // Share classes and private fields; TS node16 allows ESM → CJS, not the reverse.
    copy: ["src/esm/index.mjs", "src/esm/index.d.mts"],
    target: "es2022",
    fixedExtension: true,
    dts: true,
    deps,
    sourcemap: true,
    clean: true,
    minify: false,
    publint: { level: "error" },
    attw: { profile: "node16", level: "error" }
  },
  {
    entry: { index: "src/browser.ts" },
    footer,
    outDir: "dist/browser",
    platform: "browser",
    format: ["esm"],
    target: "es2022",
    fixedExtension: true,
    dts: true,
    deps,
    sourcemap: true
  },
  {
    entry: { md2html: "src/cli.ts" },
    footer,
    outDir: "dist/bin",
    platform: "node",
    format: ["esm"],
    target: "node22",
    fixedExtension: false,
    dts: false,
    deps,
    sourcemap: true,
    clean: false,
    minify: false
  }
]);
