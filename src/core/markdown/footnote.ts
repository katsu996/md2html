import type { Token, TokenizerAndRendererExtension, Tokens } from "marked";

interface FootnoteDefinition {
  content: Token[];
  number?: number;
  refs: number;
}

const DEFINITION_PATTERN = /^ {0,3}\[\^([^\]\s]+)\]:[ \t]*([^\n]*)(?:\n|$)/u;
const CONTINUATION = /^(\n*)(?: {4}|\t)([^\n]*)(?:\n|$)/u;
export const FOOTNOTE_REFERENCE = /^\[\^([^\]\s]+)\]/u;

/** Number references only when rendered: unused definitions must not create orphan notes. */
export function createFootnoteExtension() {
  const definitions = new Map<string, FootnoteDefinition>();
  const referenced: FootnoteDefinition[] = [];

  const definitionExtension: TokenizerAndRendererExtension = {
    name: "footnoteDefinition",
    level: "block",
    tokenizer(this, src): Tokens.Generic | undefined {
      const match = DEFINITION_PATTERN.exec(src);
      if (!match) return undefined;
      const label = match[1]!;
      let length = match[0].length;
      let body = match[2]!;
      for (;;) {
        const next = CONTINUATION.exec(src.slice(length));
        if (!next) break;
        body += `\n${next[1]}${next[2]}`;
        length += next[0].length;
      }
      if (!definitions.has(label)) {
        const definition: FootnoteDefinition = { content: [], refs: 0 };
        definitions.set(label, definition);
        // Notes have their own paragraphs even inside tight lists. Marked resets top after blockTokens.
        const { state } = this.lexer;
        const previousTop = state.top;
        try {
          state.top = true;
          definition.content = this.lexer.blockTokens(body);
        } finally {
          state.top = previousTop;
        }
      }
      return { type: "footnoteDefinition", raw: src.slice(0, length) };
    },
    renderer: () => "",
  };

  const referenceExtension: TokenizerAndRendererExtension = {
    name: "footnoteRef",
    level: "inline",
    tokenizer(this, src): Tokens.Generic | undefined {
      if (this.lexer.state.inLink) return undefined;
      const match = FOOTNOTE_REFERENCE.exec(src);
      if (!match) return undefined;
      const definition = definitions.get(match[1]!);
      if (!definition) return undefined;
      return { type: "footnoteRef", raw: match[0], definition };
    },
    renderer(token: Tokens.Generic): string {
      const definition = token.definition as FootnoteDefinition;
      const number = (definition.number ??= referenced.push(definition));
      const occurrence = ++definition.refs;
      const refId = occurrence === 1 ? `fnref-${number}` : `fnref-${number}-${occurrence}`;
      return (
        `<sup class="md2html-footnote-ref" id="${refId}">` +
        `<a href="#fn-${number}" aria-describedby="fn-${number}">[${number}]</a></sup>`
      );
    },
  };

  const sectionRenderer: TokenizerAndRendererExtension = {
    name: "footnotes",
    renderer(this): string {
      if (!referenced.length) return "";
      const items: string[] = [];
      // Rendering a note can append another referenced note, including a forward reference.
      for (const item of referenced) {
        const number = item.number;
        const content = this.parser.parse(item.content).trimEnd();
        const backref = ` <a class="md2html-footnote-backref" href="#fnref-${number}" aria-label="脚注${number}の参照へ戻る">↩</a>`;
        const body = content.endsWith("</p>")
          ? `${content.slice(0, -4)}${backref}</p>`
          : `${content}${backref}`.trimStart();
        items.push(`<li id="fn-${number}">\n${body}\n</li>\n`);
      }
      return `<section class="md2html-footnotes" data-footnotes aria-label="脚注">\n<ol>\n${items.join("")}</ol>\n</section>\n`;
    },
  };

  return {
    extensions: [definitionExtension, referenceExtension, sectionRenderer],
    finalizeTokens(tokens: Token[]): void {
      if (definitions.size) tokens.push({ type: "footnotes", raw: "" });
    },
  };
}
