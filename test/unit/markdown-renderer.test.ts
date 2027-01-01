import { marked, Marked } from "marked";
import { describe, expect, it } from "vitest";

import { convertMdToHtml } from "../../src/index.js";
import { plainTextFromTokens } from "../../src/core/markdown/heading.js";
import { parseCodeInfo, renderMarkdown } from "../../src/core/markdown/renderer.js";
import { MarkdownTokenizer } from "../../src/core/markdown/tokenizer.js";
import { allowedMarkdownUrl } from "../../src/utils/url.js";
import { safeOptions } from "../helpers/markdown.js";

describe("Markdown renderer", () => {
  it("renders the supported Markdown and GFM elements", () => {
    const html = renderMarkdown(
      `
# Heading

Paragraph with **bold**, *italic*, ~~deleted~~, [link](https://example.com), [titled link](https://example.com "link title"), ![image](https://example.com/image.png), and ![titled image](https://example.com/image.png "image title").

> quote

- item

1. one

\`inline\`

\`\`\`js
const answer = 42;
\`\`\`

---

| left | right |
| --- | ---: |
| a | b |

- [x] done
- [ ] not done
`,
      safeOptions,
    ).bodyHtml;

    for (const expected of [
      '<h1 id="Heading">Heading</h1>',
      "<p>Paragraph",
      "<strong>bold</strong>",
      "<em>italic</em>",
      "<del>deleted</del>",
      '<a href="https://example.com">link</a>',
      '<a href="https://example.com" title="link title">titled link</a>',
      '<img src="https://example.com/image.png" alt="image">',
      "<blockquote>",
      "<ul>",
      "<ol>",
      "<code>inline</code>",
      '<pre><code class="language-js">',
      "<hr>",
      '<img src="https://example.com/image.png" alt="titled image" title="image title">',
      '<div class="md2html-table-wrap"><table>',
      '<input checked disabled type="checkbox">',
      '<input disabled type="checkbox">',
    ]) {
      expect(html).toContain(expected);
    }
  });

  it("honors gfm and breaks options", () => {
    expect(renderMarkdown("one\ntwo", { ...safeOptions, breaks: false }).bodyHtml).toContain(
      "one\ntwo",
    );
    expect(renderMarkdown("one\ntwo", { ...safeOptions, breaks: true }).bodyHtml).toContain(
      "one<br>two",
    );
    expect(renderMarkdown("~~gone~~", { ...safeOptions, gfm: false }).bodyHtml).toContain(
      "~~gone~~",
    );
    expect(
      renderMarkdown("one\ntwo", { ...safeOptions, gfm: false, breaks: true }).bodyHtml,
    ).toContain("one<br>two");
  });

  it("tokenizes non-GFM soft breaks without the decoration extension", () => {
    const parser = new Marked({ gfm: false, breaks: true });
    parser.setOptions({ tokenizer: new MarkdownTokenizer() });
    expect(parser.parse("one \ntwo\n~~three~~")).toBe("<p>one<br>two<br>~~three~~</p>\n");
  });

  it("handles long runs of soft breaks without enabling GFM or losing inline markup", () => {
    const options = { ...safeOptions, gfm: false, breaks: true };
    const text = "A line of text.\n".repeat(4000) + "**bold** \n==next==\n~~literal~~";
    expect(renderMarkdown(text, options).bodyHtml).toBe(
      `<p>${"A line of text.<br>".repeat(4000)}<strong>bold</strong><br><mark>next</mark><br>~~literal~~</p>\n`,
    );
    expect(renderMarkdown("a  \nb\\\nc\n`x\ny`", options).bodyHtml).toBe(
      "<p>a<br>b<br>c<br><code>x y</code></p>\n",
    );
  });

  it("decodes Markdown character references once, except in literal code and escaped text", () => {
    const html = convertMdToHtml("# A &amp; B\n\n[移動](#A-&-B)", { defaultCss: false }).toString();
    expect(html).toContain("<title>A &amp; B</title>");
    expect(html).toContain('<h1 id="A-&amp;-B">A &amp; B</h1>');
    expect(html).toContain('href="#A-&amp;-B"');
    const result = renderMarkdown("# &copy; &#65; &#x42; `&amp;` \\&amp; &amp;amp;", safeOptions);
    expect(result.titleCandidate).toBe("© A B &amp; &amp; &amp;");
    expect(renderMarkdown("# A &amp; B\n## A & B", safeOptions).bodyHtml).toContain(
      'id="A-&amp;-B-2"',
    );
  });

  it("validates and escapes the same decoded link and image destinations", () => {
    const html = renderMarkdown(
      '[go](?a=1&amp;b=2 "&quot;title&quot;") ![A &amp; B](pic?a=1&amp;b=2 "A &amp; B")',
      safeOptions,
    ).bodyHtml;
    expect(html).toContain('<a href="?a=1&amp;b=2" title="&quot;title&quot;">go</a>');
    expect(html).toContain('<img src="pic?a=1&amp;b=2" alt="A &amp; B" title="A &amp; B">');
    expect(
      renderMarkdown("[x](javascript&colon;bad) ![A &amp; B](data&#58;bad)", safeOptions).bodyHtml,
    ).toBe("<p>x A &amp; B</p>\n");
  });

  it("matches escaped character references in headings and link destinations", () => {
    const source = String.raw`# H\&copy;

[移動](#H\&copy;) [参照][ref] ![図](<a \&copy;.png> "\&copy; &amp;")

[ref]: #H\&copy; "\&copy;"`;
    const { bodyHtml, titleCandidate } = renderMarkdown(source, safeOptions);
    expect(titleCandidate).toBe("H&copy;");
    expect(bodyHtml).toContain('id="H&amp;copy;"');
    expect(bodyHtml).toContain('<a href="#H&amp;copy;">移動</a>');
    expect(bodyHtml).toContain('<a href="#H&amp;copy;" title="&amp;copy;">参照</a>');
    expect(bodyHtml).toContain('<img src="a%20&amp;copy;.png" alt="図" title="&amp;copy; &amp;">');
  });

  it("preserves paired backslashes and still checks escaped URL schemes", () => {
    const source = String.raw`[a](a\\&copy;\&copy;) [b](javascript\&colon;bad)`;
    expect(renderMarkdown(source, safeOptions).bodyHtml).toBe(
      '<p><a href="a\\©&amp;copy;">a</a> b</p>\n',
    );
  });

  it("derives a first non-empty H1 candidate from inline tokens", () => {
    expect(renderMarkdown("No title", safeOptions).titleCandidate).toBeUndefined();
    expect(renderMarkdown("# **First** `title`\n# Second", safeOptions).titleCandidate).toBe(
      "First title",
    );
    expect(renderMarkdown("# ***\n# Actual", safeOptions).titleCandidate).toBe("Actual");
    expect(renderMarkdown("# 日本語の見出し", safeOptions).titleCandidate).toBe("日本語の見出し");
  });

  it("preserves literal punctuation and assigns unique escaped heading IDs", () => {
    const input =
      '# `user_id` / foo_bar / a*b / ~home\n\n## 見出し\n## 見出し\n## 見出し-2\n## A "B"\n[移動](#見出し)';
    const result = renderMarkdown(input, safeOptions);
    expect(result.titleCandidate).toBe("user_id / foo_bar / a*b / ~home");
    expect(result.bodyHtml).toContain('id="見出し"');
    expect(result.bodyHtml).toContain('id="見出し-2"');
    expect(result.bodyHtml).toContain('id="見出し-2-2"');
    expect(result.bodyHtml).toContain('id="A-&quot;B&quot;"');
    expect(result.bodyHtml).toContain('href="#見出し"');
  });

  it("keeps empty and reserved headings distinct from generated element IDs", () => {
    const html = renderMarkdown(
      "#\n# heading\n# fn-1\n# fnref-2\n# md2html-theme-toggle",
      safeOptions,
    ).bodyHtml;
    for (const id of [
      "heading",
      "heading-2",
      "heading-fn-1",
      "heading-fnref-2",
      "heading-md2html-theme-toggle",
    ]) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  it("escapes block and inline raw HTML by default and only allows it explicitly", () => {
    const markdown = '<script>alert(1)</script>\n\ntext <span onclick="run()">inside</span>';
    const escaped = renderMarkdown(markdown, safeOptions).bodyHtml;
    expect(escaped).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(escaped).toContain('&lt;span onclick="run()"&gt;inside&lt;/span&gt;');
    expect(escaped).not.toContain("<script>");
    expect(renderMarkdown(markdown, { ...safeOptions, rawHtml: "allow" }).bodyHtml).toContain(
      '<span onclick="run()">inside</span>',
    );
  });

  it("keeps escaping text after literal raw tags, even across paragraphs", () => {
    const source = "a <code>1 & 2 < 3</code> <pre>open\n\n4 < 5 & 6";
    expect(renderMarkdown(source, safeOptions).bodyHtml).toBe(
      "<p>a &lt;code&gt;1 &amp; 2 &lt; 3&lt;/code&gt; &lt;pre&gt;open</p>\n<p>4 &lt; 5 &amp; 6</p>\n",
    );
    expect(renderMarkdown(source, { ...safeOptions, rawHtml: "allow" }).bodyHtml).toContain(
      "<code>1 & 2 < 3</code>",
    );
  });

  it("does not let escaped anchors open or close Markdown links", () => {
    const source = 'a <a href="doc">https://example.org</a> [x </a> [^n]](doc)\n\n[^n]: unused';
    expect(renderMarkdown(source, safeOptions).bodyHtml).toBe(
      '<p>a &lt;a href="doc"&gt;<a href="https://example.org">https://example.org</a>&lt;/a&gt; ' +
        '<a href="doc">x &lt;/a&gt; [^n]</a></p>\n',
    );
    expect(renderMarkdown(source, { ...safeOptions, rawHtml: "allow" }).bodyHtml).toContain(
      '<a href="doc">https://example.org</a>',
    );
  });

  it.each([
    ["[**詳細**](detail.html)", "<strong>詳細</strong>"],
    ["[詳細][ref]", "詳細"],
    ["<https://example.org>", "https://example.org"],
    ["==[詳細](detail.html)==", "<mark>詳細</mark>"],
    ["![図](img.png)", '<img src="img.png" alt="図">'],
    ["[[深い](deep.html)](detail.html)", "深い"],
    ["[![図](img.png) `code`](detail.html)", '<img src="img.png" alt="図"> <code>code</code>'],
    ["[\\[文字\\]](detail.html)", "[文字]"],
  ])("keeps only the outer anchor around %s", (inner, expected) => {
    const markdown = `[例 ${inner} 続き](main.html) [次](next.html)\n\n[ref]: detail.html`;
    expect(renderMarkdown(markdown, safeOptions).bodyHtml).toBe(
      `<p><a href="main.html">例 ${expected} 続き</a> <a href="next.html">次</a></p>\n`,
    );
  });

  it("uses visible heading and alt text only when raw HTML is allowed", () => {
    const source = "# **<em>題名</em>**<br>補足\n\n[移動](#題名-補足) ![<b>図</b>](a.png)";
    const allowed = renderMarkdown(source, { ...safeOptions, rawHtml: "allow" });
    expect(allowed.titleCandidate).toBe("題名 補足");
    expect(allowed.bodyHtml).toContain(
      '<h1 id="題名-補足"><strong><em>題名</em></strong><br>補足</h1>',
    );
    expect(allowed.bodyHtml).toContain('alt="図"');
    expect(renderMarkdown(source, safeOptions).titleCandidate).toBe("<em>題名</em><br>補足");
  });

  it("uses an independent Marked instance", () => {
    marked.setOptions({ gfm: false });
    try {
      expect(renderMarkdown("| a |\n| - |\n| b |", safeOptions).bodyHtml).toContain("<table>");
    } finally {
      marked.setOptions({ gfm: true });
    }
  });

  it("turns line breaks and unknown token shapes into safe title text", () => {
    expect(
      plainTextFromTokens([
        { type: "text", raw: "One", text: "One" },
        { type: "br", raw: "  \n" },
        { type: "text", raw: "Two", text: "Two" },
        { type: "custom", raw: "ignored" },
      ]),
    ).toBe("One Two");
  });
});

describe("Code block titles", () => {
  it("renders a lang:title fence as a titled figure", () => {
    const html = renderMarkdown("```html:sample\n<div>a</div>\n```", safeOptions).bodyHtml;
    expect(html).toContain(
      '<figure class="md2html-code-block"><figcaption>sample</figcaption>' +
        '<pre><code class="language-html">',
    );
    expect(html).toContain("&lt;div&gt;a&lt;/div&gt;");
    expect(html).not.toContain("language-html:sample");
  });

  it("preserves the same escaped code and trailing blank lines with or without a title", () => {
    const code = '\nconst x = "<&>";\n\n\n```';
    const plain = renderMarkdown("```js" + code, safeOptions).bodyHtml.trimEnd();
    const titled = renderMarkdown("```js:example" + code, safeOptions).bodyHtml;
    expect(titled).toContain(`<figcaption>example</figcaption>${plain}</figure>`);
  });

  it("keeps untitled fences on the default rendering", () => {
    const html = renderMarkdown(
      "```js\nconst a = 1;\n```\n\n```\nplain\n```",
      safeOptions,
    ).bodyHtml;
    expect(html).toContain('<pre><code class="language-js">');
    expect(html).toContain("<pre><code>plain");
    expect(html).not.toContain("md2html-code-block");
  });

  it("falls back to the default rendering when the title is empty", () => {
    const html = renderMarkdown("```js:\nconst a = 1;\n```", safeOptions).bodyHtml;
    expect(html).toContain("<pre><code");
    expect(html).not.toContain("md2html-code-block");
  });

  it("renders a title without a language and keeps extra colons in the title", () => {
    const titledOnly = renderMarkdown("```:sample\nx\n```", safeOptions).bodyHtml;
    expect(titledOnly).toContain("<figcaption>sample</figcaption><pre><code>");
    const multiColon = renderMarkdown("```js:a:b\nx\n```", safeOptions).bodyHtml;
    expect(multiColon).toContain('<figcaption>a:b</figcaption><pre><code class="language-js">');
  });

  it("escapes HTML in titles and code content", () => {
    const html = renderMarkdown(
      '```js:<script>alert(1)</script>\n<b>bold</b> & "quotes"\n```',
      safeOptions,
    ).bodyHtml;
    expect(html).toContain("<figcaption>&lt;script&gt;alert(1)&lt;/script&gt;</figcaption>");
    expect(html).toContain("&lt;b&gt;bold&lt;/b&gt; &amp;");
    expect(html).not.toContain("<script>");
  });

  it("parses code info strings", () => {
    expect(parseCodeInfo(undefined)).toBeUndefined();
    expect(parseCodeInfo("js")).toBeUndefined();
    expect(parseCodeInfo("js:")).toBeUndefined();
    expect(parseCodeInfo("js:   ")).toBeUndefined();
    expect(parseCodeInfo("html:sample")).toEqual({ language: "html", title: "sample" });
    expect(parseCodeInfo(":sample")).toEqual({ language: "", title: "sample" });
    expect(parseCodeInfo("js:a:b")).toEqual({ language: "js", title: "a:b" });
  });
});

describe("URL policy", () => {
  it.each([
    ["https://example.com", true],
    ["", false],
    ["HTTP://example.com", true],
    ["mailto:test@example.com", true],
    ["tel:+81-3-1234", true],
    ["/relative/path", true],
    ["relative/path", true],
    ["#fragment", true],
    ["./100%.html", true],
    ["./sample?value=%26%23x110000%3B", true],
    ["file&amp;#x3a;path", false],
    ["data&amp;#58;example", false],
    ["file&amp;colon;path", false],
    ["javascript:alert(1)", false],
    ["JaVaScRiPt:alert(1)", false],
    [" javaScript:alert(1)", false],
    ["java\nscript:alert(1)", false],
    ["java&#x0A;script&#58;alert(1)", false],
    ["javascript&colon;alert(1)", false],
    ["javascript&tab;:alert(1)", false],
    ["javascript&newline;:alert(1)", false],
    ["java%0ascript%3Aalert(1)", false],
    ["%256a%2561%2576%2561%2573%2563%2572%2569%2570%2574%253Aalert(1)", false],
    ["vbscript:msgbox(1)", false],
    ["data:text/html,boom", false],
    ["file:///tmp/secret", false],
  ])("validates link URL %s", (url, allowed) => {
    expect(allowedMarkdownUrl(url, "link")).toBe(allowed ? url : undefined);
  });

  it.each([
    ["https://example.com/image.png", true],
    ["relative/image.png", true],
    ["icons.svg#icon", true],
    ["#section", false],
    ["&#35;section", false],
    ["/relative/image.png", true],
    ["mailto:test@example.com", false],
    ["tel:+813", false],
    ["javascript:alert(1)", false],
    ["data:image/png;base64,aaa", false],
    ["file:///tmp/image.png", false],
  ])("validates image URL %s", (url, allowed) => {
    expect(allowedMarkdownUrl(url, "image")).toBe(allowed ? url : undefined);
  });

  it("keeps fragment links but falls back to alt text for fragment-only images", () => {
    expect(renderMarkdown("[章](#章) ![図](#章)", safeOptions).bodyHtml).toBe(
      '<p><a href="#章">章</a> 図</p>\n',
    );
  });

  it("encodes spaces in relative paths without double-encoding URLs or escaping attributes twice", () => {
    const source = "[議事録](<./Meeting Notes%20A.html?a=1&amp;b=2>) ![図](<images/図 1.png>)";
    expect(renderMarkdown(source, safeOptions).bodyHtml).toBe(
      '<p><a href="./Meeting%20Notes%20A.html?a=1&amp;b=2">議事録</a> <img src="images/図%201.png" alt="図"></p>\n',
    );
  });

  it.each([
    "java script:bad",
    "java&#32;script:bad",
    "./a\tb",
    "./a\nb",
    " ./a",
    "./a ",
    "https://bad host/",
  ])("keeps rejecting unsafe whitespace in %s", (url) => {
    expect(allowedMarkdownUrl(url, "link")).toBeUndefined();
    expect(allowedMarkdownUrl(url, "image")).toBeUndefined();
  });

  it("checks encoded schemes even when another percent escape is malformed", () => {
    const source = "[x](java%73cript:100%) ![alt](d%61ta:image/png,%ff) [doc](./100%25-%zz.html)";
    expect(renderMarkdown(source, safeOptions).bodyHtml).toBe(
      '<p>x alt <a href="./100%25-%zz.html">doc</a></p>\n',
    );
  });

  it("does not emit the repeatedly decoded scheme probe as a URL", () => {
    expect(allowedMarkdownUrl("?q=%252F&amp;name=A&amp;amp;B", "link")).toBe(
      "?q=%252F&name=A&amp;B",
    );
  });

  it("degrades unsafe Markdown URLs to their readable text", () => {
    const html = convertMdToHtml(
      "[visible](javascript:alert(1)) ![image alt](data:text/html,boom)",
      { defaultCss: false },
    ).toString();
    expect(html).toContain("visible image alt");
    expect(html).not.toMatch(/(?:href|src)="[^"]*(?:javascript|data|file):/iu);
  });
});
