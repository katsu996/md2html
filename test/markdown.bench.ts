import { bench } from "vitest";
import { convertMdToHtml } from "../src/index.js";

const sentence = "When building and testing **example** projects, please run the `test` command. ";
for (const count of [1000, 2000, 4000]) {
  const lines = "This is a short line.\n".repeat(count);
  bench(`non-GFM soft breaks: ${count} lines`, () => {
    convertMdToHtml(lines, { gfm: false, breaks: true }).toString();
  });
  const urls = "text https://example.org/ ".repeat(count);
  bench(`GFM autolinks: ${count}`, () => {
    convertMdToHtml(urls).toString();
  });
  const hardBreaks = "line  \n".repeat(count);
  bench(`hard breaks: ${count}`, () => {
    convertMdToHtml(hardBreaks).toString();
  });
  const markdown = sentence.repeat(count);
  bench(`single paragraph: ${markdown.length} characters`, () => {
    convertMdToHtml(markdown).toString();
  });
}
