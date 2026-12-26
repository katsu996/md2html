import type { TokenizerAndRendererExtension, Tokens } from "marked";

const rules = {
  "=": { tag: "mark", pattern: /^==([^=\n]+?)==/u },
  "+": { tag: "ins", pattern: /^\+\+(?!\s)([^+\n]+?)(?<!\s)\+\+/u },
  "^": { tag: "sup", pattern: /^\^([^^\n]+?)\^/u },
  "~": { tag: "sub", pattern: /^~([^~\n]+?)~/u }
};

export const inlineDecorationExtension: TokenizerAndRendererExtension = {
  name: "decoration",
  level: "inline",
  start(src) {
    // Stop at Marked's own text boundaries instead of rescanning the whole remaining paragraph.
    const next = this.lexer.options.breaks
      ? /([\\<![`*_])|==|\+\+|\^|~|\n/u.exec(src)
      : /([\\<![`*_])|==|\+\+|\^|~/u.exec(src);
    if (!next || next[1]) return;
    // Leave spaces before a soft break for the br tokenizer.
    let end = next.index;
    if (next[0] === "\n") while (src[end - 1] === " ") end--;
    return end;
  },
  tokenizer(this, src, tokens) {
    const marker = src[0] as keyof typeof rules;
    const rule = rules[marker];
    if (!rule) return undefined;
    const previous = tokens.at(-1)?.raw ?? "";
    if (marker === "^" && previous.endsWith("[")) return undefined;
    if (marker === "+" && /\w$/u.test(previous)) return undefined;
    if (marker === "~" && (src.startsWith("~~") || previous.endsWith("~"))) return undefined;
    const match = rule.pattern.exec(src);
    if (!match) return undefined;
    return { type: "decoration", raw: match[0], tag: rule.tag, tokens: this.lexer.inlineTokens(match[1]!) };
  },
  renderer(this, token: Tokens.Generic) {
    return `<${token.tag}>${this.parser.parseInline(token.tokens!)}</${token.tag}>`;
  }
};
