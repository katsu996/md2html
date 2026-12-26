import { resolve } from "node:path";

import { defaultOutputPath, fromDirectory, prepareOutput } from "../utils/paths.js";
import { Md2HtmlError } from "../core/conversion/errors.js";
import type { EffectiveCliRunArguments } from "./config.js";
import { CliUsageError } from "./errors.js";

type InputPlan =
  | { stdin: true; inputPath: undefined }
  | { stdin: false; inputPath: string };

type OutputPlan =
  | { stdout: true }
  | { stdout: false; outputPath: string; outputDisplayName: string };

export type PathPlan = InputPlan & OutputPlan & {
  inputDisplayName: string;
  cssPaths: string[];
  cssDisplayNames: string[];
};

/** Resolves CLI paths and rejects output aliases of protected input files. */
export async function resolvePathPlan(
  args: EffectiveCliRunArguments,
  workingDirectory = process.cwd()
): Promise<PathPlan> {
  if (args.output !== undefined && args.stdout) {
    throw new CliUsageError("--output and --stdout cannot be used together.");
  }
  if (args.index && args.stdout) {
    throw new CliUsageError("--index cannot be used with --stdout.");
  }

  const baseDirectory = resolve(workingDirectory);
  const input: InputPlan = args.input === "-"
    ? { stdin: true, inputPath: undefined }
    : { stdin: false, inputPath: fromDirectory(baseDirectory, args.input) };
  const cssPaths = args.css.map((path) => fromDirectory(args.cssBaseDirectory, path));
  const common = { ...input, inputDisplayName: args.input, cssPaths, cssDisplayNames: args.css };
  if (args.stdout) return { ...common, stdout: true };

  let output: string;
  if (args.output !== undefined) {
    output = fromDirectory(baseDirectory, args.output);
  } else if (input.stdin) {
    throw new CliUsageError("Standard input requires --stdout or --output.");
  } else {
    output = defaultOutputPath(input.inputPath);
  }

  const protectedPaths = input.stdin ? cssPaths : [input.inputPath, ...cssPaths];
  try {
    const outputPath = await prepareOutput(output, args.index, protectedPaths, args.configPath);
    return { ...common, stdout: false, outputPath, outputDisplayName: args.output ?? outputPath };
  } catch (error) {
    if (error instanceof Md2HtmlError && error.code === "INVALID_OPTION") throw new CliUsageError(error.message);
    throw error;
  }
}
