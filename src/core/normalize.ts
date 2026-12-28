import { Md2HtmlError } from "./conversion/errors.js";
import type {
  NormalizedFileOptions,
  NormalizedConvertOptions,
  NormalizedIndexPageOptions,
  RawHtmlMode
} from "./types.js";

const LEADING_MARKDOWN_NOISE = new Set(["\u200B", "\u200C", "\u200D", "\u200E", "\u200F", "\u2060", "\uFEFF"]);
const LANGUAGE_TAG = /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/;

export function normalizeMarkdown(markdown: unknown): string {
  if (typeof markdown !== "string") {
    throw new Md2HtmlError("INVALID_ARGUMENT", "Markdown input must be a string.");
  }

  let normalized = markdown;
  while (LEADING_MARKDOWN_NOISE.has(normalized[0] ?? "")) {
    normalized = normalized.slice(1);
  }
  return normalized;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionsRecord(options: unknown = {}, name = "Conversion"): Record<string, unknown> {
  if (!isRecord(options)) {
    throw new Md2HtmlError("INVALID_OPTION", `${name} options must be an object.`);
  }
  return options;
}

function normalizeDocumentOptions(input: Record<string, unknown>) {
  return {
    lang: input.lang === undefined ? "und" : validateDocumentLang(input.lang),
    defaultCss: validateOptionalBoolean(input.defaultCss, "defaultCss") ?? true,
    customCss: validateCustomCss(input.customCss)
  };
}

export function normalizeConvertOptions(options: unknown): NormalizedConvertOptions {
  const input = optionsRecord(options);
  return {
    title: validateOptionalString(input.title, "title"),
    ...normalizeDocumentOptions(input),
    rawHtml: validateRawHtml(input.rawHtml),
    gfm: validateOptionalBoolean(input.gfm, "gfm") ?? true,
    breaks: validateOptionalBoolean(input.breaks, "breaks") ?? false
  };
}

export function normalizeFileOptions(options: unknown): NormalizedFileOptions {
  const input = optionsRecord(options);
  return {
    output: validateOptionalString(input.output, "output"),
    force: validateOptionalBoolean(input.force, "force") ?? false,
    index: validateOptionalBoolean(input.index, "index") ?? false,
    siteTitle: validateOptionalString(input.siteTitle, "siteTitle"),
    ...normalizeConvertOptions(input)
  };
}

export function normalizeIndexPageOptions(options: unknown): NormalizedIndexPageOptions {
  const input = optionsRecord(options, "Index page");
  return {
    siteTitle: validateOptionalString(input.siteTitle, "siteTitle"),
    ...normalizeDocumentOptions(input)
  };
}

export function validateDocumentTitle(value: unknown): string {
  if (typeof value !== "string") {
    throw new Md2HtmlError("INVALID_ARGUMENT", "Title must be a string.");
  }
  return value;
}

export function validateDocumentCss(value: unknown): string {
  if (typeof value !== "string") {
    throw new Md2HtmlError("INVALID_ARGUMENT", "Custom CSS must be a string.");
  }
  return value;
}

export function validateDefaultCssEnabled(value: unknown): boolean {
  if (typeof value !== "boolean") {
    throw new Md2HtmlError("INVALID_ARGUMENT", "Default CSS setting must be a boolean.");
  }
  return value;
}

export function validateOptionalString(value: unknown, name: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new Md2HtmlError("INVALID_OPTION", `${name} option must be a string.`);
  }
  return value;
}

export function validateDocumentLang(value: unknown, name = "lang"): string {
  if (typeof value !== "string" || !LANGUAGE_TAG.test(value)) {
    throw new Md2HtmlError(
      "INVALID_OPTION",
      `${name} option must be a language tag containing only letters, numbers, and hyphens.`
    );
  }
  return value;
}

export function validateOptionalBoolean(value: unknown, name: string): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "boolean") {
    throw new Md2HtmlError("INVALID_OPTION", `${name} option must be a boolean.`);
  }
  return value;
}

function validateCustomCss(value: unknown): string[] {
  if (value === undefined) {
    return [];
  }
  if (typeof value === "string") {
    return [value];
  }
  // Copy first: Array.prototype.every skips holes in sparse arrays.
  const entries: unknown[] | undefined = Array.isArray(value) ? [...value] : undefined;
  if (!entries || !entries.every((entry) => typeof entry === "string")) {
    throw new Md2HtmlError(
      "INVALID_OPTION",
      "customCss option must be a string or an array of strings."
    );
  }
  return entries;
}

function validateRawHtml(value: unknown): RawHtmlMode {
  if (value === undefined) {
    return "escape";
  }
  if (value !== "escape" && value !== "allow") {
    throw new Md2HtmlError(
      "INVALID_OPTION",
      "rawHtml option must be either \"escape\" or \"allow\"."
    );
  }
  return value;
}
