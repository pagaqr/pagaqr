#!/usr/bin/env node
import { runCheck } from "./index.js";

void runCheck(process.argv.slice(2)).then((code) => {
  process.exitCode = code;
});
