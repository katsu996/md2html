import { decodeHTMLStrict } from "entities/decode";
import { Marked, Renderer, type Tokens } from "marked";

import { createHeadingIdGenerator, extractTitleCandidate, plainTextFromTokens } from "./heading.js";
import { MarkdownTokenizer } from "./tokenizer.js";
import { createFootnoteExtension } from "./footnote.js";
import { definitionListExtension } from "./definition-list.js";
import { inlineDecorationExtension } from "./inline-decorations.js";
import { escapeHtmlAttribute, escapeHtmlText } from "../../utils/escape.js";
import { allowedMarkdownUrl } from "../../utils/url.js";
import type { NormalizedConvertOptions, RawHtmlMode } from "../types.js";

/**
 * Rendered Markdown fragment.
 *
 * Consumed by `convertMarkdown()` via {@link HtmlDocument.fromDocumentState}
 * to build the final {@link HtmlDocument}.
 */
export interface MarkdownRenderResult {
  bodyHtml: string;
  titleCandidate: string | undefined;
}

function titleAttribute(title: string | null | undefined): string {
  return title == null ? "" : ` title="${escapeHtmlAttribute(decodeHTMLStrict(title))}"`;
}

function createRenderer(rawHtml: RawHtmlMode): Renderer {
  const renderer = new Renderer();
  const defaultTable = renderer.table;
  const defaultCode = renderer.code;
  const headingId = createHeadingIdGenerator(rawHtml);
  renderer.heading = function ({ depth, tokens }: Tokens.Heading): string {
    return `<h${depth} id="${escapeHtmlAttribute(headingId(tokens))}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
  };

  renderer.html = ({ text }: Tokens.HTML | Tokens.Tag): string =>
    rawHtml === "allow" ? text : escapeHtmlText(text);

  let insideAnchor = false;
  renderer.link = function ({ href, title, tokens }: Tokens.Link): string {
    const url = insideAnchor ? undefined : allowedMarkdownUrl(href, "link");
    if (url === undefined) return this.parser.parseInline(tokens);
    insideAnchor = true;
    try {
      const content = this.parser.parseInline(tokens);
      return `<a href="${escapeHtmlAttribute(url)}"${titleAttribute(title)}>${content}</a>`;
    } finally {
      insideAnchor = false;
    }
  };

  renderer.image = ({ href, title, tokens }: Tokens.Image): string => {
    const url = allowedMarkdownUrl(href, "image");
    const alt = plainTextFromTokens(tokens, rawHtml);
    if (url === undefined) return escapeHtmlText(alt);
    return `<img src="${escapeHtmlAttribute(url)}" alt="${escapeHtmlAttribute(alt)}"${titleAttribute(title)}>`;
  };

  renderer.table = function (token: Tokens.Table): string {
    return `<div class="md2html-table-wrap">${defaultTable.call(this, token)}</div>`;
  };

  renderer.code = function (token: Tokens.Code): string {
    const info = parseCodeInfo(token.lang);
    if (info === undefined) {
      return defaultCode.call(this, token);
    }
    const code = defaultCode.call(this, { ...token, lang: info.language });
    return `<figure class="md2html-code-block"><figcaption>${escapeHtmlText(info.title)}</figcaption>${code.trimEnd()}</figure>`;
  };

  renderer.checkbox = ({ checked }: Tokens.Checkbox): string =>
    `<input ${checked ? "checked " : ""}disabled type="checkbox">`;

  return renderer;
}

/** Renders one token stream and derives its first level-one heading title. */
export function renderMarkdown(
  markdown: string,
  options: Pick<NormalizedConvertOptions, "rawHtml" | "gfm" | "breaks">
): MarkdownRenderResult {
  const footnote = createFootnoteExtension();
  const parser = new Marked<string, string>({
    async: false,
    gfm: options.gfm,
    breaks: options.breaks,
    renderer: createRenderer(options.rawHtml),
    extensions: [...footnote.extensions, definitionListExtension, inlineDecorationExtension]
  });
  parser.setOptions({ tokenizer: new MarkdownTokenizer(options.rawHtml) });
  const tokens = parser.lexer(markdown);
  footnote.finalizeTokens(tokens);
  const titleCandidate = extractTitleCandidate(tokens, options.rawHtml);

  return {
    bodyHtml: parser.parser(tokens),
    titleCandidate
  };
}

/** @internal Splits a fenced code info string into a language and an optional `:title`. */
export function parseCodeInfo(lang: string | undefined): { language: string; title: string } | undefined {
  const match = /^(\S*?):([\s\S]*)$/u.exec(lang ?? "");
  if (match === null) {
    return undefined;
  }
  const title = (match[2] ?? "").trim();
  if (title === "") {
    return undefined;
  }
  return { language: match[1] ?? "", title };
}
