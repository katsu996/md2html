import { decodeHTMLStrict } from "entities/decode";

const URL_SCHEME = /^([A-Za-z][A-Za-z0-9+.-]*):/u;

const LINK_SCHEMES = new Set(["http", "https", "mailto", "tel"]);
const IMAGE_SCHEMES = new Set(["http", "https"]);

/** Decode Markdown once for output. Further decoding is only for scheme detection. */
export function allowedMarkdownUrl(href: string, kind: "link" | "image"): string | undefined {
  const url = decodeHTMLStrict(href);
  if (!url || url.trim() !== url || containsUnsafeWhitespace(url)) return undefined;

  if (kind === "image" && url.startsWith("#")) return undefined;
  const scheme = URL_SCHEME.exec(normalizeUrlForSchemeCheck(url))?.[1]?.toLowerCase();
  const allowed = kind === "link" ? LINK_SCHEMES : IMAGE_SCHEMES;
  if (scheme !== undefined && !allowed.has(scheme)) return undefined;

  // Only local paths may contain literal spaces. Preserve existing percent escapes.
  if (!url.includes(" ")) return url;
  if (scheme !== undefined || /^[\\/]{2}/u.test(url)) return undefined;
  return url.replaceAll(" ", "%20");
}

function normalizeUrlForSchemeCheck(value: string): string {
  let decoded = value;
  for (let index = 0; index < 4; index += 1) {
    const entityDecoded = decodeSchemeProbeEntities(decoded);
    const percentDecoded = decodePercentEncoded(entityDecoded);
    if (percentDecoded === decoded) {
      break;
    }
    decoded = percentDecoded;
  }
  return [...decodeSchemeProbeEntities(decoded)].filter((character) => !isWhitespaceOrControl(character)).join("");
}

function decodePercentEncoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    // A stray % or invalid UTF-8 elsewhere must not hide an encoded scheme.
    return value.replace(/(?:%[0-9a-f]{2})+/giu, (bytes) => new URLSearchParams(`v=${bytes}`).get("v")!);
  }
}

/** Probe only: also recognize loose references. Never emit this value as the URL. */
function decodeSchemeProbeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/giu, (_, hexadecimal: string) =>
      fromCodePointOrReplacement(Number.parseInt(hexadecimal, 16))
    )
    .replace(/&#([0-9]+);?/gu, (_, decimal: string) =>
      fromCodePointOrReplacement(Number.parseInt(decimal, 10))
    )
    .replace(/&(colon|tab|newline|newlin);?/giu, (_, name: string) => {
      switch (name.toLowerCase()) {
        case "colon":
          return ":";
        case "tab":
          return "\t";
        default:
          return "\n";
      }
    });
}

/** Maps invalid code points (including above U+10FFFF) to U+FFFD instead of throwing RangeError. */
function fromCodePointOrReplacement(codePoint: number): string {
  return codePoint >= 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : "\u{FFFD}";
}

function containsUnsafeWhitespace(value: string): boolean {
  return [...value].some((character) => character !== " " && isWhitespaceOrControl(character));
}

function isWhitespaceOrControl(character: string): boolean {
  const codePoint = character.codePointAt(0);
  return codePoint !== undefined && (codePoint <= 0x20 || codePoint >= 0x7f && codePoint <= 0x9f || character.trim().length === 0);
}
