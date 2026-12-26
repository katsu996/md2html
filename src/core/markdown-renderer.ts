import { decodeHTMLStrict } from "entities/decode";
import { Lexer, Marked, Renderer, Tokenizer, type Links, type Token, type Tokens } from "marked";

import { createFootnoteExtension } from "./footnote.js";
import { definitionListExtension } from "./definition-list.js";
import { inlineDecorationExtension } from "./inline-decorations.js";
import { escapeHtmlAttribute, escapeHtmlText } from "../utils/escape.js";
import { isAllowedImageUrl, isAllowedLinkUrl } from "../utils/url.js";
import type { NormalizedConvertOptions } from "./types.js";

/**
 * Rendered Markdown fragment.
 *
 * Consumed by `convertMarkdown()` via {@link HtmlDocument.fromRenderedMarkdown}
 * to build the final {@link HtmlDocument}.
 */
export interface MarkdownRenderResult {
  bodyHtml: string;
  titleCandidate: string | undefined;
}

class MarkdownTokenizer extends Tokenizer {
  // Marked resets inLink after an image, even when still inside an outer link.
  override link(src: string) {
    const { inLink } = this.lexer.state;
    const token = super.link(src);
    this.lexer.state.inLink = inLink;
    return token;
  }

  override reflink(src: string, links: Links) {
    const { inLink } = this.lexer.state;
    const token = super.reflink(src, links);
    this.lexer.state.inLink = inLink;
    return token;
  }

  override br(src: string): Tokens.Br | undefined {
    if (!this.options.breaks || this.options.gfm) return super.br(src);
    const match = Lexer.rules.inline.breaks.br.exec(src);
    return match ? { type: "br", raw: match[0] } : undefined;
  }
}

function createHeadingIdGenerator() {
  const headingIds = new Set<string>();
  const nextSuffix = new Map<string, number>();
  return (tokens: Token[]) => {
    const text = plainTextFromTokens(tokens).trim().replace(/\s+/gu, "-") || "heading";
    const base = /^(?:md2html-|fn(?:ref)?-\d)/u.test(text) ? `heading-${text}` : text;
    let id = base;
    let suffix = nextSuffix.get(base) ?? 2;
    while (headingIds.has(id)) id = `${base}-${suffix++}`;
    nextSuffix.set(base, suffix);
    headingIds.add(id);
    return id;
  };
}

function titleAttribute(title: string | null | undefined): string {
  return title == null ? "" : ` title="${escapeHtmlAttribute(decodeHTMLStrict(title))}"`;
}

function createRenderer(rawHtml: NormalizedConvertOptions["rawHtml"]): Renderer {
  const renderer = new Renderer();
  const defaultTable = renderer.table;
  const defaultCode = renderer.code;
  const headingId = createHeadingIdGenerator();
  renderer.heading = function ({ depth, tokens }: Tokens.Heading): string {
    return `<h${depth} id="${escapeHtmlAttribute(headingId(tokens))}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
  };

  renderer.html = ({ text }: Tokens.HTML | Tokens.Tag): string =>
    rawHtml === "allow" ? text : escapeHtmlText(text);

  renderer.link = function ({ href, title, tokens }: Tokens.Link): string {
    const content = this.parser.parseInline(tokens);
    const url = decodeHTMLStrict(href);
    if (!isAllowedLinkUrl(url)) return content;
    return `<a href="${escapeHtmlAttribute(url)}"${titleAttribute(title)}>${content}</a>`;
  };

  renderer.image = ({ href, title, tokens }: Tokens.Image): string => {
    const url = decodeHTMLStrict(href);
    const alt = plainTextFromTokens(tokens);
    if (!isAllowedImageUrl(url)) return escapeHtmlText(alt);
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
    const languageClass = info.language === ""
      ? ""
      : ` class="language-${escapeHtmlAttribute(info.language)}"`;
    const codeText = `${escapeHtmlText(token.text.replace(/\n+$/u, ""))}\n`;
    return `<figure class="md2html-code-block"><figcaption>${escapeHtmlText(info.title)}</figcaption><pre><code${languageClass}>${codeText}</code></pre></figure>`;
  };

  renderer.checkbox = ({ checked }: Tokens.Checkbox): string =>
    `<input ${checked ? "checked " : ""}disabled type="checkbox">`;

  return renderer;
}

function extractTitleCandidate(tokens: Token[]): string | undefined {
  for (const token of tokens) {
    if (token.type !== "heading" || token.depth !== 1 || !token.tokens || /^[*_~]+$/u.test(token.text)) continue;
    const title = plainTextFromTokens(token.tokens).trim();
    if (title) return title;
  }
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
  parser.setOptions({ tokenizer: new MarkdownTokenizer() });
  const tokens = parser.lexer(markdown);
  footnote.finalizeTokens(tokens);
  const titleCandidate = extractTitleCandidate(tokens);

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

/** @internal Converts Marked inline tokens into a title candidate's plain text. */
export function plainTextFromTokens(tokens: readonly Token[]): string {
  return tokens
    .map((token) => {
      if (token.type === "br") {
        return " ";
      }
      if ("tokens" in token && Array.isArray(token.tokens)) {
        return plainTextFromTokens(token.tokens);
      }
      if ("text" in token && typeof token.text === "string") {
        return token.type === "text" ? decodeHTMLStrict(token.text) : token.text;
      }
      return "";
    })
    .join("");
}
