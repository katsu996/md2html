import { readFile } from "node:fs/promises";
import { dirname } from "node:path";

import { writeFileAtomically } from "../../utils/atomic-write.js";
import { defaultOutputPath, inputBasenameWithoutExtension, prepareOutput } from "../../utils/paths.js";
import { convertMarkdown } from "../conversion/convert.js";
import { Md2HtmlError } from "../conversion/errors.js";
import { generateIndex, indexResultPath } from "./index-page.js";
import { validateOptionalBoolean, validateOptionalString } from "../normalize.js";
import type { ConvertMarkdownFileOptions, ConvertMarkdownFileResult, ConvertOptions, GenerateIndexResult } from "../types.js";

/** Converts a Markdown file and optionally regenerates its output folder's index. */
export async function convertMarkdownFile(
  inputPath: string,
  options: Readonly<ConvertMarkdownFileOptions> = {}
): Promise<ConvertMarkdownFileResult> {
  if (typeof inputPath !== "string" || inputPath.length === 0) {
    throw new Md2HtmlError("INVALID_ARGUMENT", "Input path must be a non-empty string.");
  }
  if (options === null || typeof options !== "object" || Array.isArray(options)) {
    throw new Md2HtmlError("INVALID_OPTION", "Conversion options must be an object.");
  }
  const outputPath = validateOptionalString(options.output, "output") ?? defaultOutputPath(inputPath);
  const force = validateOptionalBoolean(options.force, "force", false);
  const index = validateOptionalBoolean(options.index, "index", false);
  validateOptionalString(options.siteTitle, "siteTitle");
  const fileOptions = { ...options, force, index };
  let markdown: string;
  try {
    markdown = await readFile(inputPath, "utf8");
  } catch (error) {
    throw new Md2HtmlError("FILE_READ_FAILED", `Cannot read input file: ${inputPath}`, error);
  }
  const target = await prepareOutput(outputPath, index, [inputPath]);
  const result = await writeConvertedFile(markdown, inputPath, target, fileOptions, outputPath);
  if (result) result.indexPath = indexResultPath(dirname(outputPath), result.indexPath);
  return { outputPath, index: result };
}

export function renderInput(markdown: string, inputPath: string | undefined, options: ConvertOptions, index = false): string {
  const fallback = inputPath === undefined ? "Markdown Document" : inputBasenameWithoutExtension(inputPath);
  return convertMarkdown(markdown, options, fallback, index).toString();
}

/** Both CLI and file API supply the target validated by prepareOutput. */
export async function writeConvertedFile(
  markdown: string,
  inputPath: string | undefined,
  target: string,
  options: ConvertMarkdownFileOptions,
  displayName: string
): Promise<GenerateIndexResult | undefined> {
  await writeFileAtomically({
    outputPath: target,
    displayName,
    content: renderInput(markdown, inputPath, options, options.index),
    force: options.force ?? false,
    createError: (message, cause) => new Md2HtmlError("FILE_WRITE_FAILED", message, cause)
  });
  return options.index ? generateIndex(dirname(target), options) : undefined;
}
