import { DEFAULT_CSS } from "../styles/default-css.js";
import { buildHtmlDocument } from "./html-template.js";
import { Md2HtmlError } from "./conversion/errors.js";
import {
  validateDefaultCssEnabled,
  validateDocumentCss,
  validateDocumentLang,
  validateDocumentTitle
} from "./normalize.js";

/**
 * @internal Initial document state held by {@link HtmlDocument}.
 *
 * Flows into the HTML template input via `toString()` → {@link buildHtmlDocument},
 * which is why this type shares data with the template input.
 */
export interface HtmlDocumentInitialState {
  title: string | undefined;
  lang: string;
  defaultCss: boolean;
  customCss: readonly string[];
  fallbackTitle: string;
  backLink: boolean;
}

/** A mutable, chainable representation of a rendered HTML document. */
export class HtmlDocument {
  readonly #bodyHtml: string;
  readonly #titleCandidate: string | undefined;
  readonly #fallbackTitle: string;
  #title: string | undefined;
  #lang: string;
  #defaultCss: boolean;
  readonly #customCss: string[];
  readonly #backLink: boolean;

  private constructor(
    bodyHtml: string,
    titleCandidate: string | undefined,
    initialState: HtmlDocumentInitialState
  ) {
    this.#bodyHtml = bodyHtml;
    this.#titleCandidate = titleCandidate;
    this.#fallbackTitle = initialState.fallbackTitle;
    this.#title = initialState.title;
    this.#lang = initialState.lang;
    this.#defaultCss = initialState.defaultCss;
    this.#customCss = [...initialState.customCss];
    this.#backLink = initialState.backLink;
  }

  /** @internal Creates a document from a single rendered Markdown token stream. */
  static fromRenderedMarkdown(
    bodyHtml: string,
    titleCandidate: string | undefined,
    title: string | undefined,
    lang: string,
    defaultCss: boolean,
    customCss: readonly string[],
    fallbackTitle: string,
    backLink = false
  ): HtmlDocument {
    return new HtmlDocument(bodyHtml, titleCandidate, {
      title,
      lang,
      defaultCss,
      customCss,
      fallbackTitle,
      backLink
    });
  }

  title(value: string): this {
    this.#title = validateDocumentTitle(value);
    return this;
  }

  lang(value: string): this {
    this.#lang = validateDocumentLang(value);
    return this;
  }

  customCss(css: string): this {
    this.#customCss.push(validateDocumentCss(css));
    return this;
  }

  useDefaultCss(enabled = true): this {
    this.#defaultCss = validateDefaultCssEnabled(enabled);
    return this;
  }

  toString(): string {
    try {
      return buildHtmlDocument({
        bodyHtml: this.#bodyHtml,
        title: this.#title ?? (this.#titleCandidate || this.#fallbackTitle),
        lang: this.#lang,
        defaultCss: this.#defaultCss ? DEFAULT_CSS : undefined,
        customCss: this.#customCss,
        backLink: this.#backLink
      });
    } catch (error) {
      if (error instanceof Md2HtmlError) throw error;
      throw new Md2HtmlError("HTML_BUILD_FAILED", "HTML document could not be built.", error);
    }
  }

  [Symbol.toPrimitive](hint: "string" | "number" | "default"): string {
    void hint;
    return this.toString();
  }
}
