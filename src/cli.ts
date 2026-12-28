#!/usr/bin/env node

import { runCli } from "./cli/run.js";

// A pipe can close after write() returns, outside runCli's try/catch.
process.stdout.on("error", (error: NodeJS.ErrnoException) => {
  process.exitCode = 1;
  if (error.code !== "EPIPE") process.stderr.write("md2html: error: Cannot write standard output.\n");
});

const code = await runCli(process.argv.slice(2));
if (code !== 0) process.exitCode = code;
