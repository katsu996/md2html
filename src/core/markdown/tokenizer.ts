import { Lexer, Tokenizer, type Links, type Tokens } from "marked";

import type { RawHtmlMode } from "../types.js";
import { inlineTextPrefix } from "./inline-decorations.js";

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
