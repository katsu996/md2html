import { test } from "vitest";
import { convertMdToHtml } from "../src/index.js";

const sentence = "When building and testing **example** projects, please run the `test` command. ";
for (const count of [1000, 2000, 4000]) {
  const lines = "This is a short line.\n".repeat(count);
  test(`non-GFM soft breaks: ${count} lines`, async ({ bench }) => {
    await bench(`non-GFM soft breaks: ${count} lines`, () => {
      convertMdToHtml(lines, { gfm: false, breaks: true }).toString();
    }).run();
  });
  const urls = "text https://example.org/ ".repeat(count);
  test(`GFM autolinks: ${count}`, async ({ bench }) => {
    await bench(`GFM autolinks: ${count}`, () => {
      convertMdToHtml(urls).toString();
    }).run();
  });
  const hardBreaks = "line  \n".repeat(count);
  test(`hard breaks: ${count}`, async ({ bench }) => {
    await bench(`hard breaks: ${count}`, () => {
      convertMdToHtml(hardBreaks).toString();
    }).run();
  });
  const markdown = sentence.repeat(count);
  test(`single paragraph: ${markdown.length} characters`, async ({ bench }) => {
    await bench(`single paragraph: ${markdown.length} characters`, () => {
      convertMdToHtml(markdown).toString();
    }).run();
  });
}
