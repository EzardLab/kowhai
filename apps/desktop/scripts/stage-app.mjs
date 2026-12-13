import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const desktopDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const stageDir = join(desktopDir, "dist", "stage");
const mainEntry = join("out", "main", "index.js");

async function requireFile(path, hint) {
  try {
    await stat(path);
  } catch {
    throw new Error(`${path} is missing. ${hint}`);
  }
}

await requireFile(join(desktopDir, mainEntry), "Run electron-vite build first.");
await requireFile(join(desktopDir, "build", "icon.png"), "The app icon belongs in build/icon.png.");

const desktopPackage = JSON.parse(await readFile(join(desktopDir, "package.json"), "utf8"));
const stagedPackage = {
  name: "kowhai",
  productName: "Kowhai",
  version: desktopPackage.version,
  description: "Desktop paper library where people and AI agents read, annotate and review papers together.",
  author: { name: "Kowhai contributors" },
  homepage: "https://github.com/EzardShih/kowhai",
  license: desktopPackage.license,
  desktopName: "kowhai.desktop",
  main: mainEntry.split("\\").join("/"),
};

await rm(stageDir, { recursive: true, force: true });
await mkdir(join(stageDir, "build"), { recursive: true });
await cp(join(desktopDir, "out"), join(stageDir, "out"), { recursive: true });
await cp(join(desktopDir, "build", "icon.png"), join(stageDir, "build", "icon.png"));
await writeFile(join(stageDir, "package.json"), `${JSON.stringify(stagedPackage, null, 2)}\n`);
console.log(`Staged the app for packaging in ${stageDir}`);
