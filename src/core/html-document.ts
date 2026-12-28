import { buildHtmlDocument, type DocumentState } from "./html-template.js";
import { Md2HtmlError } from "./conversion/errors.js";
import {
  validateDefaultCssEnabled,
  validateDocumentCss,
  validateDocumentLang,
  validateDocumentTitle
} from "./normalize.js";

/** A mutable, chainable representation of a rendered HTML document. */
export class HtmlDocument {
  readonly #state: DocumentState;

  private constructor(initialState: DocumentState) {
    this.#state = { ...initialState, customCss: [...initialState.customCss] };
  }

  /** @internal Creates an article or index from its rendered body and document settings. */
  static fromDocumentState(initialState: DocumentState): HtmlDocument {
    return new HtmlDocument(initialState);
  }

  title(value: string): this {
    this.#state.title = validateDocumentTitle(value);
    return this;
  }

  lang(value: string): this {
    this.#state.lang = validateDocumentLang(value);
    return this;
  }

  customCss(css: string): this {
    this.#state.customCss.push(validateDocumentCss(css));
    return this;
  }

  useDefaultCss(enabled = true): this {
    this.#state.defaultCss = validateDefaultCssEnabled(enabled);
    return this;
  }

  toString(): string {
    try {
      return buildHtmlDocument(this.#state);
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
