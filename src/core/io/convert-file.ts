import { readFile } from "node:fs/promises";
import { dirname } from "node:path";

import { writeFileAtomically } from "../../utils/atomic-write.js";
import {
  defaultOutputPath,
  fromDirectory,
  inputBasenameWithoutExtension,
  isNonEmptyPath,
  prepareOutput,
  type ProtectedInput,
} from "../../utils/paths.js";
import { convertMarkdown } from "../conversion/convert.js";
import { Md2HtmlError } from "../conversion/errors.js";
import { writeIndex } from "./index-page.js";
import { normalizeFileOptions, normalizeMarkdown } from "../normalize.js";
import type {
  ConvertMarkdownFileOptions,
  ConvertMarkdownFileResult,
  NormalizedFileOptions,
  GenerateIndexResult,
} from "../types.js";

/** Converts a Markdown file and optionally regenerates its output folder's index. */
export async function convertMarkdownFile(
  inputPath: string,
  options: Readonly<ConvertMarkdownFileOptions> = {},
): Promise<ConvertMarkdownFileResult> {
  if (!isNonEmptyPath(inputPath)) {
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
  const index = await writeConvertedFile(markdown, inputPath, fileOptions, {
    outputPath: output,
    outputDisplayName: outputPath,
    protectedInputs: [{ path: input, kind: "input" }],
  });
  return { outputPath, index };
}

export function renderInput(
  markdown: string,
  inputPath: string | undefined,
  options: NormalizedFileOptions,
): string {
  const fallback =
    inputPath === undefined ? "Markdown Document" : inputBasenameWithoutExtension(inputPath);
  return convertMarkdown(normalizeMarkdown(markdown), options, fallback, options.index).toString();
}

export interface FileDestination {
  outputPath: string;
  outputDisplayName: string;
  protectedInputs: readonly ProtectedInput[];
}

export async function writeConvertedFile(
  markdown: string,
  inputPath: string | undefined,
  options: NormalizedFileOptions,
  { outputPath, outputDisplayName, protectedInputs }: FileDestination,
): Promise<GenerateIndexResult | undefined> {
  const content = renderInput(markdown, inputPath, options);
  // Input aliases may have changed since CLI preflight while reading Markdown or CSS.
  const target = await prepareOutput(outputPath, options.index, protectedInputs);
  await writeFileAtomically({
    outputPath: target,
    displayName: outputDisplayName,
    content,
    force: options.force,
  });
  if (!options.index) return undefined;
  try {
    return await writeIndex(dirname(target), options, dirname(outputDisplayName), protectedInputs);
  } catch (error) {
    const message = `Article written to ${outputDisplayName}, but index update failed`;
    if (error instanceof Md2HtmlError) {
      throw new Md2HtmlError(error.code, `${message}: ${error.message}`, error.cause);
    }
    throw new Md2HtmlError("INDEX_GENERATION_FAILED", message, error);
  }
}
