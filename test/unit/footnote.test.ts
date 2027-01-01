import { describe, expect, it } from "vitest";

import { renderMarkdown } from "../../src/core/markdown/renderer.js";
import { safeOptions } from "../helpers/markdown.js";

describe("Footnotes", () => {
  it("renders referenced footnotes as a trailing section with backrefs", () => {
    const html = renderMarkdown(
      "本文[^1]です。\n\n[^1]: 注釈テキスト\n\n次の段落\n",
      safeOptions,
    ).bodyHtml;
    expect(html).toContain(
      '<sup class="md2html-footnote-ref" id="fnref-1"><a href="#fn-1" aria-describedby="fn-1">[1]</a></sup>',
    );
    expect(html).toMatch(/次の段落.*<section class="md2html-footnotes"/su);
    expect(html).toContain('<li id="fn-1">');
    expect(html).toContain("注釈テキスト");
    expect(html).toContain(
      '<a class="md2html-footnote-backref" href="#fnref-1" aria-label="脚注1の参照へ戻る">↩</a>',
    );
    expect(html).not.toContain("[^1]:");
  });

  it("numbers footnotes by order of first reference", () => {
    const html = renderMarkdown(
      "B[^two] A[^one]\n\n[^one]: first\n[^two]: second\n",
      safeOptions,
    ).bodyHtml;
    expect(html).toContain("[2]</a></sup>");
    expect(html).toContain('id="fnref-1"');
    expect(html).toMatch(/<li id="fn-1">\s*<p>second.*<li id="fn-2">\s*<p>first/su);
  });

  it("supports multiple references to one footnote", () => {
    const html = renderMarkdown("一[^n] 二[^n]\n\n[^n]: note\n", safeOptions).bodyHtml;
    expect(html).toContain('id="fnref-1"');
    expect(html).toContain('id="fnref-1-2"');
    expect(html.match(/md2html-footnote-ref/gu)?.length).toBe(2);
  });

  it("renders unknown references as literal text", () => {
    const html = renderMarkdown("なし[^missing]\n\n[^other]: defined\n", safeOptions).bodyHtml;
    expect(html).toContain("[^missing]");
    expect(html).not.toContain("md2html-footnotes");
  });

  it("drops unreferenced definitions", () => {
    const html = renderMarkdown("本文\n\n[^ghost]: never referenced\n", safeOptions).bodyHtml;
    expect(html).toContain("本文");
    expect(html).not.toContain("never referenced");
    expect(html).not.toContain("md2html-footnotes");
  });

  it("keeps footnote labels out of the HTML output", () => {
    const label = 'x"><script>alert(1)</script>';
    const html = renderMarkdown(`参照[^${label}]。\n\n[^${label}]: note\n`, safeOptions).bodyHtml;
    expect(html).toContain("note");
    expect(html).not.toContain("alert(1)");
    expect(html).not.toContain(label);
    expect(html).toContain('<li id="fn-1">');
  });

  it("keeps the first definition when the same label is defined twice", () => {
    const html = renderMarkdown("本文[^d]\n\n[^d]: 一番目\n\n[^d]: 二番目\n", safeOptions).bodyHtml;
    expect(html).toContain("一番目");
    expect(html).not.toContain("二番目");
  });

  it("renders a definition without body text", () => {
    const html = renderMarkdown("本文[^e]\n\n[^e]:\n", safeOptions).bodyHtml;
    expect(html).toContain('<li id="fn-1">');
    expect(html).toContain('href="#fnref-1"');
  });

  it("renders inline markdown inside footnote content", () => {
    const html = renderMarkdown("本文[^n]\n\n[^n]: **太字**と`コード`\n", safeOptions).bodyHtml;
    expect(html).toContain("<strong>太字</strong>");
    expect(html).toContain("<code>コード</code>");
  });

  it("recognizes up to three spaces before a definition but leaves code alone", () => {
    const html = renderMarkdown(
      "A[^a] B[^b] C[^c]\n\n    [^c]: code\n\n [^a]: one\n   [^b]: two words",
      safeOptions,
    ).bodyHtml;
    expect(html).toContain("<p>one ");
    expect(html).toContain("<p>two words ");
    expect(html).toContain("C[^c]");
    expect(html).toContain("<pre><code>[^c]: code");
    expect(html).not.toContain('href="one"');
  });

  it("preserves code indentation when the definition starts on the next line", () => {
    const html = renderMarkdown("A[^n]\n\n[^n]:\n        one\n        two", safeOptions).bodyHtml;
    expect(html).toContain("<pre><code>one\ntwo\n</code></pre>");
  });

  it("supports 4-space indented continuation lines", () => {
    const html = renderMarkdown("本文[^n]\n\n[^n]: 一行目\n    二行目\n", safeOptions).bodyHtml;
    expect(html).toContain("一行目");
    expect(html).toContain("二行目");
  });

  it("keeps indented continuation paragraphs inside the note", () => {
    const html = renderMarkdown(
      "本文[^n]\n\n[^n]: 一行目\n\n    二行目\n\t三行目\n\n次の段落",
      safeOptions,
    ).bodyHtml;
    expect(html).toContain("<p>次の段落</p>");
    expect(html).toContain("<p>一行目</p>\n<p>二行目\n三行目");
    expect(html).not.toContain("<pre>");
  });

  it("parses each note in a list as a separate document without losing paragraphs", () => {
    const source = "- item\n\n  [^a]: first\n\n      second\n  [^b]: other\n\nSee[^a] and [^b]";
    const html = renderMarkdown(source, safeOptions).bodyHtml;
    expect(html).toContain("<p>first</p>\n<p>second ");
    expect(html).toContain("<p>other ");
  });

  it("only follows references reachable from the article, including cycles", () => {
    const notes = "\n\n[^a]: first[^b]\n[^b]: second[^a]";
    expect(renderMarkdown("plain" + notes, safeOptions).bodyHtml).not.toContain("<section");
    const html = renderMarkdown("本文[^a]" + notes, safeOptions).bodyHtml;
    expect(html.match(/<li id=/gu)).toHaveLength(2);
    expect(html).toContain("second");
  });

  it("keeps references inside links literal without numbering them", () => {
    const html = renderMarkdown(
      "[前[^a]後](./doc) 本文[^b]\n\n[^a]: unused\n[^b]: used",
      safeOptions,
    ).bodyHtml;
    expect(html).toContain('<a href="./doc">前[^a]後</a>');
    expect(html).not.toContain("unused");
    expect(html).toContain('id="fnref-1"');
  });

  it.each(["![icon](icon.png)", "![icon][i]"])(
    "keeps notes after %s inside the link literal",
    (image) => {
      const html = renderMarkdown(
        `[${image} 前[^n]後](doc)\n\n[i]: icon.png\n\n[^n]: unused`,
        safeOptions,
      ).bodyHtml;
      expect(html).toBe('<p><a href="doc"><img src="icon.png" alt="icon"> 前[^n]後</a></p>\n');
    },
  );

  it("does not convert references inside code spans", () => {
    const html = renderMarkdown("`[^1]`\n\n[^1]: note\n", safeOptions).bodyHtml;
    expect(html).toContain("<code>[^1]</code>");
    expect(html).not.toContain("md2html-footnotes");
  });

  it("escapes raw HTML in footnote content under the escape policy", () => {
    const html = renderMarkdown(
      "本文[^n]\n\n[^n]: <script>alert(1)</script>\n",
      safeOptions,
    ).bodyHtml;
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
  });
});
