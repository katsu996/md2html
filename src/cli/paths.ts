import { resolve } from "node:path";

import { defaultOutputPath, fromDirectory, prepareOutput } from "../utils/paths.js";
import { Md2HtmlError } from "../core/conversion/errors.js";
import type { EffectiveCliRunArguments } from "./config.js";
import { CliUsageError } from "./errors.js";

/**
 * Resolved input/output routing for one CLI run.
 *
 * Derived from {@link EffectiveCliRunArguments} (which merges `CliRunArguments`
 * with the loaded config) by {@link resolvePathPlan}; the plan shares its
 * input/output/stdout data with the parsed CLI arguments.
 */
export interface PathPlan {
  inputPath: string | undefined;
  inputDisplayName: string;
  outputPath: string | undefined;
  outputDisplayName: string | undefined;
  cssPaths: string[];
  cssDisplayNames: string[];
  stdin: boolean;
  stdout: boolean;
}

/** Resolves CLI paths and rejects output aliases of protected input files. */
export async function resolvePathPlan(
  args: EffectiveCliRunArguments,
  workingDirectory = process.cwd()
): Promise<PathPlan> {
  if (args.output !== undefined && args.stdout) {
    throw new CliUsageError("--output and --stdout cannot be used together.");
  }

  const stdin = args.input === "-";
  if (stdin && args.output === undefined && !args.stdout) {
    throw new CliUsageError("Standard input requires --stdout or --output.");
  }

  const baseDirectory = resolve(workingDirectory);
  const inputPath = stdin ? undefined : fromDirectory(baseDirectory, args.input);
  let outputPath = determineOutputPath(args, inputPath, baseDirectory);
  const cssPaths = args.css.map((path) => fromDirectory(args.cssBaseDirectory, path));

  if (outputPath !== undefined) {
    const protectedPaths = [inputPath, ...cssPaths].filter(
      (path): path is string => path !== undefined
    );
    try {
      outputPath = await prepareOutput(outputPath, args.index, protectedPaths, args.configPath);
    } catch (error) {
      if (error instanceof Md2HtmlError && error.code === "INVALID_OPTION") throw new CliUsageError(error.message);
      throw error;
    }
  }

  return {
    inputPath,
    inputDisplayName: args.input,
    outputPath,
    outputDisplayName: args.output ?? (inputPath === undefined ? undefined : outputPath),
    cssPaths,
    cssDisplayNames: [...args.css],
    stdin,
    stdout: args.stdout
  };
}

function determineOutputPath(
  args: EffectiveCliRunArguments,
  inputPath: string | undefined,
  workingDirectory: string
): string | undefined {
  if (args.stdout) {
    return undefined;
  }
  if (args.output !== undefined) {
    return fromDirectory(workingDirectory, args.output);
  }
  if (inputPath === undefined) {
    return undefined;
  }
  return defaultOutputPath(inputPath);
}
