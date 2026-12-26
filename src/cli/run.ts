import { readFile } from "node:fs/promises";
import {
  cwd as processCwd,
  stdin as processStdin,
  stderr as processStderr,
  stdout as processStdout
} from "node:process";

import { renderInput, writeConvertedFile } from "../core/io/convert-file.js";
import { Md2HtmlError } from "../core/conversion/errors.js";
import type { ConvertMarkdownFileOptions } from "../core/types.js";
import { resolveCliConfiguration } from "./config.js";
import { CliOperationError, CliUsageError } from "./errors.js";
import { resolvePathPlan } from "./paths.js";
import { helpText, parseCliArguments, VERSION } from "./args.js";

interface WritableOutput {
  write(chunk: string): boolean;
}

interface CliIo {
  stdin: AsyncIterable<unknown>;
  stdout: WritableOutput;
  stderr: WritableOutput;
}

const processIo: CliIo = {
  stdin: processStdin,
  stdout: processStdout,
  stderr: processStderr
};

/** Runs the CLI without calling process.exit, returning its documented exit code. */
export async function runCli(
  args: readonly string[],
  io: CliIo = processIo,
  workingDirectory = processCwd()
): Promise<number> {
  try {
    const parsed = parseCliArguments(args);
    if (parsed.kind === "help") {
      io.stdout.write(`${helpText()}\n`);
      return 0;
    }
    if (parsed.kind === "version") {
      io.stdout.write(`${VERSION}\n`);
      return 0;
    }

    const effective = await resolveCliConfiguration(parsed.value, workingDirectory);
    const plan = await resolvePathPlan(effective, workingDirectory);
    if (effective.index && plan.stdout) {
      throw new CliUsageError("--index cannot be used with --stdout.");
    }
    const markdown = plan.stdin
      ? await readUtf8FromStdin(io.stdin)
      : await readInputFile(plan.inputPath, plan.inputDisplayName);
    const customCss = await readCssFiles(plan.cssPaths, plan.cssDisplayNames);
    const options: ConvertMarkdownFileOptions = {
      ...(effective.title === undefined ? {} : { title: effective.title }),
      ...(effective.lang === undefined ? {} : { lang: effective.lang }),
      ...(effective.siteTitle === undefined ? {} : { siteTitle: effective.siteTitle }),
      defaultCss: effective.defaultCss,
      customCss,
      rawHtml: effective.allowHtml ? "allow" : "escape",
      force: effective.force,
      index: effective.index
    };

    if (plan.stdout) {
      io.stdout.write(renderInput(markdown, plan.inputPath, options));
      return 0;
    }
    if (plan.outputPath === undefined || plan.outputDisplayName === undefined) {
      throw new CliUsageError("An output destination could not be determined.");
    }
    await writeConvertedFile(markdown, plan.inputPath, plan.outputPath, options, plan.outputDisplayName);
    return 0;
  } catch (error) {
    const code = exitCodeForError(error);
    io.stderr.write(`md2html: error: ${errorMessage(error)}\n`);
    if (code === 2) {
      io.stderr.write("md2html: hint: Run 'md2html --help' for usage.\n");
    }
    return code;
  }
}

async function readInputFile(path: string | undefined, displayName: string): Promise<string> {
  if (path === undefined) {
    throw new CliOperationError("Input file path is unavailable.");
  }
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    throw new CliOperationError(`Cannot read input file: ${displayName}`, error);
  }
}

async function readCssFiles(paths: readonly string[], displayNames: readonly string[]): Promise<string[]> {
  const css: string[] = [];
  for (const [index, path] of paths.entries()) {
    const displayName = displayNames[index] ?? path;
    try {
      css.push(await readFile(path, "utf8"));
    } catch (error) {
      throw new CliOperationError(`Cannot read CSS file: ${displayName}`, error);
    }
  }
  return css;
}

async function readUtf8FromStdin(input: AsyncIterable<unknown>): Promise<string> {
  const chunks: Buffer[] = [];
  try {
    for await (const chunk of input) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    return Buffer.concat(chunks).toString("utf8");
  } catch (error) {
    throw new CliOperationError("Cannot read standard input.", error);
  }
}

function exitCodeForError(error: unknown): 1 | 2 {
  if (error instanceof CliUsageError || error instanceof Md2HtmlError && error.code === "INVALID_OPTION") {
    return 2;
  }
  return 1;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return "Unexpected failure.";
}
