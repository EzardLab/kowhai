import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const folder = new URL("../test/fixtures/doi-org/", import.meta.url);
const userAgent = "Kowhai/0.0 (https://github.com/EzardShih/kowhai)";

for (const name of (await readdir(folder)).filter((file) => file.endsWith(".json"))) {
  const path = join(folder.pathname, name);
  const old = JSON.parse(await readFile(path, "utf8"));
  const response = await fetch(old.url, { headers: { accept: old.accept, "user-agent": userAgent }, redirect: "follow" });
  const body = await response.text();
  const record = {
    url: old.url,
    accept: old.accept,
    status: response.status,
    contentType: response.headers.get("content-type") ?? "",
    body,
    recordedAt: new Date().toISOString().slice(0, 10),
    source: "recorded",
  };
  await writeFile(path, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`${name}: ${response.status}`);
}
