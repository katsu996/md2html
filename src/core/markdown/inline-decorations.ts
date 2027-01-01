import { Lexer, type Links, type TokenizerAndRendererExtension, type Tokens } from "marked";

import { FOOTNOTE_REFERENCE } from "./footnote.js";

const rules = {
  "=": { tag: "mark", delimiter: "==" },
  "+": { tag: "ins", delimiter: "++" },
  "^": { tag: "sup", delimiter: "^" },
  "~": { tag: "sub", delimiter: "~" },
};

export const decorationDelimiters = Object.values(rules).map(({ delimiter }) => delimiter);

const inline = Lexer.rules.inline.normal;

function bracketedInline(src: string, links: Links): string | undefined {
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

function startsAnotherInsertion(src: string, i: number): boolean {
  if (!/\S/u.test(src[i + 2] ?? "")) return false;
  if (/[\s\p{P}]/u.test(src[i - 1]!)) return true;
  // Look ahead at most one more pair; rescanning a whole run of ++C++と is quadratic.
  const word = /[^\s+]+\+\+/uy;
  word.lastIndex = i + 2;
  let count = 0;
  while (count < 3 && word.test(src)) count++;
  // Two remaining markers already form a pair, as in ++C++の例++と++追記++.
  return count === 1 || count === 3;
}

function bareLinkCloser(link: Tokens.Link, delimiter: string): number | undefined {
  if (link.href.startsWith("mailto:")) return undefined;
  const first = link.raw.indexOf(delimiter);
  if (first < 0) return undefined;
  const last = link.raw.lastIndexOf(delimiter);
  // Only split off adjacent prose if another complete span follows (e.g. ==URL==、==次==).
  const between = link.raw.slice(first + delimiter.length, last);
  return /^\P{ASCII}/u.test(between) && between.includes(delimiter) ? first : last;
}

function nestedInline(src: string, i: number, delimiter: string, lexer: Lexer) {
  if (src[i] === "`") return (inline.code.exec(src.slice(i)) ?? /^`+/u.exec(src.slice(i)))![0];
  if (src[i] === "<")
    return (inline.autolink.exec(src.slice(i)) ?? inline.tag.exec(src.slice(i)))?.[0];
  if (src[i] === "[") return bracketedInline(src.slice(i), lexer.tokens.links);
  // Ask Marked once per word, not from every character of a long email address.
  if (
    delimiter.length === 2 &&
    lexer.options.gfm &&
    !lexer.state.inLink &&
    (i === delimiter.length || !/[\w.+-]/u.test(src[i - 1]!))
  ) {
    return lexer.options.tokenizer!.url(src.slice(i));
  }
}

function closingDelimiter(src: string, delimiter: string, lexer: Lexer): number | undefined {
  let possibleEnd: number | undefined;
  for (let i = delimiter.length; i < src.length && src[i] !== "\n"; i++) {
    // Bare whitespace ends a subscript or superscript, but not nested code or links.
    if (delimiter.length === 1 && /\s/u.test(src[i]!)) return undefined;
    if (src[i] === "\\" && inline.escape.test(src.slice(i))) {
      i++;
      continue;
    }
    if (!src.startsWith(delimiter, i)) {
      const nested = nestedInline(src, i, delimiter, lexer);
      if (!nested) continue;
      if (typeof nested === "string") {
        if (nested.includes("\n")) return possibleEnd;
        i += nested.length - 1;
      } else {
        // Prefer a closer outside the URL over one in its query or path.
        const closer = bareLinkCloser(nested, delimiter);
        if (closer !== undefined) possibleEnd = i + closer;
        i += nested.raw.length - 1;
      }
      continue;
    }
    if (
      possibleEnd !== undefined &&
      (/\s/u.test(src[i - 1]!) || (delimiter === "++" && startsAnotherInsertion(src, i)))
    )
      return possibleEnd;
    // A GFM strike run is neither an opening nor a closing subscript marker.
    if (delimiter === "~" && src.startsWith("~~", i)) return undefined;
    // Prefer a later closing marker for C++ in prose, but keep ++C++ and ++D++ separate.
    if (delimiter === "++" && src[i - 1] === "C" && !/\w/u.test(src[i - 2]!)) {
      possibleEnd ??= i;
      i++;
      continue;
    }
    return i;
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
    const end = closingDelimiter(src, rule.delimiter, this.lexer);
    if (end === undefined || end === rule.delimiter.length) return undefined;
    const content = src.slice(rule.delimiter.length, end);
    if (content.trim() !== content) return undefined;
    return {
      type: "decoration",
      raw: src.slice(0, end + rule.delimiter.length),
      tag: rule.tag,
      tokens: this.lexer.inlineTokens(content),
    };
  },
  renderer(this, token: Tokens.Generic) {
    return `<${token.tag}>${this.parser.parseInline(token.tokens!)}</${token.tag}>`;
  },
};
