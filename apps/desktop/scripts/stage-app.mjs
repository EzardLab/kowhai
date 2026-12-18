import { chmod, cp, mkdir, readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const desktopDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const stageDir = join(desktopDir, "dist", "stage");
const stagedPty = join(desktopDir, "dist", "node-pty");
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

async function stageNodePty() {
  const source = await realpath(join(desktopDir, "node_modules", "node-pty"));
  const keep = (path) => !path.endsWith(".pdb") && !path.endsWith(".test.js") && !path.endsWith(".map");
  await rm(stagedPty, { recursive: true, force: true });
  await mkdir(stagedPty, { recursive: true });
  for (const entry of ["package.json", "LICENSE", "lib"]) {
    await cp(join(source, entry), join(stagedPty, entry), { recursive: true, filter: keep });
  }
  if (process.platform === "linux") {
    const built = join("build", "Release", "pty.node");
    await requireFile(join(source, built), "Run pnpm install with python3, make and g++ available, so node-pty can build.");
    await mkdir(join(stagedPty, "build", "Release"), { recursive: true });
    await cp(join(source, built), join(stagedPty, built));
    return;
  }
  const folders = (await readdir(join(source, "prebuilds"))).filter((name) => name.startsWith(process.platform === "win32" ? "win32-x64" : `${process.platform}-`));
  for (const folder of folders) {
    await cp(join(source, "prebuilds", folder), join(stagedPty, "prebuilds", folder), { recursive: true, filter: keep });
    if (process.platform === "darwin") {
      await chmod(join(stagedPty, "prebuilds", folder, "spawn-helper"), 0o755);
    }
  }
}

const desktopPackage = JSON.parse(await readFile(join(desktopDir, "package.json"), "utf8"));
const stagedPackage = {
  name: "kowhai",
  productName: "Kowhai",
  version: desktopPackage.version,
  description: "Desktop paper library where people and AI agents read, annotate and review papers together.",
  author: { name: "Kowhai contributors" },
  homepage: "https://github.com/EzardLab/kowhai",
  license: desktopPackage.license,
  desktopName: "kowhai.desktop",
  main: mainEntry.split("\\").join("/"),
};

await rm(stageDir, { recursive: true, force: true });
await mkdir(join(stageDir, "build"), { recursive: true });
await cp(join(desktopDir, "out"), join(stageDir, "out"), { recursive: true });
await cp(join(desktopDir, "build", "icon.png"), join(stageDir, "build", "icon.png"));
await writeFile(join(stageDir, "package.json"), `${JSON.stringify(stagedPackage, null, 2)}\n`);
await stageNodePty();
console.log(`Staged the app for packaging in ${stageDir}`);
