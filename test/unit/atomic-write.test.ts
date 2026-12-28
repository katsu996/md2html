import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { atomicWriteOperations, writeFileAtomically, type AtomicWriteOperations } from "../../src/utils/atomic-write.js";
import { temporaryDirectory } from "../helpers/temporary-directory.js";

function writeWith(outputPath: string, force: boolean, overrides: Partial<AtomicWriteOperations>) {
  return writeFileAtomically({
    outputPath, force, content: "NEW OUTPUT", operations: { ...atomicWriteOperations, ...overrides }
  });
}

describe("writeFileAtomically", () => {
  it("keeps an existing force target intact and cleans only its own temporary file on replacement failure", async () => {
    const directory = await temporaryDirectory();
    const output = join(directory, "output.html");
    await writeFile(output, "OLD OUTPUT");
    await writeFile(join(directory, ".unrelated.md2html-tmp"), "other");

    await expect(writeWith(output, true, {
      rename: async () => { throw new Error("simulated rename failure"); }
    })).rejects.toThrow("Cannot write output file");

    expect(await readFile(output, "utf8")).toBe("OLD OUTPUT");
    expect((await readdir(directory)).sort()).toEqual([".unrelated.md2html-tmp", "output.html"]);
  });

  it("cleans its temporary file after a non-force link failure and reports access failures", async () => {
    const directory = await temporaryDirectory();
    const output = join(directory, "output.html");
    await expect(writeWith(output, false, {
      link: async () => { throw new Error("simulated link failure"); }
    })).rejects.toThrow("Cannot write output file");
    expect(await readdir(directory)).toEqual([]);

    await expect(writeWith(output, false, {
      access: async () => { throw Object.assign(new Error("denied"), { code: "EACCES" }); }
    })).rejects.toThrow("Cannot access output file");
  });

  it("does not report publication failure when only temporary file cleanup fails", async () => {
    const directory = await temporaryDirectory();
    const output = join(directory, "output.html");
    await writeWith(output, false, {
      unlink: async () => { throw new Error("simulated cleanup failure"); }
    });
    expect(await readFile(output, "utf8")).toBe("NEW OUTPUT");
    expect((await readdir(directory)).filter((name) => name.endsWith(".md2html-tmp"))).toHaveLength(1);
  });
});
