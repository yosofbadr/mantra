// Writes the key tables in docs/keys.md from the source, so the docs can't
// fall behind.
//
//   node tools/key_tables.mjs            update docs/keys.md
//   node tools/key_tables.mjs --check    fail if it's out of date
import { readFileSync, writeFileSync } from "node:fs";
import { DEFAULT_VIM_KEYS } from "../src/mantra/keys.sys.mjs";
import { DESCRIPTIONS } from "../src/mantra/descriptions.sys.mjs";

const root = new URL("../", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");

// commands.sys.mjs imports Firefox modules, so Node can't load it. Its two
// key tables are plain objects.
const commands = read("src/mantra/commands.sys.mjs");
const table = name => {
  const found = commands.match(new RegExp(`export const ${name} = Object\\.freeze\\((\\{[\\s\\S]*?\\n\\})\\);`));
  if (!found) throw new Error(`No ${name} in commands.sys.mjs`);
  return new Function(`return ${found[1]}`)();
};
const GROUPS = table("GROUPS");
const CHORDS = table("DEFAULT_KEYS");

const missing = new Set();
const code = text => (text.includes("`") ? `\`\` ${text} \`\`` : `\`${text}\``).replaceAll("|", "\\|");
const row = (keys, id) => {
  if (!DESCRIPTIONS[id]) missing.add(id);
  return `| ${code(keys)} | ${DESCRIPTIONS[id]?.replaceAll("|", "\\|")} | \`${id}\` |`;
};
const rows = entries => ["| Keys | What it does | Command id |", "|---|---|---|", ...entries.map(([keys, id]) => row(keys, id))].join("\n");

const all = Object.entries(CHORDS).map(([keys, id]) => [keys === " " ? "Space" : keys, id]);
// Digits come first in an object, so put them after the other single keys.
const single = all.filter(([keys]) => !keys.includes(" ")).sort((a, b) => /^\d$/.test(a[0]) - /^\d$/.test(b[0]));
const chords = [`### Single keys\n\n${rows(single)}`];
for (const [prefix, name] of Object.entries(GROUPS)) {
  const entries = all.filter(([keys]) => keys.startsWith(prefix + " "));
  if (entries.length) chords.push(`### ${code(prefix)} ${name}\n\n${rows(entries)}`);
}

const parts = { chords: chords.join("\n\n"), vim: rows(Object.entries(DEFAULT_VIM_KEYS)) };
const before = read("docs/keys.md");
let after = before;
for (const [name, text] of Object.entries(parts)) {
  const block = new RegExp(`(<!-- ${name}:start[^>]*-->\\n)[\\s\\S]*?(\\n<!-- ${name}:end -->)`);
  if (!block.test(after)) throw new Error(`docs/keys.md has no ${name} block`);
  after = after.replace(block, (_, start, end) => start + "\n" + text + "\n" + end);
}
if (missing.size) {
  console.error(`No description in descriptions.sys.mjs for: ${[...missing].join(", ")}`);
  process.exit(1);
}
if (after === before) {
  console.log("docs/keys.md is up to date.");
} else if (process.argv.includes("--check")) {
  console.error("docs/keys.md is out of date. Run: node tools/key_tables.mjs");
  process.exit(1);
} else {
  writeFileSync(new URL("docs/keys.md", root), after);
  console.log("Updated docs/keys.md.");
}
