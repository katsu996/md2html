import { existsSync, readFileSync, writeFileSync } from "node:fs";
import manifest from "../package.json" with { type: "json" };

const path = "coverage/coverage-summary.json";
if (!existsSync(path)) {
  throw new Error(
    "coverage-summary.json が見つかりません。先に pnpm run test:coverage を実行してください。",
  );
}

const { total } = JSON.parse(readFileSync(path, "utf8"));
const metrics = ["lines", "statements", "branches", "functions"].map((name) => {
  const metric = total[name];
  return metric.total === 0 ? "—" : `${metric.covered}/${metric.total} (${metric.pct.toFixed(2)}%)`;
});
const markdown = [
  "## Coverage summary",
  "",
  "| Package | Lines | Statements | Branches | Functions |",
  "| --- | --- | --- | --- | --- |",
  `| ${manifest.name} | ${metrics.join(" | ")} |`,
  "",
].join("\n");

writeFileSync("coverage/summary.md", markdown, "utf8");
process.stdout.write(markdown);
