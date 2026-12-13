#!/usr/bin/env node
import { argv, stdout } from "node:process";
import { runCli } from "./cli.ts";

stdout.write(`${runCli(argv.slice(2))}\n`);
