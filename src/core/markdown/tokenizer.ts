import { Lexer, Tokenizer, type Links, type Tokens } from "marked";

import type { RawHtmlMode } from "../types.js";
import { decorationDelimiters } from "./inline-decorations.js";

// Stop at Marked's own boundaries instead of rescanning the rest of a paragraph per token.
const delimiters = decorationDelimiters.map((delimiter) => delimiter.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
const boundary = new RegExp([/([\\<![`*_])|\n/u.source, ...delimiters].join("|"), "u");
const gfmBoundary = new RegExp(`${boundary.source}|((?:https?|ftp)://|www\\.|@)`, "iu");

function inlineTextPrefix(src: string, gfm: boolean, breaks: boolean): string {
  const next = (gfm ? gfmBoundary : boundary).exec(src.slice(1));
  if (!next || next[1]) return src;
  let end = next.index + 1;
  // Marked needs the entire local part for addresses such as dev++alerts@example.org.
  if (gfm && (next[0] === "++" || next[0].toLowerCase() === "www.") && Lexer.rules.inline.gfm.url.test(src.slice(end))) {
    return src;
  }
  if (next[2]) return src.slice(0, end + next[0].length);
  if (next[0] === "\n") {
    if (!breaks && !src.endsWith("  ", end)) return src.slice(0, end + 1);
    while (end > 1 && src[end - 1] === " ") end--;
  }
  return src.slice(0, end);
}

export class MarkdownTokenizer extends Tokenizer {
  constructor(private readonly rawHtml: RawHtmlMode = "escape") {
    super();
  }

  // Literal tags must not change how Marked escapes text or recognizes links.
  override tag(src: string) {
    const { inLink, inRawBlock } = this.lexer.state;
    const token = super.tag(src);
    if (token && this.rawHtml === "escape") {
      this.lexer.state.inLink = inLink;
      this.lexer.state.inRawBlock = inRawBlock;
    }
    return token;
  }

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

  // Single tildes belong to the subscript extension or remain literal.
  override del(src: string, maskedSrc: string, prevChar?: string) {
    return src.startsWith("~~") ? super.del(src, maskedSrc, prevChar) : undefined;
  }

  override inlineText(src: string) {
    return super.inlineText(inlineTextPrefix(src, this.options.gfm === true, this.options.breaks === true));
  }
}
