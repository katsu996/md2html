import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Rolldown } from "tsdown";
import manifest from "../package.json" with { type: "json" };

// Keep the repository's devDependencies out of Node and TypeScript's lookup paths.
const cwd = mkdtempSync(join(tmpdir(), "md2html-package-"));
try {
  let tarball = process.argv[2];
  if (!tarball) {
    execFileSync("pnpm", ["pack", "--config.ignore-scripts=true", "--pack-destination", cwd]);
    tarball = join(
      cwd,
      readdirSync(cwd).find((file) => file.endsWith(".tgz")),
    );
  }
  const pkg = join(cwd, "node_modules", manifest.name);
  mkdirSync(pkg, { recursive: true });
  execFileSync("tar", ["-xzf", tarball, "--strip-components=1", "-C", pkg]);
  assert.deepEqual(readdirSync(pkg).sort(), ["LICENSE", "README.md", "dist", "package.json"]);
  const packed = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
  assert.deepEqual(packed.dependencies, { marked: manifest.dependencies.marked });
  // Copy the locked, dependency-free runtime package; a symlink would resolve back into the repo.
  cpSync(realpathSync("node_modules/marked"), join(cwd, "node_modules/marked"), {
    recursive: true,
  });
  writeFileSync(join(cwd, "package.json"), '{"private":true}');
  const cli = join(pkg, packed.bin.md2html);
  assert.match(readFileSync(cli, "utf8"), /^#!\/usr\/bin\/env node\r?\n/);
  const notice = readFileSync("node_modules/entities/LICENSE", "utf8").trim();
  for (const file of [
    cli,
    join(pkg, packed.exports["."].require.default),
    join(pkg, packed.exports["."].browser.default),
  ]) {
    assert.ok(readFileSync(file, "utf8").includes(notice), `Missing entities license: ${file}`);
  }
  assert.equal(
    execFileSync(process.execPath, [cli, "--version"], { cwd, encoding: "utf8" }).trim(),
    manifest.version,
  );

  // Close the reader before supplying Markdown so the real CLI encounters a broken pipe.
  const child = spawn(process.execPath, [cli, "-", "--stdout", "--no-config"], { cwd });
  let diagnostics = "";
  child.stderr.on("data", (chunk) => {
    diagnostics += chunk;
  });
  child.stdout.destroy();
  child.stdin.end("# Test");
  const [code] = await once(child, "close");
  assert.equal(code, 1);
  assert.equal(diagnostics, "");

  const esm = `import * as lib from "${manifest.name}";`;
  const check = `
    if (!lib.convertMdToHtml("# Test").toString().includes("<title>Test</title>")) throw Error();
    new lib.Md2HtmlError("INVALID_ARGUMENT", "test");
    if (!lib.convertMarkdownFile || !lib.generateIndex) throw Error();`;
  writeFileSync(
    join(cwd, "check.mts"),
    esm +
      check +
      `
    import cjs = require("${manifest.name}");
    if (Object.keys(lib).sort().join() !== Object.keys(cjs).sort().join()) throw Error("ESM and CJS exports differ");
    const document: cjs.HtmlDocument = lib.convertMdToHtml("# Mixed");
    if (!(document instanceof cjs.HtmlDocument) || lib.Md2HtmlError !== cjs.Md2HtmlError) {
      throw Error("ESM and CJS must share their public classes");
    }`,
  );
  writeFileSync(join(cwd, "check.cts"), `import lib = require("${manifest.name}");` + check);
  // TypeScript 7 exposes its manifest, but does not export the CLI subpath.
  const tsc = join(
    dirname(createRequire(import.meta.url).resolve("typescript/package.json")),
    "bin",
    "tsc",
  );
  for (const mode of ["node16", "nodenext"]) {
    execFileSync(
      process.execPath,
      [tsc, "--module", mode, "--target", "es2022", "--strict", "check.mts", "check.cts"],
      { cwd, stdio: "inherit" },
    );
  }
  for (const file of ["check.mjs", "check.cjs"]) execFileSync(process.execPath, [file], { cwd });

  writeFileSync(
    join(cwd, "browser.mts"),
    esm +
      `
    const doc: lib.HtmlDocument = lib.convertMdToHtml("# Test");
    console.log(doc.toString());
    // @ts-expect-error File conversion is only available in Node.js.
    lib.convertMarkdownFile;
    // @ts-expect-error Index generation is only available in Node.js.
    lib.generateIndex;`,
  );
  execFileSync(
    process.execPath,
    [
      tsc,
      "--module",
      "esnext",
      "--moduleResolution",
      "bundler",
      "--customConditions",
      "browser",
      "--target",
      "es2022",
      "--strict",
      "--noEmit",
      "browser.mts",
    ],
    { cwd, stdio: "inherit" },
  );

  writeFileSync(
    join(cwd, "browser.mjs"),
    esm + 'console.log(lib.convertMdToHtml("# Test").toString());',
  );
  const bundle = await Rolldown.rolldown({
    cwd,
    input: "browser.mjs",
    platform: "browser",
    onwarn(warning) {
      throw Error(warning.message);
    },
  });
  try {
    const { output } = await bundle.generate({ format: "esm" });
    assert.deepEqual(output[0].imports, []);
    assert.doesNotMatch(output[0].code, /node:/);
  } finally {
    await bundle.close();
  }
  process.stdout.write(
    `Verified ${manifest.name}@${manifest.version}: CLI, ESM, CJS, types, browser\n`,
  );
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
