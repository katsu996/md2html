import { randomBytes } from "node:crypto";
import { link, open, rename, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";

import { Md2HtmlError } from "../core/conversion/errors.js";

export interface AtomicWriteRequest {
  outputPath: string;
  content: string;
  force: boolean;
  displayName?: string;
}

/** Writes content through a temporary file and an atomic rename/link step. */
export async function writeFileAtomically(request: AtomicWriteRequest): Promise<void> {
  const displayName = request.displayName ?? request.outputPath;

  const tempPath = join(
    dirname(request.outputPath),
    `.${randomBytes(12).toString("hex")}.md2html-tmp`,
  );

  let tempCreated = false;
  try {
    const handle = await open(tempPath, "wx", 0o600);
    tempCreated = true;
    try {
      await handle.writeFile(request.content, "utf8");
    } finally {
      await handle.close();
    }

    if (request.force) {
      await rename(tempPath, request.outputPath);
      tempCreated = false;
    } else {
      // A successful link publishes the file; cleanup cannot undo that success.
      await link(tempPath, request.outputPath);
    }
  } catch (error) {
    const message =
      tempCreated && !request.force && isNodeErrorWithCode(error, "EEXIST")
        ? "Output file already exists"
        : "Cannot write output file";
    throw new Md2HtmlError("FILE_WRITE_FAILED", `${message}: ${displayName}`, error);
  } finally {
    if (tempCreated) {
      await unlink(tempPath).catch(() => undefined);
    }
  }
}

export function isNodeErrorWithCode(error: unknown, code: string): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}
