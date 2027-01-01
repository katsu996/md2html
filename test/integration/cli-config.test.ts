import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { runCli } from "../../src/cli/run.js";
import { DEFAULT_CSS } from "../../src/styles/default-css.js";
import { temporaryDirectory } from "../helpers/temporary-directory.js";
import { memoryIo } from "../helpers/memory-io.js";

describe("CLI configuration", () => {
  it("finds a package.json config in a parent and resolves CSS from that package", async () => {
    const root = await temporaryDirectory();
    const nested = join(root, "docs", "guide");
    await mkdir(nested, { recursive: true });
    await Promise.all([
      writeFile(
        join(root, "package.json"),
        JSON.stringify({
          md2html: {
            css: "styles/theme.css",
            title: "Configured title",
            lang: "ja",
            defaultCss: false,
            allowHtml: true,
          },
        }),
        "utf8",
      ),
      writeFile(
        join(root, "md2html.config.json"),
        JSON.stringify({ title: "Lower priority" }),
        "utf8",
      ),
      mkdir(join(root, "styles"), { recursive: true }),
      writeFile(join(nested, "input.md"), "# Candidate\n\n<span data-config>raw</span>", "utf8"),
    ]);
    await writeFile(join(root, "styles", "theme.css"), ".configured { color: teal; }", "utf8");

    const result = memoryIo();
    expect(await runCli(["input.md", "--stdout"], result.io, nested)).toBe(0);
    expect(result.stderr()).toBe("");
    expect(result.stdout()).toContain("<title>Configured title</title>");
    expect(result.stdout()).toContain('<html lang="ja">');
    expect(result.stdout()).toContain(".configured { color: teal; }");
    expect(result.stdout()).toContain("<span data-config>raw</span>");
    expect(result.stdout()).not.toContain(DEFAULT_CSS);
  });

  it("lets CLI rendering options replace config defaults and supports --no-config", async () => {
    const directory = await temporaryDirectory();
    await Promise.all([
      writeFile(
        join(directory, "md2html.config.json"),
        JSON.stringify({
          css: "configured.css",
          title: "Configured title",
          lang: "ja",
          defaultCss: false,
          allowHtml: true,
        }),
        "utf8",
      ),
      writeFile(join(directory, "configured.css"), ".configured { color: red; }", "utf8"),
      writeFile(join(directory, "override.css"), ".override { color: blue; }", "utf8"),
      writeFile(join(directory, "input.md"), "# Candidate\n\n<b>raw</b>", "utf8"),
    ]);

    const overridden = memoryIo();
    expect(
      await runCli(
        [
          "input.md",
          "--stdout",
          "--title",
          "CLI title",
          "--css",
          "override.css",
          "--default-css",
          "--no-allow-html",
        ],
        overridden.io,
        directory,
      ),
    ).toBe(0);
    expect(overridden.stdout()).toContain("<title>CLI title</title>");
    expect(overridden.stdout()).toContain('<html lang="ja" data-md2html-theme="auto">');
    expect(overridden.stdout()).toContain(".override { color: blue; }");
    expect(overridden.stdout()).not.toContain(".configured { color: red; }");
    expect(overridden.stdout()).toContain(DEFAULT_CSS);
    expect(overridden.stdout()).toContain("&lt;b&gt;raw&lt;/b&gt;");

    const disabled = memoryIo();
    expect(await runCli(["input.md", "--stdout", "--no-config"], disabled.io, directory)).toBe(0);
    expect(disabled.stdout()).toContain("<title>Candidate</title>");
    expect(disabled.stdout()).toContain('<html lang="und" data-md2html-theme="auto">');
    expect(disabled.stdout()).not.toContain(".configured { color: red; }");
  });

  it("loads an explicit JSON file and reports invalid or missing configuration", async () => {
    const directory = await temporaryDirectory();
    await Promise.all([
      writeFile(join(directory, "input.md"), "# Candidate", "utf8"),
      writeFile(join(directory, "custom.json"), JSON.stringify({ title: "Explicit" }), "utf8"),
      writeFile(join(directory, "invalid.json"), JSON.stringify({ unknown: true }), "utf8"),
    ]);

    const explicit = memoryIo();
    expect(
      await runCli(["input.md", "--stdout", "--config", "custom.json"], explicit.io, directory),
    ).toBe(0);
    expect(explicit.stdout()).toContain("<title>Explicit</title>");

    const invalid = memoryIo();
    expect(
      await runCli(["input.md", "--stdout", "--config", "invalid.json"], invalid.io, directory),
    ).toBe(2);
    expect(invalid.stdout()).toBe("");
    expect(invalid.stderr()).toContain("Unknown md2html configuration option");

    const missing = memoryIo();
    expect(
      await runCli(["input.md", "--stdout", "--config", "missing.json"], missing.io, directory),
    ).toBe(1);
    expect(missing.stdout()).toBe("");
    expect(missing.stderr()).toContain("Cannot read configuration file");
  });

  it.each(["--css", "--config", "--output"])(
    "rejects empty %s before reading stdin",
    async (option) => {
      const result = memoryIo("# Unread");
      const args = option === "--output" ? ["-"] : ["-", "--stdout", "--css", "first.css"];
      expect(await runCli([...args, `${option}=`], result.io)).toBe(2);
      expect(result.stderr()).toContain(option);
      expect((await result.io.stdin.next()).done).toBe(false);
    },
  );

  it("validates the output mode before reading a configuration file", async () => {
    const result = memoryIo();
    expect(await runCli(["-", "--stdout", "--index", "--config", "missing.json"], result.io)).toBe(
      2,
    );
    expect(result.stderr()).toContain("--index cannot be used with --stdout");
  });

  it("skips a package without settings and reads the first standalone config", async () => {
    const directory = await temporaryDirectory();
    await writeFile(join(directory, "package.json"), "{}");
    await writeFile(join(directory, ".md2htmlrc"), '\uFEFF{"title":"First"}');
    await writeFile(join(directory, ".md2htmlrc.json"), "invalid");
    const result = memoryIo("# Test");
    expect(await runCli(["-", "--stdout"], result.io, directory)).toBe(0);
    expect(result.stdout()).toContain("<title>First</title>");
  });

  it.each([
    ["{", "Invalid JSON"],
    ["[]", "JSON object"],
    ['{"css":[null]}', '"css"'],
    ['{"css":""}', '"css"'],
    ['{"title":42}', '"title"'],
    ['{"lang":"bad tag"}', '"lang"'],
    ['{"allowHtml":"false"}', '"allowHtml"'],
  ])("reports invalid config %s with its path", async (source, message) => {
    const directory = await temporaryDirectory();
    await writeFile(join(directory, ".md2htmlrc"), source);
    const result = memoryIo();
    expect(await runCli(["-", "--stdout"], result.io, directory)).toBe(2);
    expect(result.stderr()).toContain(message);
    expect(result.stderr()).toContain(".md2htmlrc");
    expect(result.stdout()).toBe("");
  });

  it("rejects an explicit package.json without an md2html property", async () => {
    const directory = await temporaryDirectory();
    await writeFile(join(directory, "package.json"), "{}", "utf8");

    const result = memoryIo();
    expect(await runCli(["-", "--stdout", "--config", "package.json"], result.io, directory)).toBe(
      2,
    );
    expect(result.stdout()).toBe("");
    expect(result.stderr()).toContain('No "md2html" configuration was found');
  });

  it("never overwrites the active configuration file", async () => {
    const directory = await temporaryDirectory();
    const config = join(directory, "md2html.config.json");
    const originalConfig = JSON.stringify({ title: "Protected" });
    await Promise.all([
      writeFile(join(directory, "input.md"), "# Candidate", "utf8"),
      writeFile(config, originalConfig, "utf8"),
    ]);

    const result = memoryIo();
    expect(
      await runCli(
        ["input.md", "--output", "md2html.config.json", "--force"],
        result.io,
        directory,
      ),
    ).toBe(2);
    expect(result.stderr()).toContain("must not be the active configuration file");
    expect(await readFile(config, "utf8")).toBe(originalConfig);
  });
});
