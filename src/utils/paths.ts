import { randomUUID } from "node:crypto";
import { lstat, open, realpath, stat, unlink } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, sep } from "node:path";

import { Md2HtmlError } from "../core/conversion/errors.js";
import { isNodeErrorWithCode } from "./atomic-write.js";

export const INDEX_FILE_NAME = "index.html";
export const HTML_EXTENSION = /\.html$/iu;

export function isNonEmptyPath(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/** Inspect path components without collapsing symlink/.. or treating POSIX backslashes as separators. */
export function pathSegments(path: string): string[] {
  return path.split(sep === "\\" ? /[\\/]/u : "/");
}

/** Keep symlink/.. intact until the filesystem resolves the parent. */
export function fromDirectory(directory: string, path: string): string {
  return isAbsolute(path) ? path : `${directory}${sep}${path}`;
}

export function defaultOutputPath(inputPath: string): string {
  const extension = extname(inputPath);
  return extension.length === 0
    ? `${inputPath}.html`
    : `${inputPath.slice(0, -extension.length)}.html`;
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
    return (await fileIdentity(join(directory, name.toUpperCase()))) !== undefined;
  } finally {
    await unlink(probe);
  }
}

async function checkIndexDestination(directory: string, articleName: string): Promise<string> {
  if (
    articleName === INDEX_FILE_NAME ||
    (articleName.toLowerCase() === INDEX_FILE_NAME && (await ignoresCase(directory)))
  ) {
    throw new Md2HtmlError(
      "INVALID_OPTION",
      "--output cannot be index.html when --index is enabled; the index page would overwrite the converted HTML.",
    );
  }
  const path = join(directory, INDEX_FILE_NAME);
  // rename replaces a symlink itself, even if the link points to a directory.
  try {
    if ((await lstat(path)).isDirectory()) {
      throw new Md2HtmlError("FILE_WRITE_FAILED", `Index path is a directory: ${path}`);
    }
  } catch (error) {
    if (!isNodeErrorWithCode(error, "ENOENT")) throw error;
  }
  return path;
}

function outputFileName(output: string, index: boolean): string {
  const name = pathSegments(output).at(-1);
  if (!name || name === "." || name === "..") {
    throw new Md2HtmlError("INVALID_OPTION", "Output must be a file path.");
  }
  if (index && !HTML_EXTENSION.test(name)) {
    throw new Md2HtmlError(
      "INVALID_OPTION",
      "Output must have a .html extension when index generation is enabled.",
    );
  }
  return name;
}

async function resolveDestinations(output: string, index: boolean) {
  const name = outputFileName(output, index);
  try {
    const directory = await realpath(dirname(output));
    const target = join(directory, name);
    const destinations = [target];
    if (index) destinations.push(await checkIndexDestination(directory, name));
    const identities = new Set<string>();
    for (const path of destinations) {
      const id = await fileIdentity(path);
      if (id === undefined) continue;
      if (identities.has(id))
        throw new Md2HtmlError("INVALID_OPTION", "Output and index must be different files.");
      identities.add(id);
    }
    return { target, identities };
  } catch (error) {
    if (error instanceof Md2HtmlError) throw error;
    throw new Md2HtmlError("FILE_WRITE_FAILED", `Cannot write output file: ${output}`, error);
  }
}

export interface ProtectedInput {
  path: string;
  displayName?: string;
  kind: "input" | "CSS" | "configuration";
}

/** Resolve both write destinations and reject collisions before publishing either file. */
export async function prepareOutput(
  output: string,
  index: boolean,
  inputs: readonly ProtectedInput[],
): Promise<string> {
  const { target, identities } = await resolveDestinations(output, index);
  for (const { path, displayName, kind } of inputs) {
    let id: string | undefined;
    try {
      id = await fileIdentity(path);
    } catch (error) {
      throw new Md2HtmlError(
        "FILE_READ_FAILED",
        `Cannot read ${kind} file: ${displayName ?? path}`,
        error,
      );
    }
    if (id && identities.has(id)) {
      const protectedFile =
        kind === "configuration"
          ? "the active configuration file"
          : "the input Markdown or a CSS input file";
      throw new Md2HtmlError("INVALID_OPTION", `Output path must not be ${protectedFile}.`);
    }
  }
  return target;
}
