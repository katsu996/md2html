import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { describe, expect, it } from "vitest";

import { convertMarkdownFile, generateIndex } from "../../src/index.js";
import { temporaryDirectory } from "../helpers/temporary-directory.js";

describe("platform path separators", () => {
  it("rejects a trailing slash even with force, without replacing the existing file", async () => {
    const directory = await temporaryDirectory();
    const input = join(directory, "article.md");
    const article = join(directory, "article.html");
    await writeFile(input, "# Test");
    await writeFile(article, "original");
    for (const suffix of new Set(["/", sep])) {
      await expect(
        convertMarkdownFile(input, { output: article + suffix, force: true }),
      ).rejects.toMatchObject({ code: "INVALID_OPTION" });
    }
    if (sep === "/") {
      await convertMarkdownFile(input, { output: `${article}\\` });
      expect(await readFile(`${article}\\`, "utf8")).toContain("<title>Test</title>");
    }
    expect(await readFile(article, "utf8")).toBe("original");
  });

  it("recognizes a forward-slash parent segment in a relative index folder", async () => {
    const directory = await temporaryDirectory();
    await mkdir(join(directory, "child"));
    const cwd = process.cwd();
    try {
      process.chdir(directory);
      const result = await generateIndex("child/..");
      expect(result.indexPath).toBe(join(await realpath(directory), "index.html"));
    } finally {
      process.chdir(cwd);
    }
  });
});
