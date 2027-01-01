import { Lexer, type Token, type TokenizerAndRendererExtension, type Tokens } from "marked";

/** One parsed `Term` + `: definition` line pair. */
export interface DefinitionListEntry {
  term: Token[];
  definitions: Token[][];
}

const DEFINITION_LIST_PATTERN = /^([^\n]+)\n((?: {0,3}:(?:[ \t][^\n]*)?(?:\n|$))+)/u;
const block = Lexer.rules.block.normal;
const nonTerms = [
  block.code,
  block.heading,
  block.blockquote,
  block.fences,
  block.list,
  block.hr,
  block.html,
];

// Extensions run before Marked's block tokenizers. Give existing blocks priority.
function isDefinitionTerm(line: string): boolean {
  return (
    line.trim() !== "" &&
    !/^ {0,3}(?:\[[^\]]+\]:|:(?:\s|$))/u.test(line) &&
    !nonTerms.some((rule) => rule.test(line))
  );
}

/**
 * Block extension for definition lists (`Term` followed by `: definition` lines).
 *
 * Renders only static `<dl>`/`<dt>`/`<dd>` tags without attributes, so the
 * default raw-HTML escaping policy is unaffected. Term and definition bodies
 * are parsed as inline Markdown. A definition list never interrupts a
 * paragraph: the term line must start a fresh block (blank line or document
 * start before it), otherwise the lines stay a plain paragraph.
 */
export const definitionListExtension: TokenizerAndRendererExtension = {
  name: "definitionList",
  level: "block",
  tokenizer(this, src: string): Tokens.Generic | undefined {
    const match = DEFINITION_LIST_PATTERN.exec(src);
    if (!match || !isDefinitionTerm(match[1]!)) return undefined;
    const entry: DefinitionListEntry = {
      term: this.lexer.inline(match[1]!.trim()),
      definitions: match[2]!
        .trimEnd()
        .split("\n")
        .map((line) => this.lexer.inline(line.slice(line.indexOf(":") + 1).trim())),
    };
    return { type: "definitionList", raw: match[0], entry };
  },
  renderer(this, token: Tokens.Generic): string | undefined {
    const entry = (token as Tokens.Generic & { entry?: DefinitionListEntry }).entry;
    if (entry === undefined) {
      return undefined;
    }
    const term = `<dt>${this.parser.parseInline(entry.term)}</dt>`;
    const definitions = entry.definitions
      .map((definition) => `<dd>${this.parser.parseInline(definition)}</dd>`)
      .join("\n");
    return `<dl>\n${term}\n${definitions}\n</dl>\n`;
  },
};
