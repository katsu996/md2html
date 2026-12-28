import { resolve } from "node:path";

import { defaultOutputPath, fromDirectory, prepareOutput, type ProtectedInput } from "../utils/paths.js";
import type { EffectiveCliRunArguments } from "./config.js";
import { CliUsageError } from "./errors.js";

type InputPlan =
  | { stdin: true; inputPath: undefined }
  | { stdin: false; inputPath: string };

type OutputPlan =
  | { stdout: true }
  | { stdout: false; outputPath: string; outputDisplayName: string; protectedInputs: ProtectedInput[] };

export type PathPlan = InputPlan & OutputPlan & {
  inputDisplayName: string;
  cssFiles: { path: string; displayName: string }[];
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
  const cssFiles = args.css.map((displayName) => ({
    path: fromDirectory(args.cssBaseDirectory, displayName), displayName, kind: "CSS" as const
  }));
  const common = { ...input, inputDisplayName: args.input, cssFiles };
  if (args.stdout) return { ...common, stdout: true };

  let output: string;
  if (args.output !== undefined) {
    output = fromDirectory(baseDirectory, args.output);
  } else if (input.stdin) {
    throw new CliUsageError("Standard input requires --stdout or --output.");
  } else {
    output = defaultOutputPath(input.inputPath);
  }

  const protectedInputs: ProtectedInput[] = [];
  if (!input.stdin) protectedInputs.push({ path: input.inputPath, displayName: args.input, kind: "input" });
  protectedInputs.push(...cssFiles);
  if (args.configPath) protectedInputs.push({ path: args.configPath, kind: "configuration" });
  const outputPath = await prepareOutput(output, args.index, protectedInputs);
  return { ...common, stdout: false, outputPath, outputDisplayName: args.output ?? outputPath, protectedInputs };
}
