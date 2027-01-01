import { resolve } from "node:path";

import type { FileDestination } from "../core/io/convert-file.js";
import {
  defaultOutputPath,
  fromDirectory,
  prepareOutput,
  type ProtectedInput,
} from "../utils/paths.js";
import type { EffectiveCliRunArguments } from "./config.js";

type InputPlan = { stdin: true; inputPath: undefined } | { stdin: false; inputPath: string };

type OutputPlan = { stdout: true } | ({ stdout: false } & FileDestination);

export type PathPlan = InputPlan &
  OutputPlan & {
    inputDisplayName: string;
    cssFiles: { path: string; displayName: string }[];
  };

/** Resolves CLI paths and rejects output aliases of protected input files. */
export async function resolvePathPlan(
  args: Pick<
    EffectiveCliRunArguments,
    "input" | "output" | "css" | "cssBaseDirectory" | "configPath" | "stdout" | "index"
  >,
  workingDirectory = process.cwd(),
): Promise<PathPlan> {
  const baseDirectory = resolve(workingDirectory);
  const input: InputPlan =
    args.input === "-"
      ? { stdin: true, inputPath: undefined }
      : { stdin: false, inputPath: fromDirectory(baseDirectory, args.input) };
  const cssFiles = args.css.map((displayName) => ({
    path: fromDirectory(args.cssBaseDirectory, displayName),
    displayName,
    kind: "CSS" as const,
  }));
  const common = { ...input, inputDisplayName: args.input, cssFiles };
  if (args.stdout) return { ...common, stdout: true };

  const output = fromDirectory(baseDirectory, args.output ?? defaultOutputPath(args.input));

  const protectedInputs: ProtectedInput[] = [];
  if (!input.stdin)
    protectedInputs.push({ path: input.inputPath, displayName: args.input, kind: "input" });
  protectedInputs.push(...cssFiles);
  if (args.configPath) protectedInputs.push({ path: args.configPath, kind: "configuration" });
  const outputPath = await prepareOutput(output, args.index, protectedInputs);
  return {
    ...common,
    stdout: false,
    outputPath,
    outputDisplayName: args.output ?? outputPath,
    protectedInputs,
  };
}
