const { build } = require("esbuild");
const { copyFile, mkdir } = require("node:fs/promises");
const path = require("node:path");

async function buildPlugin() {
  const output = process.argv[2] ? path.resolve(process.argv[2])
    : path.resolve(__dirname, "../../.obsidian/plugins/maple-slash");
  await mkdir(output, { recursive: true });
  await build({
    absWorkingDir: __dirname,
    entryPoints: { main: "index.cjs", styles: "styles.css" },
    bundle: true,
    format: "cjs",
    platform: "browser",
    target: "es2022",
    tsconfigRaw: { compilerOptions: { alwaysStrict: true } },
    external: ["obsidian", "@codemirror/*"],
    outdir: output,
  });
  await copyFile(path.join(__dirname, "manifest.json"), path.join(output, "manifest.json"));
  await copyFile(path.join(__dirname, "vendor/LICENSE-TableTune.txt"), path.join(output, "LICENSE-TableTune.txt"));
}

buildPlugin().catch(error => { console.error(error); process.exitCode = 1; });
