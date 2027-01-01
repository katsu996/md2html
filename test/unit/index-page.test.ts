import { access, mkdir, readFile, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { buildIndexPageHtml } from "../../src/core/index-template.js";
import { collectIndexEntries, generateIndex, writeIndex } from "../../src/core/io/index-page.js";
import { Md2HtmlError } from "../../src/core/conversion/errors.js";
import type { IndexPageEntry, NormalizedIndexPageOptions } from "../../src/core/types.js";
import { temporaryDirectory } from "../helpers/temporary-directory.js";

vi.mock("node:fs/promises", { spy: true });

const defaultIndexOptions: NormalizedIndexPageOptions = {
  siteTitle: undefined,
  lang: "und",
  defaultCss: false,
  customCss: [],
};

function entry(fileName: string, overrides: Partial<IndexPageEntry> = {}): IndexPageEntry {
  return {
    fileName,
    href: encodeURIComponent(fileName),
    createdAt: undefined,
    createdAtText: "",
    ...overrides,
  };
}

describe("index entry collection", () => {
  it("lists direct .html files in ascending file name order and excludes index.html", async () => {
    const directory = await temporaryDirectory();
    await mkdir(join(directory, "nested"), { recursive: true });
    await Promise.all([
      writeFile(join(directory, "b.html"), "<html></html>", "utf8"),
      writeFile(join(directory, "a.html"), "<html></html>", "utf8"),
      writeFile(join(directory, "index.html"), "<html></html>", "utf8"),
      writeFile(join(directory, "notes.txt"), "not html", "utf8"),
      writeFile(join(directory, "nested", "deep.html"), "<html></html>", "utf8"),
    ]);

    const entries = await collectIndexEntries(directory);
    expect(entries.map((candidate) => candidate.fileName)).toEqual(["a.html", "b.html"]);
  });

  it("matches the .html extension case-insensitively and keeps hidden files", async () => {
    const directory = await temporaryDirectory();
    await Promise.all([
      writeFile(join(directory, "UPPER.HTML"), "<html></html>", "utf8"),
      writeFile(join(directory, ".hidden.html"), "<html></html>", "utf8"),
    ]);

    const entries = await collectIndexEntries(directory);
    expect(entries.map((candidate) => candidate.fileName)).toEqual([".hidden.html", "UPPER.HTML"]);
  });

  it("excludes symlinks and percent-encodes Japanese, whitespace, and symbol file names", async () => {
    const directory = await temporaryDirectory();
    await writeFile(join(directory, "a.html"), "<html></html>", "utf8");
    await symlink(join(directory, "a.html"), join(directory, "link.html"));
    await writeFile(join(directory, "日本語 page#1.html"), "<html></html>", "utf8");

    const entries = await collectIndexEntries(directory);
    expect(entries.map((candidate) => candidate.fileName)).toEqual([
      "a.html",
      "日本語 page#1.html",
    ]);
    expect(entries[1]?.href).toBe(encodeURIComponent("日本語 page#1.html"));
  });

  it("keeps a differently cased INDEX.html on a case-sensitive filesystem", async () => {
    const directory = await temporaryDirectory();
    await Promise.all([
      writeFile(join(directory, "a.html"), "<html></html>", "utf8"),
      writeFile(join(directory, "INDEX.html"), "<html></html>", "utf8"),
    ]);

    const entries = await collectIndexEntries(directory);
    // On case-insensitive filesystems INDEX.html is index.html and is excluded from entries.
    const caseSensitive = await access(join(directory, "index.html")).then(
      () => false,
      () => true,
    );
    expect(entries.map((candidate) => candidate.fileName)).toEqual(
      caseSensitive ? ["INDEX.html", "a.html"] : ["a.html"],
    );
  });

  it("keeps sorted entries across batches even if one timestamp is unavailable", async () => {
    const directory = await temporaryDirectory();
    const names = Array.from({ length: 35 }, (_, i) => `page-${i}.html`);
    await Promise.all(names.map((name) => writeFile(join(directory, name), "")));
    vi.mocked(stat).mockRejectedValueOnce(new Error("unavailable"));
    const entries = await collectIndexEntries(directory);
    expect(entries.map(({ fileName }) => fileName)).toEqual(names.sort());
    expect(entries[0]?.createdAt).toBeUndefined();
    expect(entries.slice(1).every(({ createdAt }) => createdAt instanceof Date)).toBe(true);
  });

  it("formats creation timestamps", async () => {
    const directory = await temporaryDirectory();
    await writeFile(join(directory, "dated.html"), "<html></html>", "utf8");

    const entries = await collectIndexEntries(directory);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.createdAt).toBeInstanceOf(Date);
    expect(entries[0]?.createdAtText).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  });

  it("uses mtime when birthtime is unavailable and keeps entries when stat fails", async () => {
    const directory = await temporaryDirectory();
    const file = join(directory, "article.html");
    await writeFile(file, "article");
    const stats = await stat(file);
    stats.birthtimeMs = 0;
    stats.mtime = new Date(2020, 0, 1);
    vi.mocked(stat).mockResolvedValueOnce(stats).mockRejectedValueOnce(new Error("unavailable"));
    expect((await collectIndexEntries(directory))[0]?.createdAt).toEqual(stats.mtime);
    expect(await collectIndexEntries(directory)).toEqual([entry("article.html")]);
  });

  it("rejects a missing folder with INDEX_GENERATION_FAILED", async () => {
    const directory = await temporaryDirectory();
    await expect(collectIndexEntries(join(directory, "does-not-exist"))).rejects.toMatchObject({
      code: "INDEX_GENERATION_FAILED",
    });
  });
});

describe("index page HTML", () => {
  it("renders entries as file name links with local timestamps", () => {
    const createdAt = new Date(2026, 7, 14, 10, 30);
    const html = buildIndexPageHtml(
      [entry("a.html", { createdAt, createdAtText: "2026-08-14 10:30" }), entry("report.html")],
      defaultIndexOptions,
    );

    expect(html).toContain("<h1>目次</h1>");
    expect(html).toContain('<ul class="md2html-index">');
    expect(html).toContain('<a href="a.html">a.html</a>');
    expect(html).toContain('<time datetime="2026-08-14T10:30">2026-08-14 10:30</time>');
    expect(html).toContain('<li><a href="report.html">report.html</a></li>');
    expect(html).not.toContain('<nav class="md2html-index-back">');
    expect(html).not.toContain("md2html-theme-toggle");
  });

  it("escapes the site title, file names, and encoded hrefs", () => {
    const options: NormalizedIndexPageOptions = {
      siteTitle: "資料 <一覧>",
      lang: "ja",
      defaultCss: false,
      customCss: [],
    };
    const html = buildIndexPageHtml(
      [
        entry('a & b".html', {
          createdAtText: "2026-08-14 10:30",
          createdAt: new Date(2026, 7, 14, 10, 30),
        }),
      ],
      options,
    );

    expect(html).toContain("<h1>資料 &lt;一覧&gt;</h1>");
    expect(html).toContain("<title>資料 &lt;一覧&gt;</title>");
    expect(html).toContain('<html lang="ja">');
    expect(html).toContain('<a href="a%20%26%20b%22.html">a &amp; b".html</a>');
    expect(html).toContain('<time datetime="2026-08-14T10:30">');
  });

  it("shows the empty state and supports custom CSS", () => {
    const html = buildIndexPageHtml([], {
      siteTitle: undefined,
      lang: "und",
      defaultCss: false,
      customCss: ["p { color: red; }"],
    });

    expect(html).toContain('<p class="md2html-index-empty">HTMLファイルはありません。</p>');
    expect(html).not.toContain("md2html-default-css");
    expect(html).toContain("p { color: red; }");
  });
});

describe("generateIndex", () => {
  it("creates index.html listing existing HTML files and overwrites previous content", async () => {
    const directory = await temporaryDirectory();
    await Promise.all([
      writeFile(join(directory, "b.html"), "<html></html>", "utf8"),
      writeFile(join(directory, "a.html"), "<html></html>", "utf8"),
      writeFile(join(directory, "index.html"), "outdated", "utf8"),
    ]);

    const result = await generateIndex(directory, { siteTitle: "資料一覧" });

    expect(result.indexPath).toBe(join(directory, "index.html"));
    expect(result.entries.map((candidate) => candidate.fileName)).toEqual(["a.html", "b.html"]);

    const html = await readFile(join(directory, "index.html"), "utf8");
    expect(html).toContain("<h1>資料一覧</h1>");
    expect(html).not.toContain("outdated");
    expect(html).toContain('<a href="a.html">a.html</a>');
    expect(html).not.toContain('<a href="index.html">');
  });

  it("resolves directory links before listing and writing, without hiding the previous index symlink's target", async () => {
    const directory = await temporaryDirectory();
    const real = join(directory, "real");
    await mkdir(join(real, "child"), { recursive: true });
    const windows = process.platform === "win32";
    await symlink(windows ? real : join(real, "child"), join(directory, "link"), "dir");
    await writeFile(join(directory, "index.html"), "protected");
    await writeFile(join(real, "article.html"), "article");
    await symlink("article.html", join(real, "index.html"));
    const result = await generateIndex(windows ? join(directory, "link") : `${directory}/link/..`);
    expect(await readFile(join(directory, "index.html"), "utf8")).toBe("protected");
    expect(await readFile(result.indexPath, "utf8")).toContain('href="article.html"');
    expect(await readFile(join(real, "article.html"), "utf8")).toBe("article");
  });

  it("anchors the index folder before an asynchronous change of working directory", async () => {
    const directory = await temporaryDirectory();
    const other = join(directory, "other");
    await mkdir(other);
    await writeFile(join(other, "index.html"), "protected");
    const cwd = process.cwd();
    try {
      process.chdir(directory);
      const pending = generateIndex(".");
      process.chdir(other);
      expect((await pending).indexPath).toBe("index.html");
    } finally {
      process.chdir(cwd);
    }
    expect(await readFile(join(other, "index.html"), "utf8")).toBe("protected");
    expect(await readFile(join(directory, "index.html"), "utf8")).toContain("<title>目次</title>");
  });

  it.each([false, true])(
    "collects again after the preceding publication (failure: %s)",
    async (fail) => {
      const directory = await temporaryDirectory();
      const update = () => writeIndex(directory, defaultIndexOptions, directory);
      const publish = vi.mocked(rename).mockImplementationOnce(async (from, to) => {
        await writeFile(join(directory, "late.html"), "article");
        if (fail) throw new Error("busy");
        await rename(from, to);
      });
      try {
        const [first, second] = await Promise.allSettled([update(), update()]);
        expect(first.status).toBe(fail ? "rejected" : "fulfilled");
        expect(second).toMatchObject({
          status: "fulfilled",
          value: { entries: [{ fileName: "late.html" }] },
        });
        expect(await readFile(join(directory, "index.html"), "utf8")).toContain('href="late.html"');
      } finally {
        publish.mockReset();
      }
    },
  );

  it("reflects deletions on the next run", async () => {
    const directory = await temporaryDirectory();
    await writeFile(join(directory, "a.html"), "<html></html>", "utf8");
    await generateIndex(directory);
    await rm(join(directory, "a.html"));

    const result = await generateIndex(directory);
    expect(result.entries).toEqual([]);

    const html = await readFile(join(directory, "index.html"), "utf8");
    expect(html).toContain('<p class="md2html-index-empty">HTMLファイルはありません。</p>');
    expect(html).not.toContain('<a href="a.html">');
  });

  it("validates arguments and error codes", async () => {
    const directory = await temporaryDirectory();

    await expect(generateIndex("")).rejects.toMatchObject({ code: "INVALID_ARGUMENT" });
    await expect(generateIndex(42 as unknown as string)).rejects.toMatchObject({
      code: "INVALID_ARGUMENT",
    });
    await expect(generateIndex(join(directory, "missing"))).rejects.toBeInstanceOf(Md2HtmlError);
    await expect(generateIndex(directory, { lang: "en us" })).rejects.toMatchObject({
      code: "INVALID_OPTION",
    });
    await expect(
      generateIndex(directory, { siteTitle: 1 as unknown as string }),
    ).rejects.toMatchObject({
      code: "INVALID_OPTION",
    });
  });
});
