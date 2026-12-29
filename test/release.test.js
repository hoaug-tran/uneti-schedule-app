import assert from "node:assert/strict";
import { createHash, createPrivateKey } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { saveKeys } from "../scripts/release/create-key.js";
import { prepareRelease } from "../scripts/release/prepare.js";
import { PUBLIC_KEY, ROOT, installerName, readVersion } from "../scripts/release/project.js";
import { createKeys } from "../scripts/release/signature.js";

const DATE = "2026-12-29T00:00:00.000Z";
const VERSION = "2.0.1";
const INSTALLER = "installer";
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

const testKeys = (seed) =>
  createKeys(
    createPrivateKey({
      key: Buffer.concat([ED25519_PKCS8_PREFIX, Buffer.alloc(32, seed)]),
      format: "der",
      type: "pkcs8",
    }),
    Buffer.alloc(8, seed)
  );

function createProject(t, publicKey) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "uneti-release-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const files = {
    "Cargo.toml": `[package]\nname = "x"\nversion = "${VERSION}"\n\n[dependencies]\nversion = "9"\n`,
    "CHANGELOG.md": `## [${VERSION}]\n- Bản mới\n`,
    [PUBLIC_KEY]: publicKey,
    [`dist/${installerName(VERSION)}`]: INSTALLER,
  };
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  }
  return root;
}

test("describes the installer for the old and the new updater", (t) => {
  const { privateKey, publicKey } = testKeys(1);
  const root = createProject(t, publicKey);
  const name = prepareRelease(root, privateKey, DATE);
  const read = (file) => fs.readFileSync(path.join(root, "dist", file), "utf8");
  const sha512 = createHash("sha512").update(INSTALLER).digest("base64");
  assert.equal(name, "uneti-schedule-widget-2.0.1-setup.exe");
  assert.equal(read("release-notes.md"), "- Bản mới\n");
  assert.match(read("latest.yml"), /^version: 2\.0\.1\nfiles:\n {2}- url: uneti-/);
  assert.ok(read("latest.yml").includes(`path: ${name}\nsha512: ${sha512}\n`));

  const golden = path.join(ROOT, "tests/golden/update-release.json");
  assert.deepEqual(
    { publicKey, release: JSON.parse(read("latest.json")) },
    JSON.parse(fs.readFileSync(golden, "utf8"))
  );
});

test("refuses to release without the matching key", (t) => {
  const { privateKey } = testKeys(1);
  for (const publicKey of ["", testKeys(2).publicKey]) {
    const root = createProject(t, publicKey);
    assert.throws(() => prepareRelease(root, privateKey, DATE), /does not match/);
  }
});

test("never replaces a key that is already in use", (t) => {
  const root = createProject(t, "");
  const file = path.join(root, "private.pem");
  saveKeys(root, file);
  const publicKey = fs.readFileSync(path.join(root, PUBLIC_KEY), "utf8");
  assert.ok(prepareRelease(root, fs.readFileSync(file, "utf8"), DATE));
  assert.throws(() => saveKeys(root, path.join(root, "other.pem")), /already has/);
  assert.equal(fs.readFileSync(path.join(root, PUBLIC_KEY), "utf8"), publicKey);
});

test("the changelog describes the current version", () => {
  const changelog = fs.readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8");
  assert.ok(changelog.includes(`## [${readVersion(ROOT)}]`));
});
