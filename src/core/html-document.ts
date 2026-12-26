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
  bodyHtml: string;
  title: string;
  lang: string;
  defaultCss: boolean;
  customCss: readonly string[];
  backLink: boolean;
}

/** A mutable, chainable representation of a rendered HTML document. */
export class HtmlDocument {
  readonly #bodyHtml: string;
  #title: string;
  #lang: string;
  #defaultCss: boolean;
  readonly #customCss: string[];
  readonly #backLink: boolean;

  private constructor(initialState: HtmlDocumentInitialState) {
    this.#bodyHtml = initialState.bodyHtml;
    this.#title = initialState.title;
    this.#lang = initialState.lang;
    this.#defaultCss = initialState.defaultCss;
    this.#customCss = [...initialState.customCss];
    this.#backLink = initialState.backLink;
  }

  /** @internal Creates a document from a single rendered Markdown token stream. */
  static fromRenderedMarkdown(initialState: HtmlDocumentInitialState): HtmlDocument {
    return new HtmlDocument(initialState);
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
        title: this.#title,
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
