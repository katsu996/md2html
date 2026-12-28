import { readFile } from "node:fs/promises";
import { dirname } from "node:path";

import { writeFileAtomically } from "../../utils/atomic-write.js";
import { defaultOutputPath, fromDirectory, inputBasenameWithoutExtension, prepareOutput } from "../../utils/paths.js";
import { convertMarkdown } from "../conversion/convert.js";
import { Md2HtmlError } from "../conversion/errors.js";
import { writeIndex } from "./index-page.js";
import { normalizeFileOptions, normalizeMarkdown } from "../normalize.js";
import type { ConvertMarkdownFileOptions, ConvertMarkdownFileResult, NormalizedFileOptions, GenerateIndexResult } from "../types.js";

/** Converts a Markdown file and optionally regenerates its output folder's index. */
export async function convertMarkdownFile(
  inputPath: string,
  options: Readonly<ConvertMarkdownFileOptions> = {}
): Promise<ConvertMarkdownFileResult> {
  if (typeof inputPath !== "string" || inputPath.length === 0) {
    throw new Md2HtmlError("INVALID_ARGUMENT", "Input path must be a non-empty string.");
  }
  const fileOptions = normalizeFileOptions(options);
  const outputPath = fileOptions.output ?? defaultOutputPath(inputPath);
  // The caller may change the working directory while reading the input.
  const cwd = process.cwd();
  const input = fromDirectory(cwd, inputPath);
  const output = fromDirectory(cwd, outputPath);
  let markdown: string;
  try {
    markdown = await readFile(input, "utf8");
  } catch (error) {
    throw new Md2HtmlError("FILE_READ_FAILED", `Cannot read input file: ${inputPath}`, error);
  }
  const target = await prepareOutput(output, fileOptions.index, [{ path: input, kind: "input" }]);
  const index = await writeConvertedFile(markdown, inputPath, target, fileOptions, outputPath);
  return { outputPath, index };
}

export function renderInput(markdown: string, inputPath: string | undefined, options: NormalizedFileOptions): string {
  const fallback = inputPath === undefined ? "Markdown Document" : inputBasenameWithoutExtension(inputPath);
  return convertMarkdown(normalizeMarkdown(markdown), options, fallback, options.index).toString();
}

/** Both CLI and file API supply the target validated by prepareOutput. */
export async function writeConvertedFile(
  markdown: string,
  inputPath: string | undefined,
  target: string,
  options: NormalizedFileOptions,
  outputPath: string
): Promise<GenerateIndexResult | undefined> {
  await writeFileAtomically({
    outputPath: target,
    displayName: outputPath,
    content: renderInput(markdown, inputPath, options),
    force: options.force
  });
  if (!options.index) return undefined;
  try {
    return await writeIndex(dirname(target), options, dirname(outputPath));
  } catch (error) {
    const message = `Article written to ${outputPath}, but index update failed`;
    if (error instanceof Md2HtmlError) {
      throw new Md2HtmlError(error.code, `${message}: ${error.message}`, error.cause);
    }
    throw new Md2HtmlError("INDEX_GENERATION_FAILED", message, error);
  }
}
