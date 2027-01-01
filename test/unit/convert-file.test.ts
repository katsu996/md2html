import { access, link, mkdir, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { Md2HtmlError } from "../../src/core/conversion/errors.js";
import * as indexPage from "../../src/core/io/index-page.js";
import { convertMarkdownFile } from "../../src/core/io/convert-file.js";
import { temporaryDirectory } from "../helpers/temporary-directory.js";

vi.mock("node:fs/promises", { spy: true });

describe("convertMarkdownFile", () => {
  it("writes the default output beside the input with a .html extension", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "日本語 report.md");
    await writeFile(input, "# Report", "utf8");

    const result = await convertMarkdownFile(input);

    expect(result.outputPath).toBe(join(directory, "日本語 report.html"));
    expect(result.index).toBeUndefined();
    const html = await readFile(result.outputPath, "utf8");
    expect(html).toContain('<h1 id="Report">Report</h1>');
    expect(html).not.toContain('<nav class="md2html-index-back">');
  });

  it("keeps relative paths anchored to the original directory across awaits", async () => {
    const directory = await temporaryDirectory();
    const other = join(directory, "other");
    await mkdir(other);
    await writeFile(join(directory, "article.md"), "# Original");
    await writeFile(join(other, "article.md"), "# Other");
    await writeFile(join(other, "index.html"), "protected");
    const cwd = process.cwd();
    try {
      process.chdir(directory);
      const conversion = convertMarkdownFile("article.md", { index: true });
      process.chdir(other);
      const result = await conversion;
      expect(result.outputPath).toBe("article.html");
      expect(result.index?.indexPath).toBe("index.html");
    } finally {
      process.chdir(cwd);
    }
    expect(await readFile(join(other, "index.html"), "utf8")).toBe("protected");
    expect(await readFile(join(directory, "article.html"), "utf8")).toContain(
      "<title>Original</title>",
    );
    expect(await readFile(join(directory, "index.html"), "utf8")).toContain('href="article.html"');
  });

  it("writes and replaces a long but valid output name", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, `${"a".repeat(215)}.md`);
    await writeFile(input, "# Before");
    const { outputPath } = await convertMarkdownFile(input);
    await writeFile(input, "# After");
    await convertMarkdownFile(input, { force: true });
    expect(await readFile(outputPath, "utf8")).toContain("<title>After</title>");
    expect(await readdir(directory)).toHaveLength(2);
  });

  it("snapshots CSS before reading the file for both the article and the index", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "input.md");
    await writeFile(input, "# Title");
    const customCss = ["p { color: green; }"];
    const conversion = convertMarkdownFile(input, { customCss, index: true });
    customCss[0] = "p { color: red; }";
    const result = await conversion;
    for (const path of [result.outputPath, result.index!.indexPath]) {
      expect(await readFile(path, "utf8")).toContain("p { color: green; }");
    }
  });

  it("respects the output path and force rules", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "input.md");
    const output = join(directory, "existing.html");
    await Promise.all([writeFile(input, "# Input", "utf8"), writeFile(output, "previous", "utf8")]);

    await expect(convertMarkdownFile(input, { output })).rejects.toMatchObject({
      code: "FILE_WRITE_FAILED",
    });
    expect(await readFile(output, "utf8")).toBe("previous");

    const result = await convertMarkdownFile(input, { output, force: true });
    expect(result.outputPath).toBe(output);
    expect(await readFile(output, "utf8")).toContain('<h1 id="Input">Input</h1>');
  });

  it("rejects an output that refers to the same file as the input, even with force", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "input.md");
    await writeFile(input, "# Input", "utf8");
    const alias = join(directory, "alias.md");
    await symlink(input, alias);

    await expect(convertMarkdownFile(input, { output: input, force: true })).rejects.toMatchObject({
      code: "INVALID_OPTION",
    });
    await expect(convertMarkdownFile(input, { output: alias, force: true })).rejects.toMatchObject({
      code: "INVALID_OPTION",
    });
    expect(await readFile(input, "utf8")).toBe("# Input");
  });

  it("rejects an output that the index generation would overwrite", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "input.md");
    await writeFile(input, "# Input", "utf8");

    await expect(
      convertMarkdownFile(input, {
        output: join(directory, "index.html"),
        index: true,
      }),
    ).rejects.toMatchObject({ code: "INVALID_OPTION" });

    const indexInput = join(directory, "index.md");
    await writeFile(indexInput, "# Index", "utf8");
    await expect(convertMarkdownFile(indexInput, { index: true })).rejects.toMatchObject({
      code: "INVALID_OPTION",
    });

    await expect(readFile(join(directory, "index.html"), "utf8")).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("requires a listed extension only when generating the index", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "report.md");
    const output = join(directory, "article.htm");
    await writeFile(input, "# Report");
    await expect(convertMarkdownFile(input, { output, index: true })).rejects.toMatchObject({
      code: "INVALID_OPTION",
    });
    expect(await readdir(directory)).toEqual(["report.md"]);
    await convertMarkdownFile(input, { output });
    expect(await readFile(output, "utf8")).toContain("<title>Report</title>");
    const result = await convertMarkdownFile(input, {
      output: join(directory, "article.HTML"),
      index: true,
    });
    expect(result.index?.entries.map((entry) => entry.fileName)).toEqual(["article.HTML"]);
  });

  it("does not replace the article when index.html is a directory", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "article.md");
    const output = join(directory, "article.html");
    await writeFile(input, "# New");
    await writeFile(output, "original");
    await mkdir(join(directory, "index.html"));
    await expect(convertMarkdownFile(input, { index: true, force: true })).rejects.toMatchObject({
      code: "FILE_WRITE_FAILED",
      message: expect.stringContaining("index.html"),
    });
    expect(await readFile(output, "utf8")).toBe("original");
  });

  it("reports an already written article if the subsequent index update fails", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "article.md");
    await writeFile(input, "# New");
    const cause = new Error("readdir failed");
    const failure = new Md2HtmlError("INDEX_GENERATION_FAILED", "Cannot read folder", cause);
    const write = vi
      .spyOn(indexPage, "writeIndex")
      .mockRejectedValueOnce(failure)
      .mockRejectedValueOnce(cause);
    try {
      await expect(convertMarkdownFile(input, { index: true })).rejects.toMatchObject({
        code: failure.code,
        cause,
        message: expect.stringMatching(/article\.html.*Cannot read folder/),
      });
      expect(await readFile(join(directory, "article.html"), "utf8")).toContain(
        "<title>New</title>",
      );
      await expect(convertMarkdownFile(input, { index: true, force: true })).rejects.toMatchObject({
        code: "INDEX_GENERATION_FAILED",
        cause,
        message: expect.stringContaining("article.html"),
      });
    } finally {
      write.mockRestore();
    }
  });

  it("rechecks protected inputs when the article has been saved but the index is pending", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "article.md");
    const index = join(directory, "index.html");
    await writeFile(input, "# Title");
    const publish = vi.mocked(link).mockImplementationOnce(async (from, to) => {
      await link(from, to);
      await symlink(input, index);
    });
    try {
      await expect(convertMarkdownFile(input, { index: true })).rejects.toMatchObject({
        code: "INVALID_OPTION",
        message: expect.stringContaining("Article written"),
      });
      expect(await readFile(index, "utf8")).toBe("# Title");
    } finally {
      publish.mockReset();
    }
  });

  it("protects a Markdown symlink pointing to the index", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "article.md");
    await writeFile(join(directory, "index.html"), "# Original");
    await symlink("index.html", input);
    await expect(convertMarkdownFile(input, { index: true })).rejects.toMatchObject({
      code: "INVALID_OPTION",
    });
    expect(await readFile(input, "utf8")).toBe("# Original");
    expect(await readdir(directory)).toHaveLength(2);
  });

  it("respects filesystem case rules before writing a new INDEX.html", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "article.md");
    const output = join(directory, "INDEX.html");
    await writeFile(input, "# Article");
    const ignoresCase = await access(join(directory, "ARTICLE.md")).then(
      () => true,
      () => false,
    );
    const result = convertMarkdownFile(input, { output, index: true });
    if (ignoresCase) {
      await expect(result).rejects.toMatchObject({ code: "INVALID_OPTION" });
      expect(await readdir(directory)).toEqual(["article.md"]);
    } else {
      expect((await result).index?.entries[0]?.fileName).toBe("INDEX.html");
      expect(await readFile(output, "utf8")).toContain("<title>Article</title>");
    }
  });

  it("uses the same physical directory for article and index through a directory link", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "article.md");
    await writeFile(input, "# Article");
    await mkdir(join(directory, "real", "child"), { recursive: true });
    // Windows collapses .. before following a directory link; POSIX resolves it afterwards.
    const windows = process.platform === "win32";
    await symlink(join(directory, "real", windows ? "." : "child"), join(directory, "link"), "dir");
    await writeFile(join(directory, "index.html"), "original");
    const output = windows ? join(directory, "link", "a.html") : `${directory}/link/../a.html`;
    const result = await convertMarkdownFile(input, { output, index: true });
    expect(await readFile(join(directory, "index.html"), "utf8")).toBe("original");
    expect(await readFile(join(directory, "real", "index.html"), "utf8")).toContain(
      'href="a.html"',
    );
    expect(result.index?.entries[0]?.createdAt).toBeInstanceOf(Date);
  });

  it("lists both existing and newly generated articles", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "report.md");
    await writeFile(input, "# Report", "utf8");
    await writeFile(join(directory, "other.html"), "<html></html>", "utf8");

    const result = await convertMarkdownFile(input, { index: true, siteTitle: "資料一覧" });

    const html = await readFile(result.outputPath, "utf8");
    expect(html).toContain(
      '<nav class="md2html-index-back"><a href="index.html">目次へ戻る</a></nav>',
    );

    expect(result.index?.indexPath).toBe(join(directory, "index.html"));
    expect(result.index?.entries.map((entry) => entry.fileName)).toEqual([
      "other.html",
      "report.html",
    ]);
    const indexHtml = await readFile(join(directory, "index.html"), "utf8");
    expect(indexHtml).toContain("<h1>資料一覧</h1>");
    expect(indexHtml).not.toContain('<nav class="md2html-index-back">');
  });

  it("propagates lang, defaultCss, and customCss to the index page", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "report.md");
    await writeFile(input, "# Report", "utf8");

    await convertMarkdownFile(input, {
      index: true,
      lang: "ja",
      defaultCss: false,
      customCss: "body { color: red; }",
    });

    const indexHtml = await readFile(join(directory, "index.html"), "utf8");
    expect(indexHtml).toContain('<html lang="ja">');
    expect(indexHtml).not.toContain("md2html-default-css");
    expect(indexHtml).toContain("body { color: red; }");
  });

  it("fails on missing input without touching the index", async () => {
    const directory = await temporaryDirectory();
    await writeFile(join(directory, "first.md"), "# First", "utf8");
    await convertMarkdownFile(join(directory, "first.md"), { index: true });
    const indexBefore = await readFile(join(directory, "index.html"), "utf8");

    await expect(
      convertMarkdownFile(join(directory, "missing.md"), { index: true }),
    ).rejects.toMatchObject({
      code: "FILE_READ_FAILED",
    });
    expect(await readFile(join(directory, "index.html"), "utf8")).toBe(indexBefore);
  });

  it("validates arguments and option values", async () => {
    const directory = await temporaryDirectory();

    await expect(convertMarkdownFile("")).rejects.toMatchObject({ code: "INVALID_ARGUMENT" });
    await expect(convertMarkdownFile(42 as unknown as string)).rejects.toMatchObject({
      code: "INVALID_ARGUMENT",
    });
    await expect(
      convertMarkdownFile(join(directory, "a.md"), { force: "yes" as unknown as boolean }),
    ).rejects.toMatchObject({ code: "INVALID_OPTION" });
    await expect(
      convertMarkdownFile(join(directory, "a.md"), { output: 3 as unknown as string }),
    ).rejects.toMatchObject({ code: "INVALID_OPTION" });
    await expect(
      convertMarkdownFile(join(directory, "a.md"), "options" as unknown as object),
    ).rejects.toMatchObject({ code: "INVALID_OPTION" });
  });
});
