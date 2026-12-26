import { randomUUID } from "node:crypto";
import { open, realpath, stat, unlink } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, sep } from "node:path";

import { Md2HtmlError } from "../core/conversion/errors.js";
import { isNodeErrorWithCode } from "./atomic-write.js";

export const INDEX_FILE_NAME = "index.html";

/** Keep symlink/.. intact until the filesystem resolves the parent. */
export function fromDirectory(directory: string, path: string): string {
  return isAbsolute(path) ? path : `${directory}${sep}${path}`;
}

export function defaultOutputPath(inputPath: string): string {
  const extension = extname(inputPath);
  return extension.length === 0 ? `${inputPath}.html` : `${inputPath.slice(0, -extension.length)}.html`;
}

export function inputBasenameWithoutExtension(inputPath: string): string {
  return basename(inputPath, extname(inputPath));
}

async function fileIdentity(path: string): Promise<string | undefined> {
  try {
    const { dev, ino } = await stat(path, { bigint: true });
    return `${dev}:${ino}`;
  } catch (error) {
    if (isNodeErrorWithCode(error, "ENOENT")) return undefined;
    throw error;
  }
}

/** Probe only ambiguous names, including when neither output exists yet. */
async function ignoresCase(directory: string): Promise<boolean> {
  const name = `.md2html-${randomUUID()}`;
  const probe = join(directory, name);
  const handle = await open(probe, "wx", 0o600);
  try {
    await handle.close();
    return await fileIdentity(join(directory, name.toUpperCase())) !== undefined;
  } finally {
    await unlink(probe);
  }
}

/** Resolve both write destinations and reject collisions before publishing either file. */
export async function prepareOutput(
  output: string,
  index: boolean,
  inputs: readonly string[],
  configPath?: string
): Promise<string> {
  try {
    const directory = await realpath(dirname(output));
    const name = basename(output);
    if (!name || name === "." || name === ".." || output.endsWith(sep)) {
      throw new Md2HtmlError("INVALID_OPTION", "Output must be a file path.");
    }
    const target = join(directory, name);
    const destinations = [target];
    if (index) {
      const indexPath = join(directory, INDEX_FILE_NAME);
      if (name === INDEX_FILE_NAME || (name.toLowerCase() === INDEX_FILE_NAME && await ignoresCase(directory))) {
        throw new Md2HtmlError("INVALID_OPTION", "--output cannot be index.html when --index is enabled; the index page would overwrite the converted HTML.");
      }
      destinations.push(indexPath);
    }
    const identities = new Set<string>();
    for (const path of destinations) {
      const id = await fileIdentity(path);
      if (id === undefined) continue;
      if (identities.has(id)) throw new Md2HtmlError("INVALID_OPTION", "Output and index must be different files.");
      identities.add(id);
    }
    for (const path of inputs) {
      const id = await fileIdentity(path);
      if (id && identities.has(id)) {
        throw new Md2HtmlError("INVALID_OPTION", "Output path must not be the input Markdown or a CSS input file.");
      }
    }
    const configId = configPath && await fileIdentity(configPath);
    if (configId && identities.has(configId)) {
      throw new Md2HtmlError("INVALID_OPTION", "Output path must not be the active configuration file.");
    }
    return target;
  } catch (error) {
    if (error instanceof Md2HtmlError) throw error;
    throw new Md2HtmlError("FILE_WRITE_FAILED", `Cannot write output file: ${output}`, error);
  }
}
