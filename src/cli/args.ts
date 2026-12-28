import { parseArgs } from "node:util";

import manifest from "../../package.json" with { type: "json" };
import { CliUsageError } from "./errors.js";

export const VERSION = manifest.version;

export interface CliRunArguments {
  input: string;
  output: string | undefined;
  css: string[] | undefined;
  title: string | undefined;
  lang: string | undefined;
  defaultCss: boolean | undefined;
  allowHtml: boolean | undefined;
  index: boolean;
  siteTitle: string | undefined;
  stdout: boolean;
  force: boolean;
  config: string | undefined;
  searchConfig: boolean;
}

/**
 * Parsed CLI invocation.
 *
 * A `run` value flows into `resolveCliConfiguration()` and then into
 * `resolvePathPlan()` (see `./paths.js`), which resolves it to a `PathPlan`;
 * the two types share the input/output/stdout routing data.
 */
export type ParsedCliArguments =
  | { kind: "help" }
  | { kind: "version" }
  | { kind: "run"; value: CliRunArguments };

const OPTION_CONFIG = {
  output: { type: "string", short: "o" },
  css: { type: "string", multiple: true },
  title: { type: "string" },
  lang: { type: "string" },
  "default-css": { type: "boolean" },
  "no-default-css": { type: "boolean" },
  "allow-html": { type: "boolean" },
  "no-allow-html": { type: "boolean" },
  index: { type: "boolean" },
  "site-title": { type: "string" },
  config: { type: "string" },
  "no-config": { type: "boolean" },
  stdout: { type: "boolean" },
  force: { type: "boolean", short: "f" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" }
} as const;

function parseOptions(args: readonly string[]) {
  try {
    return parseArgs({
      args: [...args],
      options: OPTION_CONFIG,
      allowPositionals: true,
      strict: true
    });
  } catch (error) {
    throw new CliUsageError(errorMessage(error));
  }
}

export function parseCliArguments(args: readonly string[]): ParsedCliArguments {
  const parsed = parseOptions(args);
  if (parsed.values.help === true) {
    return { kind: "help" };
  }
  if (parsed.values.version === true) {
    return { kind: "version" };
  }
  if (parsed.positionals.length > 1) {
    throw new CliUsageError("Only one input Markdown file or '-' may be specified.");
  }

  const input = parsed.positionals[0];
  if (input === undefined) {
    throw new CliUsageError("An input Markdown file or '-' is required.");
  }

  const { config, output, stdout, index } = parsed.values;
  if (stdout && output !== undefined) {
    throw new CliUsageError("--output and --stdout cannot be used together.");
  }
  if (stdout && index) {
    throw new CliUsageError("--index cannot be used with --stdout.");
  }
  if (input === "-" && !stdout && output === undefined) {
    throw new CliUsageError("Standard input requires --stdout or --output.");
  }
  if (config !== undefined && parsed.values["no-config"] === true) {
    throw new CliUsageError("--config and --no-config cannot be used together.");
  }

  return {
    kind: "run",
    value: {
      input,
      output,
      css: parsed.values.css,
      title: parsed.values.title,
      lang: parsed.values.lang,
      defaultCss: booleanOverride(
        parsed.values["default-css"],
        parsed.values["no-default-css"],
        "--default-css",
        "--no-default-css"
      ),
      allowHtml: booleanOverride(
        parsed.values["allow-html"],
        parsed.values["no-allow-html"],
        "--allow-html",
        "--no-allow-html"
      ),
      stdout: stdout === true,
      index: index === true,
      siteTitle: parsed.values["site-title"],
      force: parsed.values.force === true,
      config,
      searchConfig: parsed.values["no-config"] !== true
    }
  };
}

export function helpText(): string {
  return `Usage: md2html <input.md | -> [options]

Convert one Markdown input into a complete self-contained HTML document.

Options:
  -o, --output <path>     Write HTML to this file.
      --css <path>        Add a UTF-8 CSS file after the default CSS (repeatable).
      --title <text>      Set the HTML document title.
      --lang <tag>        Set the document language tag.
      --default-css       Include the built-in stylesheet, overriding config.
      --no-default-css    Do not include the built-in article stylesheet.
      --allow-html        Allow raw Markdown HTML. Use only with trusted Markdown.
      --no-allow-html     Escape raw Markdown HTML, overriding config.
      --config <path>     Use this JSON configuration file.
      --no-config         Do not search for a configuration file.
      --stdout            Write HTML to standard output instead of a file.
      --index             Generate or update index.html in the output folder after conversion.
      --site-title <text> Set the index page title (default: 目次).
  -f, --force             Replace output; never an input, CSS, or active config file.
  -h, --help              Show this help message.
  -v, --version           Show the version.

Configuration is searched from the current directory upward. CLI options override
configuration. Input from '-' requires --stdout or --output. Without --output,
file input is written beside the input with a .html extension.`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Invalid command line arguments.";
}

function booleanOverride(
  enabled: boolean | undefined,
  disabled: boolean | undefined,
  enabledOption: string,
  disabledOption: string
): boolean | undefined {
  if (enabled === true && disabled === true) {
    throw new CliUsageError(`${enabledOption} and ${disabledOption} cannot be used together.`);
  }
  if (enabled === true) {
    return true;
  }
  if (disabled === true) {
    return false;
  }
  return undefined;
}
