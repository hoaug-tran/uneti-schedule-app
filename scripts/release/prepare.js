import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { extractReleaseNotes } from "./notes.js";
import {
  DIST,
  PUBLIC_KEY,
  RELEASE_NOTES,
  ROOT,
  installerName,
  isMain,
  readVersion,
} from "./project.js";
import { signInstaller } from "./signature.js";

const DOWNLOADS = "https://github.com/hoaug-tran/uneti-schedule-app/releases/download";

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

export function prepareRelease(root, privateKey, date = new Date().toISOString()) {
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
  const write = (file, content) => fs.writeFileSync(path.join(root, file), content);
  const version = readVersion(root);
  const notes = extractReleaseNotes(read("CHANGELOG.md"), version);
  const name = installerName(version);
  const installer = fs.readFileSync(path.join(root, DIST, name));
  const publicKey = read(PUBLIC_KEY);
  const release = { version, name, installer, date };
  const signature = signInstaller({ ...release, privateKey, publicKey });
  const url = `${DOWNLOADS}/v${version}/${name}`;

  write(RELEASE_NOTES, notes);
  write(`${DIST}/latest.yml`, electronManifest(release));
  write(`${DIST}/latest.json`, JSON.stringify({ version, date, url, signature }, null, 2));
  return name;
}

if (isMain(import.meta.url)) {
  const { UPDATE_SIGNING_KEY } = process.env;
  if (!UPDATE_SIGNING_KEY) throw new Error("UPDATE_SIGNING_KEY is not set");
  console.log(`Prepared ${prepareRelease(ROOT, UPDATE_SIGNING_KEY)}`);
}
