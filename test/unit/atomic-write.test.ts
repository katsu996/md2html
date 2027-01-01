import { link, open, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { writeFileAtomically } from "../../src/utils/atomic-write.js";
import { temporaryDirectory } from "../helpers/temporary-directory.js";

vi.mock("node:fs/promises", { spy: true });

const content = "NEW OUTPUT";

describe("writeFileAtomically", () => {
  afterEach(() => vi.resetAllMocks());

  it.each(["open", "writeFile", "close", "rename"] as const)(
    "preserves the existing target and cleans only its own temporary file on %s failure",
    async (step) => {
      const directory = await temporaryDirectory();
      const outputPath = join(directory, "output.html");
      await writeFile(outputPath, "OLD OUTPUT");
      await writeFile(join(directory, ".unrelated.md2html-tmp"), "other");
      const cause = new Error(`simulated ${step} failure`);
      if (step === "rename" || step === "open") {
        vi.mocked(step === "rename" ? rename : open).mockRejectedValueOnce(cause);
      } else {
        vi.mocked(open).mockImplementationOnce(async (...args) => {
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
      await expect(writeFileAtomically({ outputPath, content, force: true })).rejects.toMatchObject(
        { code: "FILE_WRITE_FAILED", cause },
      );
      expect(await readFile(outputPath, "utf8")).toBe("OLD OUTPUT");
      expect((await readdir(directory)).sort()).toEqual([".unrelated.md2html-tmp", "output.html"]);
    },
  );

  it("preserves an output created just before publication and reports the collision", async () => {
    const directory = await temporaryDirectory();
    const outputPath = join(directory, "output.html");
    vi.mocked(link).mockImplementationOnce(async (from, to) => {
      await writeFile(outputPath, "other writer");
      await link(from, to);
    });
    await expect(
      writeFileAtomically({ outputPath, content, force: false, displayName: "output.html" }),
    ).rejects.toMatchObject({
      code: "FILE_WRITE_FAILED",
      message: "Output file already exists: output.html",
      cause: { code: "EEXIST" },
    });
    expect(await readFile(outputPath, "utf8")).toBe("other writer");
    expect(await readdir(directory)).toEqual(["output.html"]);
  });

  it("cleans its temporary file after a non-force link failure", async () => {
    const directory = await temporaryDirectory();
    const request = { outputPath: join(directory, "output.html"), content, force: false };
    vi.mocked(link).mockRejectedValueOnce(new Error("simulated link failure"));
    await expect(writeFileAtomically(request)).rejects.toThrow("Cannot write output file");
    expect(await readdir(directory)).toEqual([]);
  });

  it("does not report publication failure when only temporary file cleanup fails", async () => {
    const directory = await temporaryDirectory();
    const outputPath = join(directory, "output.html");
    vi.mocked(unlink).mockRejectedValueOnce(new Error("simulated cleanup failure"));
    await writeFileAtomically({ outputPath, content, force: false });
    expect(await readFile(outputPath, "utf8")).toBe(content);
    expect((await readdir(directory)).filter((name) => name.endsWith(".md2html-tmp"))).toHaveLength(
      1,
    );
  });
});
