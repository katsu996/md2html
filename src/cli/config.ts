import { readFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

import { Md2HtmlError } from "../core/conversion/errors.js";
import { isRecord, validateDocumentLang, validateOptionalBoolean, validateOptionalString } from "../core/normalize.js";
import { isNodeErrorWithCode } from "../utils/atomic-write.js";
import { fromDirectory } from "../utils/paths.js";
import type { CliRunArguments } from "./args.js";
import { CliOperationError, CliUsageError } from "./errors.js";

const CONFIG_FILE_NAMES = ["package.json", ".md2htmlrc", ".md2htmlrc.json", "md2html.config.json"] as const;
const CONFIG_KEYS = ["css", "title", "lang", "defaultCss", "allowHtml"] as const;

type NormalizedCliConfig = Pick<CliRunArguments, typeof CONFIG_KEYS[number]>;

interface LoadedCliConfig {
  value: NormalizedCliConfig;
  path: string;
  directory: string;
}

/** CLI values after project configuration; conversion defaults are applied in core. */
export interface EffectiveCliRunArguments extends Omit<CliRunArguments, "config" | "searchConfig" | "css"> {
  css: string[];
  cssBaseDirectory: string;
  configPath: string | undefined;
}

/** Loads optional project configuration and applies CLI-over-config precedence. */
export async function resolveCliConfiguration(
  args: CliRunArguments,
  workingDirectory: string
): Promise<EffectiveCliRunArguments> {
  const startDirectory = resolve(workingDirectory);
  const loaded = args.config !== undefined
    ? await loadConfigFile(fromDirectory(startDirectory, args.config), true)
    : args.searchConfig
      ? await searchForConfig(startDirectory)
      : undefined;
  const config = loaded?.value;
  const hasCliCss = args.css !== undefined;

  return {
    input: args.input,
    output: args.output,
    css: args.css ?? config?.css ?? [],
    cssBaseDirectory: hasCliCss ? startDirectory : loaded?.directory ?? startDirectory,
    title: args.title ?? config?.title,
    lang: args.lang ?? config?.lang,
    defaultCss: args.defaultCss ?? config?.defaultCss,
    allowHtml: args.allowHtml ?? config?.allowHtml,
    index: args.index,
    siteTitle: args.siteTitle,
    stdout: args.stdout,
    force: args.force,
    configPath: loaded?.path
  };
}

async function searchForConfig(startDirectory: string): Promise<LoadedCliConfig | undefined> {
  let directory = startDirectory;

  for (;;) {
    for (const name of CONFIG_FILE_NAMES) {
      const config = await loadConfigFile(join(directory, name), false);
      if (config) return config;
    }

    const parent = dirname(directory);
    if (parent === directory) {
      return undefined;
    }
    directory = parent;
  }
}

async function loadConfigFile(path: string, required: boolean): Promise<LoadedCliConfig | undefined> {
  let source: string;
  try {
    source = await readFile(path, "utf8");
  } catch (error) {
    if (!required && (isNodeErrorWithCode(error, "ENOENT") || isNodeErrorWithCode(error, "ENOTDIR"))) {
      return undefined;
    }
    throw new CliOperationError(`Cannot read configuration file: ${path}`, error);
  }

  let value = parseJson(source, path);
  if (basename(path) === "package.json") {
    if (!isRecord(value)) throw new CliUsageError(`package.json must contain a JSON object: ${path}`);
    if (!Object.hasOwn(value, "md2html")) {
      if (!required) return undefined;
      throw new CliUsageError(`No "md2html" configuration was found in: ${path}`);
    }
    value = value.md2html;
  }
  return { value: normalizeConfig(value, path), path, directory: dirname(path) };
}

function parseJson(source: string, path: string): unknown {
  try {
    return JSON.parse(source.replace(/^\uFEFF/, ""));
  } catch {
    throw new CliUsageError(`Invalid JSON in configuration file: ${path}`);
  }
}

function normalizeConfig(value: unknown, path: string): NormalizedCliConfig {
  if (!isRecord(value)) {
    throw new CliUsageError(`md2html configuration must be a JSON object: ${path}`);
  }

  for (const key of Object.keys(value)) {
    if (!CONFIG_KEYS.some((name) => name === key)) {
      throw new CliUsageError(`Unknown md2html configuration option "${key}" in: ${path}`);
    }
  }

  try {
    return {
      css: optionalCssPaths(value.css, path),
      title: validateOptionalString(value.title, '"title"'),
      lang: value.lang === undefined ? undefined : validateDocumentLang(value.lang, '"lang"'),
      defaultCss: validateOptionalBoolean(value.defaultCss, '"defaultCss"'),
      allowHtml: validateOptionalBoolean(value.allowHtml, '"allowHtml"')
    };
  } catch (error) {
    if (!(error instanceof Md2HtmlError)) throw error;
    throw new CliUsageError(`Invalid md2html configuration in ${path}: ${error.message}`);
  }
}

function optionalCssPaths(value: unknown, path: string): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  const paths = typeof value === "string" ? [value] : value;
  if (!Array.isArray(paths) || !paths.every((entry) => typeof entry === "string" && entry.length > 0)) {
    throw new CliUsageError(
      `md2html configuration option "css" must be a non-empty path or an array of paths: ${path}`
    );
  }
  return paths;
}
