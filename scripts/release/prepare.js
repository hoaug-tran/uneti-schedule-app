import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeReleaseNotes } from "./notes.js";
import { isSignedBy } from "./signature.js";

const DOWNLOADS =
  "https://github.com/hoaug-tran/uneti-schedule-app/releases/download";
const PLATFORM = "windows-x86_64";
const BUNDLE_DIR = "src-tauri/target/release/bundle/nsis";

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

export function electronManifest({ version, name, installer, date }) {
  const sha512 = createHash("sha512").update(installer).digest("base64");
  return [
    `version: ${version}`,
    "files:",
    `  - url: ${name}`,
    `    sha512: ${sha512}`,
    `    size: ${installer.length}`,
    `path: ${name}`,
    `sha512: ${sha512}`,
    `releaseDate: '${date}'`,
    "",
  ].join("\n");
}

export function tauriManifest({ version, name, signature, notes, date }) {
  const url = `${DOWNLOADS}/v${version}/${name}`;
  return {
    version,
    notes,
    pub_date: date,
    platforms: { [PLATFORM]: { signature, url } },
  };
}

export function prepareRelease(root, date = new Date().toISOString()) {
  const { productName, plugins } = readJson(
    path.join(root, "src-tauri/tauri.conf.json")
  );
  const version = writeReleaseNotes(root);
  const built = path.join(
    root,
    BUNDLE_DIR,
    `${productName}_${version}_x64-setup.exe`
  );
  const installer = fs.readFileSync(built);
  const signature = fs.readFileSync(`${built}.sig`, "utf8");
  if (!isSignedBy(plugins.updater.pubkey, installer, signature))
    throw new Error("The installer is not signed with the key in tauri.conf.json");

  const dist = path.join(root, "dist");
  const name = `uneti-schedule-widget-${version}-setup.exe`;
  const notes = fs.readFileSync(path.join(dist, "release-notes.md"), "utf8");
  const release = { version, name, installer, signature, notes, date };
  fs.writeFileSync(path.join(dist, name), installer);
  fs.writeFileSync(path.join(dist, "latest.yml"), electronManifest(release));
  fs.writeFileSync(
    path.join(dist, "latest.json"),
    JSON.stringify(tauriManifest(release), null, 2)
  );
  return name;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  console.log(`Prepared ${prepareRelease(root)}`);
}
