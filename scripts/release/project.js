import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const DIST = "dist";
export const PUBLIC_KEY = "src/app/updater/public.key";
export const RELEASE_NOTES = `${DIST}/release-notes.md`;

export const isMain = (url) =>
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(url);

export function readVersion(root) {
  const manifest = fs.readFileSync(path.join(root, "Cargo.toml"), "utf8");
  const version = /^\[package\][^[]*?^version = "([^"]+)"/ms.exec(manifest)?.[1];
  if (!version) throw new Error("Cargo.toml has no package version");
  return version;
}

export const installerName = (version) => `uneti-schedule-widget-${version}-setup.exe`;
