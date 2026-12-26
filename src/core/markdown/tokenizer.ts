import { Lexer, Tokenizer, type Links, type Tokens } from "marked";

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
    // Stop at Marked's own boundaries rather than rescanning the entire paragraph for each token.
    const next = this.options.breaks
      ? /([\\<![`*_])|==|\+\+|\^|~|\n/u.exec(src.slice(1))
      : /([\\<![`*_])|==|\+\+|\^|~/u.exec(src.slice(1));
    if (!next || next[1]) return super.inlineText(src);
    let end = next.index + 1;
    // Leave spaces preceding a soft break for br().
    if (next[0] === "\n") while (end > 1 && src[end - 1] === " ") end--;
    return super.inlineText(src.slice(0, end));
  }
}
