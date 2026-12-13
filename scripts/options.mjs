#!/usr/bin/env zx
// @ts-check
import "zx/globals";

import * as fs from "fs/promises";

const configPath = path.resolve("scripts/graphile.config.docs.mts");
const output =
  await $`yarn graphile config options worker --config ${configPath} --mode docusaurus`;
const optionsMd = output.stdout
  .trim()
  .replace(/\(https:\/\/worker\.graphile\.org\//g, "(/");
if (!optionsMd) {
  throw new Error("No Worker options found in the generated reference");
}

// Load the config.md doc file and replace the part between the comment tags
const configMd = await fs.readFile("website/docs/config.md", "utf8");
const START = "<!--BEGIN:OPTIONS-->";
const END = "<!--END:OPTIONS-->";
const start = configMd.indexOf(START);
const end = configMd.indexOf(END);
if (start < 0 || end <= start) {
  throw new Error(`Invalid format for start/end!`);
}
const newMd =
  configMd.substring(0, start + START.length) +
  "\n" +
  optionsMd +
  "\n" +
  configMd.slice(end);

// Write this file back out again
await fs.writeFile("website/docs/config.md", newMd);

// And finally prettify it
await $`prettier --write website/docs/config.md`;

console.log("Done");
