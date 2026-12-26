import { bench } from "vitest";
import { convertMdToHtml } from "../src/index.js";

const sentence = "When building and testing **example** projects, please run the `test` command. ";
for (const count of [1000, 2000, 4000]) {
  const lines = "This is a short line.\n".repeat(count);
  bench(`non-GFM soft breaks: ${count} lines`, () => {
    convertMdToHtml(lines, { gfm: false, breaks: true }).toString();
  });
  const markdown = sentence.repeat(count);
  bench(`single paragraph: ${markdown.length} characters`, () => {
    convertMdToHtml(markdown).toString();
  });
}
