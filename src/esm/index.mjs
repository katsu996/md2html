// Node 23+ adds a synthetic "module.exports" name to wildcard CJS re-exports.
export {
  convertMdToHtml,
  convertMarkdownFile,
  generateIndex,
  HtmlDocument,
  Md2HtmlError,
  DEFAULT_CSS,
} from "./index.cjs";
