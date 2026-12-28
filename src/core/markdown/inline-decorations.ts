import { Lexer, type Links, type TokenizerAndRendererExtension, type Tokens } from "marked";

import { FOOTNOTE_REFERENCE } from "./footnote.js";

const rules = {
  "=": { tag: "mark", delimiter: "==" },
  "+": { tag: "ins", delimiter: "++" },
  "^": { tag: "sup", delimiter: "^" },
  "~": { tag: "sub", delimiter: "~" }
};

export const decorationDelimiters = Object.values(rules).map(({ delimiter }) => delimiter);

const inline = Lexer.rules.inline.normal;

function nestedInline(src: string, links: Links): string | undefined {
  if (src[0] === "`") return inline.code.exec(src)?.[0];
  if (src[0] === "<") return (inline.autolink.exec(src) ?? inline.tag.exec(src))?.[0];

  // Use Marked's balanced link parser without changing the active lexer's inLink state.
  const probe = new Lexer({}).options.tokenizer!;
  const token = probe.link(src) ?? probe.reflink(src, links);
  if (token && token.type !== "text") return token.raw;
  return FOOTNOTE_REFERENCE.exec(src)?.[0];
}

function canOpen(marker: string, src: string, previous: string): boolean {
  if (marker === "^") return !previous.endsWith("[");
  if (marker === "+") return !/\w$/u.test(previous);
  if (marker === "~") return !src.startsWith("~~") && !previous.endsWith("~");
  return true;
}

function closingDelimiter(src: string, delimiter: string, links: Links): number | undefined {
  let possibleEnd: number | undefined;
  for (let i = delimiter.length; i < src.length && src[i] !== "\n"; i++) {
    // Bare whitespace ends a subscript or superscript, but not nested code or links.
    if (delimiter.length === 1 && /\s/u.test(src[i]!)) return undefined;
    if (src[i] === "\\" && inline.escape.test(src.slice(i))) {
      i++;
    } else if (src[i] === "`" || src[i] === "[" || src[i] === "<") {
      const nested = nestedInline(src.slice(i), links);
      if (nested) {
        if (nested.includes("\n")) return possibleEnd;
        i += nested.length - 1;
      } else if (src[i] === "`") {
        while (src[i + 1] === "`") i++;
      }
    } else if (src.startsWith(delimiter, i)) {
      // A GFM strike run is neither an opening nor a closing subscript marker.
      if (delimiter === "~" && src.startsWith("~~", i)) return undefined;
      // Prefer a later closing marker for C++ in prose, but keep ++C++ and ++D++ separate.
      if (delimiter === "++" && src[i - 1] === "C" && !/\w/u.test(src[i - 2]!)) {
        possibleEnd ??= i;
        i++;
        continue;
      }
      // A separator before the next ++ indicates a separate insertion (e.g. ++C++、++D++).
      if (possibleEnd !== undefined && /[\s\p{P}]/u.test(src[i - 1]!) && /\S/u.test(src[i + 2] ?? "")) {
        return possibleEnd;
      }
      return i;
    }
  }
  return possibleEnd;
}

export const inlineDecorationExtension: TokenizerAndRendererExtension = {
  name: "decoration",
  level: "inline",
  tokenizer(this, src, tokens) {
    const marker = src[0] as keyof typeof rules;
    const rule = rules[marker];
    if (!rule || !src.startsWith(rule.delimiter)) return undefined;
    if (!canOpen(marker, src, tokens.at(-1)?.raw ?? "")) return undefined;
    const end = closingDelimiter(src, rule.delimiter, this.lexer.tokens.links);
    if (end === undefined || end === rule.delimiter.length) return undefined;
    const content = src.slice(rule.delimiter.length, end);
    if (content.trim() !== content) return undefined;
    return {
      type: "decoration", raw: src.slice(0, end + rule.delimiter.length),
      tag: rule.tag, tokens: this.lexer.inlineTokens(content)
    };
  },
  renderer(this, token: Tokens.Generic) {
    return `<${token.tag}>${this.parser.parseInline(token.tokens!)}</${token.tag}>`;
  }
};
