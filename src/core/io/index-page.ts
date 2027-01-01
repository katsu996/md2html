import type { Dirent } from "node:fs";
import { readdir, realpath, stat } from "node:fs/promises";
import { join } from "node:path";

import {
  fromDirectory,
  HTML_EXTENSION,
  INDEX_FILE_NAME,
  isNonEmptyPath,
  pathSegments,
  prepareOutput,
  type ProtectedInput,
} from "../../utils/paths.js";
import { writeFileAtomically } from "../../utils/atomic-write.js";
import { buildIndexPageHtml } from "../index-template.js";
import { Md2HtmlError } from "../conversion/errors.js";
import { normalizeIndexPageOptions } from "../normalize.js";
import type {
  GenerateIndexResult,
  IndexPageEntry,
  IndexPageOptions,
  NormalizedIndexPageOptions,
} from "../types.js";

/**
 * Creates or updates the index page (index.html) for the given folder.
 * Lists the HTML files that currently exist directly inside the folder;
 * existing HTML files are never rewritten.
 */
export async function generateIndex(
  folderPath: string,
  options?: Readonly<IndexPageOptions>,
): Promise<GenerateIndexResult> {
  if (!isNonEmptyPath(folderPath)) {
    throw new Md2HtmlError("INVALID_ARGUMENT", "Folder path must be a non-empty string.");
  }

  const normalizedOptions = normalizeIndexPageOptions(options);
  const directory = await resolveFolder(folderPath);
  return writeIndex(directory, normalizedOptions, folderPath);
}

// Serialize the entire read-modify-write, not just the final rename, per resolved folder.
const updates = new Map<string, Promise<GenerateIndexResult>>();

export async function writeIndex(
  directory: string,
  normalizedOptions: NormalizedIndexPageOptions,
  folderPath: string,
  protectedInputs?: readonly ProtectedInput[],
): Promise<GenerateIndexResult> {
  async function publish() {
    const entries = await collectIndexEntries(directory);
    const html = buildIndexPageHtml(entries, normalizedOptions);
    const indexPath = join(directory, INDEX_FILE_NAME);
    if (protectedInputs) await prepareOutput(indexPath, false, protectedInputs);
    await writeFileAtomically({ outputPath: indexPath, content: html, force: true });
    return { indexPath: indexResultPath(folderPath, indexPath), entries };
  }

  const previous = updates.get(directory);
  const pending = previous ? previous.then(publish, publish) : publish();
  updates.set(directory, pending);
  try {
    return await pending;
  } finally {
    if (updates.get(directory) === pending) updates.delete(directory);
  }
}

function indexResultPath(folderPath: string, indexPath: string): string {
  return pathSegments(folderPath).includes("..") ? indexPath : join(folderPath, INDEX_FILE_NAME);
}

async function resolveFolder(path: string): Promise<string> {
  try {
    return await realpath(fromDirectory(process.cwd(), path));
  } catch (error) {
    throw new Md2HtmlError(
      "INDEX_GENERATION_FAILED",
      `Cannot read folder for index generation: ${path}`,
      error,
    );
  }
}

/**
 * Collects the HTML files that exist directly inside the folder, in ascending
 * file name order (UTF-16 code unit order). The index file itself is excluded.
 */
export async function collectIndexEntries(folderPath: string): Promise<IndexPageEntry[]> {
  let dirents: Dirent[];
  try {
    dirents = await readdir(folderPath, { withFileTypes: true });
  } catch (error) {
    throw new Md2HtmlError(
      "INDEX_GENERATION_FAILED",
      `Cannot read folder for index generation: ${folderPath}`,
      error,
    );
  }

  const indexPath = join(folderPath, INDEX_FILE_NAME);
  // An exact entry (including a symlink) is replaced by name, not by its referent.
  const indexRealPath = dirents.some((entry) => entry.name === INDEX_FILE_NAME)
    ? undefined
    : await resolveRealPath(indexPath);

  const fileNames: string[] = [];
  for (const dirent of dirents) {
    const fileName = dirent.name;
    if (!dirent.isFile() || !HTML_EXTENSION.test(fileName) || fileName === INDEX_FILE_NAME) {
      continue;
    }
    if (
      indexRealPath !== undefined &&
      fileName.toLowerCase() === INDEX_FILE_NAME &&
      (await resolveRealPath(join(folderPath, fileName))) === indexRealPath
    ) {
      continue;
    }
    fileNames.push(fileName);
  }

  // Bound pending stat requests while preserving filename order across batches.
  fileNames.sort();
  const entries: IndexPageEntry[] = [];
  const batchSize = 16;
  for (let i = 0; i < fileNames.length; i += batchSize) {
    const batch = fileNames.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map(async (fileName) => {
        const createdAt = await readCreationTime(join(folderPath, fileName));
        return {
          fileName,
          href: encodeURIComponent(fileName),
          createdAt,
          createdAtText: createdAt === undefined ? "" : formatLocalTimestamp(createdAt),
        };
      }),
    );
    entries.push(...results);
  }
  return entries;
}

async function readCreationTime(path: string): Promise<Date | undefined> {
  try {
    const stats = await stat(path);
    return stats.birthtimeMs > 0 ? stats.birthtime : stats.mtime;
  } catch {
    return undefined;
  }
}

function formatLocalTimestamp(date: Date): string {
  return `${pad(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function resolveRealPath(path: string): Promise<string | undefined> {
  try {
    return await realpath(path);
  } catch {
    return undefined;
  }
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
