import { describe, expect, it } from "vitest";

import { renderMarkdown } from "../../src/core/markdown/renderer.js";
import { safeOptions } from "../helpers/markdown.js";

describe("Inline decorations", () => {
  it("renders highlight, insertion, superscript, and subscript", () => {
    const html = renderMarkdown("==mark== ++ins++ ^sup^ ~sub~\n", safeOptions).bodyHtml;
    expect(html).toContain("<mark>mark</mark>");
    expect(html).toContain("<ins>ins</ins>");
    expect(html).toContain("<sup>sup</sup>");
    expect(html).toContain("<sub>sub</sub>");
  });

  it("renders decorations mid-sentence without swallowing surrounding text", () => {
    const html = renderMarkdown("before ==mark== middle ++ins++ after\n", safeOptions).bodyHtml;
    expect(html).toContain("before <mark>mark</mark> middle <ins>ins</ins> after");
  });

  it("finds decorations after long runs of built-in tokens", () => {
    const text =
      "When building and testing **example** projects, please run the `test` command. ".repeat(
        4000,
      );
    const html = renderMarkdown(`${text}==end==`, safeOptions).bodyHtml;
    expect(html.match(/<strong>/gu)).toHaveLength(4000);
    expect(html).toContain("<mark>end</mark>");
  });

  it("renders multiple occurrences on one line", () => {
    const html = renderMarkdown("==one== and ==two==\n", safeOptions).bodyHtml;
    expect(html).toContain("<mark>one</mark>");
    expect(html).toContain("<mark>two</mark>");
  });

  it("parses inline markdown inside decorations", () => {
    const html = renderMarkdown("==**太字**== ^`code`^\n", safeOptions).bodyHtml;
    expect(html).toContain("<mark><strong>太字</strong></mark>");
    expect(html).toContain("<sup><code>code</code></sup>");
  });

  it.each([
    ["==`a==b`==", "<mark><code>a==b</code></mark>"],
    ["++`i++`++", "<ins><code>i++</code></ins>"],
    ["++C++の例++", "<ins>C++の例</ins>"],
    ["++Learn C++ today++", "<ins>Learn C++ today</ins>"],
    ["++C++ and ++D++", "<ins>C</ins> and <ins>D</ins>"],
    ["++C++、++D++", "<ins>C</ins>、<ins>D</ins>"],
    ["++C++と++D++", "<ins>C</ins>と<ins>D</ins>"],
    ["++C++と++D++と++E++", "<ins>C</ins>と<ins>D</ins>と<ins>E</ins>"],
    ["++C++と++[D](x)++", '<ins>C</ins>と<ins><a href="x">D</a></ins>'],
    ["++C++は++便利++です。", "<ins>C</ins>は<ins>便利</ins>です。"],
    ["++C++++D++", "<ins>C</ins><ins>D</ins>"],
    ["++C++の例++です", "<ins>C++の例</ins>です"],
    ["++C++の例++、++追記++", "<ins>C++の例</ins>、<ins>追記</ins>"],
    ["++C++の例++と++追記++", "<ins>C++の例</ins>と<ins>追記</ins>"],
    ["++C++の例++です。次は++追加++", "<ins>C++の例</ins>です。次は<ins>追加</ins>"],
    ["++C++", "<ins>C</ins>"],
    ["x^a\\ b^ H~a\\ b~", "x^a\\ b^ H~a\\ b~"],
    ["==``a`==b``==", "<mark><code>a`==b</code></mark>"],
    ["==1 + 1 = 2==", "<mark>1 + 1 = 2</mark>"],
    ["==[doc](?a=1)==", '<mark><a href="?a=1">doc</a></mark>'],
    ["==[doc](?id=YQ==)==", '<mark><a href="?id=YQ==">doc</a></mark>'],
    ['==[a==b](url "A==B")==', '<mark><a href="url" title="A==B">a==b</a></mark>'],
    ["==![pic](?id=YQ==)==", '<mark><img src="?id=YQ==" alt="pic"></mark>'],
    ["==[a](one)==[b](two)", '<mark><a href="one">a</a></mark><a href="two">b</a>'],
    ["==[![a](img)](?id=YQ==)==", '<mark><a href="?id=YQ=="><img src="img" alt="a"></a></mark>'],
    ["==[a](?x=(a(b))==)==", '<mark><a href="?x=(a(b))==">a</a></mark>'],
    ['==[doc](a "a)==b")==', '<mark><a href="a" title="a)==b">doc</a></mark>'],
    [
      "==<https://example.org/?q=a==>==",
      '<mark><a href="https://example.org/?q=a==">https://example.org/?q=a==</a></mark>',
    ],
    ["==a \\== b==", "<mark>a == b</mark>"],
    ["==a\nb==", "==a\nb=="],
    ["==`a==\nb`", "==<code>a== b</code>"],
    ["==``a==", "<mark>``a</mark>"],
  ])("preserves inline content in %s", (source, expected) => {
    expect(renderMarkdown(source, safeOptions).bodyHtml).toBe(`<p>${expected}</p>\n`);
  });

  it.each([
    [
      "++連絡先: dev++alerts@example.org++",
      '<ins>連絡先: <a href="mailto:dev++alerts@example.org">dev++alerts@example.org</a></ins>',
    ],
    [
      "==参照: https://example.org/?id=YQ== を開く==",
      '<mark>参照: <a href="https://example.org/?id=YQ==">https://example.org/?id=YQ==</a> を開く</mark>',
    ],
    [
      "==https://example.org/?id=YQ====",
      '<mark><a href="https://example.org/?id=YQ==">https://example.org/?id=YQ==</a></mark>',
    ],
    [
      "==https://example.org/?id=YQ==&b=1==",
      '<mark><a href="https://example.org/?id=YQ==&amp;b=1">https://example.org/?id=YQ==&amp;b=1</a></mark>',
    ],
    [
      "==www.example.org/a==b の例==",
      '<mark><a href="http://www.example.org/a==b">www.example.org/a==b</a> の例</mark>',
    ],
    [
      "==https://example.org/?q=a==日本語==",
      '<mark><a href="https://example.org/?q=a==日本語">https://example.org/?q=a==日本語</a></mark>',
    ],
    [
      "==https://example.org/==です",
      '<mark><a href="https://example.org/">https://example.org/</a></mark>です',
    ],
    [
      "==https://example.org/==、==次==",
      '<mark><a href="https://example.org/">https://example.org/</a></mark>、<mark>次</mark>',
    ],
    [
      "==https://example.org/== and ==next==",
      '<mark><a href="https://example.org/">https://example.org/</a></mark> and <mark>next</mark>',
    ],
  ])("keeps bare GFM link destinations intact inside %s", (source, expected) => {
    expect(renderMarkdown(source, safeOptions).bodyHtml).toBe(`<p>${expected}</p>\n`);
  });

  it("skips reference links and footnotes when finding closing markers", () => {
    const html = renderMarkdown(
      "==[a][b==c]== ==[b==c]== ^a[^b]^\n\n[b==c]: /doc\n\n[^b]: note",
      safeOptions,
    ).bodyHtml;
    expect(html).toContain('<mark><a href="/doc">a</a></mark>');
    expect(html).toContain('<mark><a href="/doc">b==c</a></mark>');
    expect(html).toContain('<sup>a<sup class="md2html-footnote-ref"');
    expect(html).toContain("</a></sup></sup>");
    expect(html).toContain("<p>note ");
  });

  it("keeps GFM strikethrough working alongside subscript", () => {
    const html = renderMarkdown("~~del~~ and ~sub~\n", safeOptions).bodyHtml;
    expect(html).toContain("<del>del</del>");
    expect(html).toContain("<sub>sub</sub>");
  });

  it.each(["~/work に保存。", "値は ~10 を想定。"])(
    "keeps a literal tilde before strikethrough: %s",
    (text) => {
      expect(renderMarkdown(`${text}~~旧案~~ H~2~O`, safeOptions).bodyHtml).toBe(
        `<p>${text}<del>旧案</del> H<sub>2</sub>O</p>\n`,
      );
    },
  );

  it("preserves decorations after URLs, email addresses and hard breaks", () => {
    const text = "https://example.org a@example.org  \n".repeat(1000);
    const html = renderMarkdown(`${text}==end==`, safeOptions).bodyHtml;
    expect(html.match(/<br>/gu)).toHaveLength(1000);
    expect(html.match(/<a href=/gu)).toHaveLength(2000);
    expect(html).toContain("<mark>end</mark>");
  });

  it.each(["WWW.EXAMPLE.ORG", "@user", "https://example.org", "www.example.org", "a@example.org"])(
    "keeps decorations after a possible autolink %s with and without GFM",
    (prefix) => {
      for (const gfm of [true, false]) {
        expect(renderMarkdown(`See ${prefix} ==end==`, { ...safeOptions, gfm }).bodyHtml).toContain(
          "<mark>end</mark>",
        );
      }
    },
  );

  it.each(["dev++alerts@example.org", "WWW.user@example.org"])(
    "preserves the entire GFM mailto target for %s",
    (email) => {
      const source = `連絡先: ${email} ++追加++`;
      expect(renderMarkdown(source, safeOptions).bodyHtml).toBe(
        `<p>連絡先: <a href="mailto:${email}">${email}</a> <ins>追加</ins></p>\n`,
      );
      expect(renderMarkdown(source, { ...safeOptions, gfm: false }).bodyHtml).toBe(
        `<p>連絡先: ${email} <ins>追加</ins></p>\n`,
      );
    },
  );

  it.each(["a == b, c == d", "~10 と ~20 の間", "x^2 + y^2"])(
    "keeps prose and comparisons literal: %s",
    (source) => {
      expect(renderMarkdown(source, safeOptions).bodyHtml).toBe(`<p>${source}</p>\n`);
    },
  );

  it("allows multi-word highlights, insertions and nested code", () => {
    expect(renderMarkdown("==two words== ++two words++ ^`a b`^", safeOptions).bodyHtml).toBe(
      "<p><mark>two words</mark> <ins>two words</ins> <sup><code>a b</code></sup></p>\n",
    );
  });

  it("keeps emphasis working alongside decorations", () => {
    const html = renderMarkdown("*em* _em2_ ==mark==\n", safeOptions).bodyHtml;
    expect(html).toContain("<em>em</em>");
    expect(html).toContain("<em>em2</em>");
    expect(html).toContain("<mark>mark</mark>");
  });

  it("does not decorate programming language names or unresolved footnotes", () => {
    const html = renderMarkdown("C++ と C++、本文[^a]と[^b]。", safeOptions).bodyHtml;
    expect(html).toContain("C++ と C++、本文[^a]と[^b]。");
    expect(renderMarkdown("C++17 と C++20", safeOptions).bodyHtml).toContain("C++17 と C++20");
    const mixed = renderMarkdown("本文[^a]と[^b]。\n\n[^b]: note", safeOptions).bodyHtml;
    expect(mixed).toContain("本文[^a]と<sup class=");
    expect(mixed).toContain("note");
  });

  it("leaves unclosed markers as literal text", () => {
    const html = renderMarkdown("==oops ++oops ^oops ~oops\n", safeOptions).bodyHtml;
    expect(html).not.toContain("<mark>");
    expect(html).not.toContain("<ins>");
    expect(html).not.toContain("<sup>");
    expect(html).not.toContain("<sub>");
  });

  it("leaves empty markers as literal text", () => {
    const html = renderMarkdown("==== ~~\n", safeOptions).bodyHtml;
    expect(html).not.toContain("<mark>");
    expect(html).not.toContain("<sub>");
  });

  it("does not convert markers inside code spans", () => {
    const html = renderMarkdown("`==mark==` `~sub~`\n", safeOptions).bodyHtml;
    expect(html).toContain("<code>==mark==</code>");
    expect(html).toContain("<code>~sub~</code>");
    expect(html).not.toContain("<mark>");
    expect(html).not.toContain("<sub>");
  });

  it("does not treat footnote references as superscript", () => {
    const html = renderMarkdown("本文[^a]\n\n[^a]: 注釈\n", safeOptions).bodyHtml;
    expect(html).not.toContain("<sup>");
    expect(html).toContain("md2html-footnote-ref");
  });

  it("escapes raw HTML inside decorations under the escape policy", () => {
    const html = renderMarkdown("==<script>alert(1)</script>==\n", safeOptions).bodyHtml;
    expect(html).toContain("<mark>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
  });

  it("respects backslash escapes before markers", () => {
    const html = renderMarkdown("\\==mark== \\~sub~\n", safeOptions).bodyHtml;
    expect(html).not.toContain("<mark>");
    expect(html).not.toContain("<sub>");
    expect(html).toContain("==mark==");
  });
});
