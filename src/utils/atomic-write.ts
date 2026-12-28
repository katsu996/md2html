import { randomBytes } from "node:crypto";
import { access, link, open, rename, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";

import { Md2HtmlError } from "../core/conversion/errors.js";

export const atomicWriteOperations = { access, open, link, rename, unlink };

export interface AtomicWriteRequest {
  outputPath: string;
  content: string;
  force: boolean;
  displayName?: string;
}

/** Writes content through a temporary file and an atomic rename/link step. */
export async function writeFileAtomically(request: AtomicWriteRequest): Promise<void> {
  const displayName = request.displayName ?? request.outputPath;

  if (!request.force && await fileExists(request.outputPath)) {
    throw new Md2HtmlError("FILE_WRITE_FAILED", `Output file already exists: ${displayName}`);
  }

  const tempPath = join(dirname(request.outputPath), `.${randomBytes(12).toString("hex")}.md2html-tmp`);

  let tempCreated = false;
  try {
    const handle = await atomicWriteOperations.open(tempPath, "wx", 0o600);
    tempCreated = true;
    try {
      await handle.writeFile(request.content, "utf8");
    } finally {
      await handle.close();
    }

    if (request.force) {
      await atomicWriteOperations.rename(tempPath, request.outputPath);
      tempCreated = false;
    } else {
      // A successful link publishes the file; cleanup cannot undo that success.
      await atomicWriteOperations.link(tempPath, request.outputPath);
    }
  } catch (error) {
    throw new Md2HtmlError("FILE_WRITE_FAILED", `Cannot write output file: ${displayName}`, error);
  } finally {
    if (tempCreated) {
      await atomicWriteOperations.unlink(tempPath).catch(() => undefined);
    }
  }
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await atomicWriteOperations.access(path);
    return true;
  } catch (error) {
    if (isNodeErrorWithCode(error, "ENOENT")) {
      return false;
    }
    throw new Md2HtmlError("FILE_WRITE_FAILED", `Cannot access output file: ${path}`, error);
  }
}

export function isNodeErrorWithCode(error: unknown, code: string): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}
