import { escapeHtmlAttribute, escapeHtmlText } from "../utils/escape.js";
import { HtmlDocument } from "./html-document.js";
import type { IndexPageEntry, NormalizedIndexPageOptions } from "./types.js";

const DEFAULT_INDEX_TITLE = "目次";
const NO_ENTRIES_TEXT = "HTMLファイルはありません。";

/** Builds the self-contained index page HTML from the collected entries. */
export function buildIndexPageHtml(
  entries: readonly IndexPageEntry[],
  options: Readonly<NormalizedIndexPageOptions>,
): string {
  const title = options.siteTitle ?? DEFAULT_INDEX_TITLE;
  return HtmlDocument.fromDocumentState({
    lang: options.lang,
    defaultCss: options.defaultCss,
    customCss: options.customCss,
    bodyHtml: indexBodyHtml(entries, title),
    title,
    backLink: false,
  }).toString();
}

function indexBodyHtml(entries: readonly IndexPageEntry[], title: string): string {
  const heading = `<h1>${escapeHtmlText(title)}</h1>`;
  if (entries.length === 0) {
    return `${heading}\n<p class="md2html-index-empty">${NO_ENTRIES_TEXT}</p>`;
  }

  const items = entries.map((entry) => {
    const timestamp = entry.createdAtText;
    const time =
      timestamp === ""
        ? ""
        : `<time datetime="${escapeHtmlAttribute(timestamp.replace(" ", "T"))}">${escapeHtmlText(timestamp)}</time>`;
    return `  <li><a href="${escapeHtmlAttribute(entry.href)}">${escapeHtmlText(entry.fileName)}</a>${time}</li>`;
  });
  return `${heading}\n<ul class="md2html-index">\n${items.join("\n")}\n</ul>`;
}
