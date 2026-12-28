import { Lexer, type Links, type TokenizerAndRendererExtension, type Tokens } from "marked";

import { FOOTNOTE_REFERENCE } from "./footnote.js";

const rules = {
  "=": { tag: "mark", delimiter: "==" },
  "+": { tag: "ins", delimiter: "++" },
  "^": { tag: "sup", delimiter: "^" },
  "~": { tag: "sub", delimiter: "~" }
};

// Stop at Marked's own boundaries instead of rescanning the rest of a paragraph per token.
const delimiters = Object.values(rules).map(({ delimiter }) => delimiter.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
const boundary = new RegExp([/([\\<![`*_])/u.source, ...delimiters].join("|"), "u");
const boundaryWithBreaks = new RegExp(`${boundary.source}|\\n`, "u");

export function inlineTextPrefix(src: string, breaks: boolean): string {
  const next = (breaks ? boundaryWithBreaks : boundary).exec(src.slice(1));
  if (!next || next[1]) return src;
  let end = next.index + 1;
  // Leave spaces preceding a soft break for br().
  if (next[0] === "\n") while (end > 1 && src[end - 1] === " ") end--;
  return src.slice(0, end);
}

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

function closingDelimiter(src: string, delimiter: string, links: Links): number | undefined {
  for (let i = delimiter.length; i < src.length && src[i] !== "\n"; i++) {
    if (src[i] === "\\" && src[i + 1] !== "\n") {
      i++;
    } else if (src[i] === "`" || src[i] === "[" || src[i] === "<") {
      const nested = nestedInline(src.slice(i), links);
      if (nested) {
        if (nested.includes("\n")) return undefined;
        i += nested.length - 1;
      } else if (src[i] === "`") {
        while (src[i + 1] === "`") i++;
      }
    } else if (src.startsWith(delimiter, i)) {
      return i;
    }
  }
}

export const inlineDecorationExtension: TokenizerAndRendererExtension = {
  name: "decoration",
  level: "inline",
  tokenizer(this, src, tokens) {
    const marker = src[0] as keyof typeof rules;
    const rule = rules[marker];
    if (!rule || !src.startsWith(rule.delimiter)) return undefined;
    const previous = tokens.at(-1)?.raw ?? "";
    if (marker === "^" && previous.endsWith("[")) return undefined;
    if (marker === "+" && /\w$/u.test(previous)) return undefined;
    if (marker === "~" && (src.startsWith("~~") || previous.endsWith("~"))) return undefined;
    const end = closingDelimiter(src, rule.delimiter, this.lexer.tokens.links);
    if (end === undefined || end === rule.delimiter.length) return undefined;
    const content = src.slice(rule.delimiter.length, end);
    if (marker === "+" && content.trim() !== content) return undefined;
    return {
      type: "decoration", raw: src.slice(0, end + rule.delimiter.length),
      tag: rule.tag, tokens: this.lexer.inlineTokens(content)
    };
  },
  renderer(this, token: Tokens.Generic) {
    return `<${token.tag}>${this.parser.parseInline(token.tokens!)}</${token.tag}>`;
  }
};
