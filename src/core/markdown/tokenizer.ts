import { Lexer, Tokenizer, type Links, type Tokens } from "marked";

import { inlineTextPrefix } from "./inline-decorations.js";

export class MarkdownTokenizer extends Tokenizer {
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

  override inlineText(src: string) {
    return super.inlineText(inlineTextPrefix(src, this.options.breaks === true));
  }
}
