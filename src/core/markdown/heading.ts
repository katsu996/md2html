import { decodeHTMLStrict } from "entities/decode";
import type { Token } from "marked";

import type { RawHtmlMode } from "../types.js";

export function createHeadingIdGenerator(rawHtml: RawHtmlMode) {
  const headingIds = new Set<string>();
  const nextSuffix = new Map<string, number>();
  return (tokens: Token[]) => {
    const text = plainTextFromTokens(tokens, rawHtml).trim().replace(/\s+/gu, "-") || "heading";
    const base = /^(?:md2html-|fn(?:ref)?-\d)/u.test(text) ? `heading-${text}` : text;
    let id = base;
    let suffix = nextSuffix.get(base) ?? 2;
    while (headingIds.has(id)) id = `${base}-${suffix++}`;
    nextSuffix.set(base, suffix);
    headingIds.add(id);
    return id;
  };
}

export function extractTitleCandidate(tokens: Token[], rawHtml: RawHtmlMode): string | undefined {
  for (const token of tokens) {
    if (
      token.type !== "heading" ||
      token.depth !== 1 ||
      !token.tokens ||
      /^[*_~]+$/u.test(token.text)
    )
      continue;
    const title = plainTextFromTokens(token.tokens, rawHtml).trim();
    if (title) return title;
  }
}

/** Plain text shared by heading IDs, document titles, and image alt text. */
export function plainTextFromTokens(
  tokens: readonly Token[],
  rawHtml: RawHtmlMode = "escape",
): string {
  return tokens
    .map((token) => {
      if (token.type === "br") {
        return " ";
      }
      if (token.type === "html" && rawHtml === "allow") {
        return /^<br(?:\s|\/?>)/iu.test(token.raw) ? " " : "";
      }
      if ("tokens" in token && Array.isArray(token.tokens)) {
        return plainTextFromTokens(token.tokens, rawHtml);
      }
      if ("text" in token && typeof token.text === "string") {
        return token.type === "text" ? decodeHTMLStrict(token.text) : token.text;
      }
      return "";
    })
    .join("");
}
