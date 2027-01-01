import { access, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { temporaryDirectory } from "../helpers/temporary-directory.js";
import { memoryIo } from "../helpers/memory-io.js";

import manifest from "../../package.json" with { type: "json" };
import { runCli as runCliWithConfig } from "../../src/cli/run.js";

vi.mock("node:fs/promises", { spy: true });

async function runCli(
  args: readonly string[],
  io: Parameters<typeof runCliWithConfig>[1],
): Promise<number> {
  return runCliWithConfig([...args, "--no-config"], io);
}

describe("CLI execution", () => {
  it("writes explicit and automatic file output without diagnostics", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "日本語 input.md");
    const explicit = join(directory, "result.html");
    await writeFile(input, "# Hello", "utf8");

    const first = memoryIo();
    expect(await runCli([input, "--output", explicit], first.io)).toBe(0);
    expect(await readFile(explicit, "utf8")).toContain("<title>Hello</title>");
    expect(first.stdout()).toBe("");
    expect(first.stderr()).toBe("");

    const second = memoryIo();
    expect(await runCli([input], second.io)).toBe(0);
    expect(await readFile(join(directory, "日本語 input.html"), "utf8")).toContain(
      '<h1 id="Hello">Hello</h1>',
    );
    expect(second.stdout()).toBe("");
    expect(second.stderr()).toBe("");
  });

  it("reads multiple CSS files in order and applies title/lang", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "input.md");
    const firstCss = join(directory, "one.css");
    const secondCss = join(directory, "two.css");
    const output = join(directory, "result.html");
    await Promise.all([
      writeFile(input, "# Candidate", "utf8"),
      writeFile(firstCss, "h1 { color: green; }", "utf8"),
      writeFile(secondCss, "h1 { color: blue; }", "utf8"),
    ]);

    const result = memoryIo();
    expect(
      await runCli(
        [
          input,
          "--output",
          output,
          "--css",
          firstCss,
          "--css",
          secondCss,
          "--title",
          "Custom",
          "--lang",
          "ja",
        ],
        result.io,
      ),
    ).toBe(0);
    const html = await readFile(output, "utf8");
    expect(html).toContain("<title>Custom</title>");
    expect(html).toContain('<html lang="ja" data-md2html-theme="auto">');
    expect(html).toContain("h1 { color: green; }\nh1 { color: blue; }");
  });

  it("handles stdin to stdout and stdin to a file", async () => {
    const stdoutRun = memoryIo("# From stdin");
    expect(await runCli(["-", "--stdout"], stdoutRun.io)).toBe(0);
    expect(stdoutRun.stdout()).toContain("<title>From stdin</title>");
    expect(stdoutRun.stderr()).toBe("");

    const directory = await temporaryDirectory();
    const output = join(directory, "from-stdin.html");
    const fileRun = memoryIo("plain");
    expect(await runCli(["-", "--output", output], fileRun.io)).toBe(0);
    expect(await readFile(output, "utf8")).toContain("<title>Markdown Document</title>");
  });

  it("writes help/version, accepts non-Buffer stdin chunks, and maps invalid options to usage errors", async () => {
    const help = memoryIo();
    expect(await runCli(["--help"], help.io)).toBe(0);
    expect(help.stdout()).toContain("Usage: md2html");
    expect(help.stderr()).toBe("");

    const version = memoryIo();
    expect(await runCli(["--version"], version.io)).toBe(0);
    expect(version.stdout()).toBe(`${manifest.version}\n`);

    let html = "";
    let diagnostics = "";
    async function* textStdin(): AsyncGenerator<string> {
      yield "# Text chunk";
    }
    expect(
      await runCli(["-", "--stdout"], {
        stdin: textStdin(),
        stdout: {
          write: (value) => {
            html += value;
            return true;
          },
        },
        stderr: {
          write: (value) => {
            diagnostics += value;
            return true;
          },
        },
      }),
    ).toBe(0);
    expect(html).toContain("<title>Text chunk</title>");
    expect(diagnostics).toBe("");

    const directory = await temporaryDirectory();
    const input = join(directory, "input.md");
    await writeFile(input, "# Input", "utf8");
    const invalidLang = memoryIo();
    expect(await runCli([input, "--stdout", "--lang", "not valid"], invalidLang.io)).toBe(2);
    expect(invalidLang.stdout()).toBe("");
    expect(invalidLang.stderr()).toContain("lang option");
  });
  it("returns documented error codes and protects existing input, CSS, and output files", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "input.md");
    const css = join(directory, "input.css");
    const output = join(directory, "output.html");
    await Promise.all([
      writeFile(input, "# Original", "utf8"),
      writeFile(css, "p { color: black; }", "utf8"),
      writeFile(output, "OLD OUTPUT", "utf8"),
    ]);

    const existing = memoryIo();
    expect(await runCli([input, "--output", output], existing.io)).toBe(1);
    expect(existing.stdout()).toBe("");
    expect(existing.stderr()).toContain("Output file already exists");
    expect(await readFile(output, "utf8")).toBe("OLD OUTPUT");

    const inputAlias = memoryIo();
    expect(await runCli([input, "--output", input, "--force"], inputAlias.io)).toBe(2);
    expect(await readFile(input, "utf8")).toBe("# Original");

    const cssAlias = memoryIo();
    expect(await runCli([input, "--output", css, "--css", css, "--force"], cssAlias.io)).toBe(2);
    expect(await readFile(css, "utf8")).toBe("p { color: black; }");

    const force = memoryIo();
    expect(await runCli([input, "--output", output, "--force"], force.io)).toBe(0);
    expect(await readFile(output, "utf8")).toContain('<h1 id="Original">Original</h1>');
  });

  it("reports unavailable files, output parent failures, and invalid usage without mixing HTML into stdout", async () => {
    const directory = await temporaryDirectory();
    const missing = memoryIo();
    expect(await runCli([join(directory, "missing.md"), "--stdout"], missing.io)).toBe(1);
    expect(missing.stdout()).toBe("");
    expect(missing.stderr()).toContain("Cannot read input file");

    const input = join(directory, "input.md");
    await writeFile(input, "# Input", "utf8");
    const cssMissing = memoryIo();
    expect(
      await runCli([input, "--stdout", "--css", join(directory, "missing.css")], cssMissing.io),
    ).toBe(1);
    expect(cssMissing.stdout()).toBe("");
    expect(cssMissing.stderr()).toContain("Cannot read CSS file");

    const absentParent = memoryIo();
    expect(
      await runCli([input, "--output", join(directory, "missing", "result.html")], absentParent.io),
    ).toBe(1);
    expect(absentParent.stderr()).toContain("Cannot write output file");

    const usage = memoryIo();
    expect(await runCli(["-"], usage.io)).toBe(2);
    expect(usage.stdout()).toBe("");
    expect(usage.stderr()).toContain("hint: Run 'md2html --help'");
  });

  it("reports invalid input and CSS parents as read failures for file output", async () => {
    const directory = await temporaryDirectory();
    await writeFile(join(directory, "input.md"), "# Test");
    for (const [args, message] of [
      [["input.md/missing.md"], "Cannot read input file: input.md/missing.md"],
      [["input.md", "--css", "input.md/theme.css"], "Cannot read CSS file: input.md/theme.css"],
    ] as const) {
      const result = memoryIo();
      expect(
        await runCliWithConfig([...args, "--no-config", "-o", "out.html"], result.io, directory),
      ).toBe(1);
      expect(result.stderr()).toContain(message);
      expect(await readdir(directory)).toEqual(["input.md"]);
    }
  });

  it("rejects an invalid language without consuming stdin or opening CSS files", async () => {
    const result = memoryIo("# Unread");
    expect(
      await runCli(["-", "--stdout", "--lang", "not valid", "--css", "missing.css"], result.io),
    ).toBe(2);
    expect(result.stderr()).toContain("lang option");
    expect((await result.io.stdin.next()).done).toBe(false);
  });

  it("decodes UTF-8 across byte chunks from stdin", async () => {
    async function* stdin() {
      const bytes = new TextEncoder().encode("# 日本語 🌏");
      yield bytes.subarray(0, 3);
      yield bytes.subarray(3, -1);
      yield bytes.subarray(-1);
    }
    const result = memoryIo();
    expect(await runCli(["-", "--stdout"], { ...result.io, stdin: stdin() })).toBe(0);
    expect(result.stdout()).toContain("<title>日本語 🌏</title>");
  });

  it("reports a standard-input stream failure without writing HTML", async () => {
    const failingStdin: AsyncIterable<string> = {
      [Symbol.asyncIterator](): AsyncIterator<string> {
        return {
          next: async () => {
            throw new Error("stream unavailable");
          },
        };
      },
    };
    let stdout = "";
    let stderr = "";
    expect(
      await runCli(["-", "--stdout"], {
        stdin: failingStdin,
        stdout: {
          write: (value) => {
            stdout += value;
            return true;
          },
        },
        stderr: {
          write: (value) => {
            stderr += value;
            return true;
          },
        },
      }),
    ).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain("Cannot read standard input");
  });
});

describe("CLI index generation", () => {
  it.each(["input", "css", "config"])(
    "protects the %s from index writes before creating the article",
    async (kind) => {
      const directory = await temporaryDirectory();
      const path = join(directory, "index.html");
      const original = kind === "config" ? "{}" : "original";
      await writeFile(path, original);
      await writeFile(join(directory, "article.md"), "# Article");
      const args = kind === "input" ? ["index.html"] : ["article.md", `--${kind}`, "index.html"];
      const result = memoryIo();
      expect(
        await runCliWithConfig(
          [...args, "-o", "out.html", "--index", "--force"],
          result.io,
          directory,
        ),
      ).toBe(2);
      expect(await readFile(path, "utf8")).toBe(original);
      await expect(access(join(directory, "out.html"))).rejects.toMatchObject({ code: "ENOENT" });
    },
  );

  it.each(["out.html", "index.html"])(
    "protects CSS redirected to %s while waiting for stdin",
    async (name) => {
      const directory = await temporaryDirectory();
      const css = join(directory, "theme.css");
      const target = join(directory, name);
      await writeFile(css, "p {}");
      await writeFile(target, "p { color: red; }");
      async function* input() {
        await rm(css);
        await symlink(target, css);
        yield "# Article";
      }
      const result = memoryIo();
      const args = [
        "-",
        "--no-config",
        "--css",
        "theme.css",
        "-o",
        "out.html",
        "--index",
        "--force",
      ];
      expect(await runCliWithConfig(args, { ...result.io, stdin: input() }, directory)).toBe(2);
      expect(result.stderr()).toContain("CSS input file");
      expect(await readFile(css, "utf8")).toBe("p { color: red; }");
      expect(await readdir(directory)).toHaveLength(2);
    },
  );

  it("rechecks CSS after reading Markdown before writing either file", async () => {
    const directory = await temporaryDirectory();
    const css = join(directory, "theme.css");
    const index = join(directory, "index.html");
    await writeFile(css, "p {}");
    await writeFile(index, "original");
    await writeFile(join(directory, "input.md"), "# Article");
    vi.mocked(readFile).mockImplementationOnce(async () => {
      await rm(css);
      await symlink(index, css);
      return "# Article";
    });
    const result = memoryIo();
    const args = ["input.md", "--no-config", "--css", "theme.css", "--index"];
    expect(await runCliWithConfig(args, result.io, directory)).toBe(2);
    expect(result.stderr()).toContain("CSS input file");
    expect(await readFile(index, "utf8")).toBe("original");
    await expect(access(join(directory, "input.html"))).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("keeps the article if index.html becomes a directory while waiting for stdin", async () => {
    const directory = await temporaryDirectory();
    const article = join(directory, "out.html");
    await writeFile(article, "original");
    async function* input() {
      await mkdir(join(directory, "index.html"));
      yield "# New";
    }
    const result = memoryIo();
    const args = ["-", "--no-config", "-o", "out.html", "--index", "--force"];
    expect(await runCliWithConfig(args, { ...result.io, stdin: input() }, directory)).toBe(1);
    expect(await readFile(article, "utf8")).toBe("original");
  });

  it("resolves relative symlink/.. output paths before writing stdin and its index", async () => {
    const directory = await temporaryDirectory();
    const real = join(directory, "real");
    await mkdir(join(real, "child"), { recursive: true });
    await symlink(join(real, "child"), join(directory, "link"), "dir");
    await writeFile(join(directory, "index.html"), "protected");
    const result = memoryIo("# Test");
    expect(
      await runCliWithConfig(
        ["-", "--no-config", "-o", "link/../out.html", "--index"],
        result.io,
        directory,
      ),
    ).toBe(0);
    expect(await readFile(join(directory, "index.html"), "utf8")).toBe("protected");
    expect(await readFile(join(real, "index.html"), "utf8")).toContain('href="out.html"');
    expect(await readFile(join(real, "out.html"), "utf8")).toContain("<title>Test</title>");
  });

  it("creates the index beside the output and adds the back link to the converted HTML", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "report.md");
    await Promise.all([
      writeFile(input, "# Report", "utf8"),
      writeFile(join(directory, "manual.html"), "<html>hand written</html>", "utf8"),
    ]);

    const result = memoryIo();
    expect(await runCli([input, "--index", "--site-title", "資料一覧"], result.io)).toBe(0);

    const indexHtml = await readFile(join(directory, "index.html"), "utf8");
    expect(indexHtml).toContain("<h1>資料一覧</h1>");
    expect(indexHtml).toContain('<a href="manual.html">manual.html</a>');
    expect(indexHtml).toContain('<a href="report.html">report.html</a>');

    const outputHtml = await readFile(join(directory, "report.html"), "utf8");
    expect(outputHtml).toContain(
      '<nav class="md2html-index-back"><a href="index.html">目次へ戻る</a></nav>',
    );
    const manualHtml = await readFile(join(directory, "manual.html"), "utf8");
    expect(manualHtml).not.toContain("md2html-index-back");
  });

  it("overwrites an existing index and reflects later deletions", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "a.md");
    await Promise.all([
      writeFile(input, "# A", "utf8"),
      writeFile(join(directory, "index.html"), "outdated", "utf8"),
    ]);

    expect(await runCli([input, "--index"], memoryIo().io)).toBe(0);
    const first = await readFile(join(directory, "index.html"), "utf8");
    expect(first).toContain('<a href="a.html">a.html</a>');
    expect(first).not.toContain("outdated");

    await rm(join(directory, "a.html"));
    const secondInput = join(directory, "b.md");
    await writeFile(secondInput, "# B", "utf8");
    expect(await runCli([secondInput, "--index"], memoryIo().io)).toBe(0);
    const second = await readFile(join(directory, "index.html"), "utf8");
    expect(second).not.toContain('<a href="a.html">');
    expect(second).toContain('<a href="b.html">b.html</a>');
  });

  it("updates the --output folder index and leaves the input folder alone", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "report.md");
    const output = join(directory, "public", "report.html");
    await mkdir(join(directory, "public"), { recursive: true });
    await writeFile(input, "# Report", "utf8");

    expect(await runCli([input, "--output", output, "--index"], memoryIo().io)).toBe(0);
    await expect(readFile(join(directory, "index.html"), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });
    expect(await readFile(join(directory, "public", "index.html"), "utf8")).toContain(
      '<a href="report.html">report.html</a>',
    );
  });

  it("does not update the index when the conversion fails", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "a.md");
    const existing = join(directory, "b.html");
    await Promise.all([
      writeFile(input, "# A", "utf8"),
      writeFile(existing, "<html></html>", "utf8"),
    ]);
    expect(await runCli([input, "--index"], memoryIo().io)).toBe(0);
    const indexBefore = await readFile(join(directory, "index.html"), "utf8");

    const failing = memoryIo();
    expect(await runCli([join(directory, "missing.md"), "--index"], failing.io)).toBe(1);
    expect(await readFile(join(directory, "index.html"), "utf8")).toBe(indexBefore);
  });

  it("rejects an unlistable index output before consuming stdin or overwriting files", async () => {
    const directory = await temporaryDirectory();
    const output = join(directory, "article.htm");
    await writeFile(output, "original");
    const result = memoryIo("# New");
    expect(await runCli(["-", "-o", output, "--force", "--index"], result.io)).toBe(2);
    expect(result.stderr()).toContain(".html");
    expect((await result.io.stdin.next()).done).toBe(false);
    expect(await readFile(output, "utf8")).toBe("original");
    expect(await readdir(directory)).toEqual(["article.htm"]);
  });

  it("rejects --index with --stdout", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "a.md");
    await writeFile(input, "# A", "utf8");

    const result = memoryIo();
    expect(await runCli([input, "--stdout", "--index"], result.io)).toBe(2);
    expect(result.stderr()).toContain("--index cannot be used with --stdout");
    await expect(readFile(join(directory, "index.html"), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
  it("rejects an output that --index generation would overwrite", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "index.md");
    await writeFile(input, "# Index", "utf8");

    const result = memoryIo();
    expect(await runCli([input, "--index"], result.io)).toBe(2);
    expect(result.stderr()).toContain("--output cannot be index.html when --index is enabled");
    await expect(readFile(join(directory, "index.html"), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
});
