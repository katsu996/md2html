import { HtmlDocument } from "../html-document.js";
import { Md2HtmlError } from "./errors.js";
import { renderMarkdown } from "../markdown/renderer.js";
import { normalizeConvertOptions, normalizeMarkdown } from "../normalize.js";
import type { ConvertOptions, NormalizedConvertOptions } from "../types.js";

/** Converts Markdown into a mutable, complete HTML document. */
export function convertMdToHtml(markdown: string, options?: Readonly<ConvertOptions>): HtmlDocument {
  return convertMarkdown(normalizeMarkdown(markdown), normalizeConvertOptions(options), "Markdown Document");
}

/** @internal Shared conversion use-case used by the Node.js CLI and file conversion API. */
export function convertMarkdown(
  markdown: string,
  options: NormalizedConvertOptions,
  fallbackTitle: string,
  backLink = false
): HtmlDocument {
  try {
    const { bodyHtml, titleCandidate } = renderMarkdown(markdown, options);
    return HtmlDocument.fromDocumentState({
      lang: options.lang,
      defaultCss: options.defaultCss,
      customCss: options.customCss,
      bodyHtml,
      title: options.title ?? (titleCandidate || fallbackTitle),
      backLink
    });
  } catch (error) {
    if (error instanceof Md2HtmlError) {
      throw error;
    }
    throw new Md2HtmlError("MARKDOWN_PARSE_FAILED", "Markdown could not be converted.", error);
  }
}
