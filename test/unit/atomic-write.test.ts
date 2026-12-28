import { open, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { atomicWriteOperations, writeFileAtomically } from "../../src/utils/atomic-write.js";
import { temporaryDirectory } from "../helpers/temporary-directory.js";

const content = "NEW OUTPUT";

describe("writeFileAtomically", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(["open", "writeFile", "close", "rename"] as const)(
    "preserves the existing target and cleans only its own temporary file on %s failure",
    async (step) => {
      const directory = await temporaryDirectory();
      const outputPath = join(directory, "output.html");
      await writeFile(outputPath, "OLD OUTPUT");
      await writeFile(join(directory, ".unrelated.md2html-tmp"), "other");
      const cause = new Error(`simulated ${step} failure`);
      if (step === "rename" || step === "open") {
        vi.spyOn(atomicWriteOperations, step).mockRejectedValueOnce(cause);
      } else {
        vi.spyOn(atomicWriteOperations, "open").mockImplementationOnce(async (...args) => {
          const handle = await open(...args);
          if (step === "writeFile") {
            vi.spyOn(handle, "writeFile").mockRejectedValueOnce(cause);
          } else {
            const close = handle.close.bind(handle);
            vi.spyOn(handle, "close").mockImplementationOnce(async () => {
              await close();
              throw cause;
            });
          }
          return handle;
        });
      }
      await expect(writeFileAtomically({ outputPath, content, force: true }))
        .rejects.toMatchObject({ code: "FILE_WRITE_FAILED", cause });
      expect(await readFile(outputPath, "utf8")).toBe("OLD OUTPUT");
      expect((await readdir(directory)).sort()).toEqual([".unrelated.md2html-tmp", "output.html"]);
    }
  );

  it("cleans its temporary file after a non-force link failure and reports access failures", async () => {
    const directory = await temporaryDirectory();
    const request = { outputPath: join(directory, "output.html"), content, force: false };
    vi.spyOn(atomicWriteOperations, "link").mockRejectedValueOnce(new Error("simulated link failure"));
    await expect(writeFileAtomically(request)).rejects.toThrow("Cannot write output file");
    expect(await readdir(directory)).toEqual([]);

    vi.spyOn(atomicWriteOperations, "access").mockRejectedValueOnce(Object.assign(new Error("denied"), { code: "EACCES" }));
    await expect(writeFileAtomically(request)).rejects.toThrow("Cannot access output file");
  });

  it("does not report publication failure when only temporary file cleanup fails", async () => {
    const directory = await temporaryDirectory();
    const outputPath = join(directory, "output.html");
    vi.spyOn(atomicWriteOperations, "unlink").mockRejectedValueOnce(new Error("simulated cleanup failure"));
    await writeFileAtomically({ outputPath, content, force: false });
    expect(await readFile(outputPath, "utf8")).toBe(content);
    expect((await readdir(directory)).filter((name) => name.endsWith(".md2html-tmp"))).toHaveLength(1);
  });
});
