// Puts the cards' script and the MCP Apps library it uses inside the page, so
// AI apps get one file with nothing else to load. Runs before every deploy.
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";

const { outputFiles } = await build({
  entryPoints: ["src/cards/cards.js"],
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
  write: false,
});
// "</script" inside the code would end the script early.
const script = outputFiles[0].text.replaceAll("</script", "<\\/script");
const page = await readFile("src/cards/page.html", "utf8");
const mark = "/* cards.js goes here, see build-cards.mjs */";
if (!page.includes(mark)) throw new Error("No place for the script in page.html");
await writeFile("src/cards/built.html", page.replace(mark, () => script));
