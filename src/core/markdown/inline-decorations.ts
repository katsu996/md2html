import { Lexer, type TokenizerAndRendererExtension, type Tokens } from "marked";

const rules = {
  "=": { tag: "mark", delimiter: "==" },
  "+": { tag: "ins", delimiter: "++" },
  "^": { tag: "sup", delimiter: "^" },
  "~": { tag: "sub", delimiter: "~" }
};

function closingDelimiter(src: string, delimiter: string): number | undefined {
  for (let i = delimiter.length; i < src.length && src[i] !== "\n"; i++) {
    if (src[i] === "\\" && src[i + 1] !== "\n") {
      i++;
    } else if (src[i] === "`") {
      const code = Lexer.rules.inline.normal.code.exec(src.slice(i));
      if (code) {
        if (code[0].includes("\n")) return undefined;
        i += code[0].length - 1;
      } else {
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
    const end = closingDelimiter(src, rule.delimiter);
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
