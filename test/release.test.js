import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { prepareRelease } from "../scripts/release/prepare.js";
import { isSignedBy } from "../scripts/release/signature.js";

const DATE = "2026-12-29T00:00:00.000Z";
const KEY_ID = Buffer.from("01020304", "hex").toString("latin1").repeat(2);
const INSTALLER = Buffer.from("installer");

const minisign = (algorithm, content) => {
  const line = Buffer.concat([
    Buffer.from(algorithm + KEY_ID, "latin1"),
    content,
  ]).toString("base64");
  return Buffer.from(`untrusted comment: test\n${line}\n`).toString("base64");
};

function signInstaller(installer) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const rawKey = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  const hash = createHash("blake2b512").update(installer).digest();
  return {
    pubkey: minisign("Ed", rawKey),
    signature: minisign("ED", sign(null, hash, privateKey)),
  };
}

function createProject(t, pubkey, signature) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "uneti-release-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bundle = path.join(root, "src-tauri/target/release/bundle/nsis");
  fs.mkdirSync(bundle, { recursive: true });
  const write = (name, content) => fs.writeFileSync(path.join(root, name), content);
  write("package.json", JSON.stringify({ version: "2.0.0" }));
  write("CHANGELOG.md", "## [2.0.0]\n- Bản mới\n");
  write(
    "src-tauri/tauri.conf.json",
    JSON.stringify({ productName: "Widget", plugins: { updater: { pubkey } } })
  );
  fs.writeFileSync(path.join(bundle, "Widget_2.0.0_x64-setup.exe"), INSTALLER);
  fs.writeFileSync(path.join(bundle, "Widget_2.0.0_x64-setup.exe.sig"), signature);
  return root;
}

test("accepts only installers signed with the published key", () => {
  const { pubkey, signature } = signInstaller(INSTALLER);
  assert.equal(isSignedBy(pubkey, INSTALLER, signature), true);
  assert.equal(isSignedBy(pubkey, Buffer.from("changed"), signature), false);
  assert.equal(isSignedBy(signInstaller(INSTALLER).pubkey, INSTALLER, signature), false);
  assert.equal(isSignedBy("", INSTALLER, signature), false);
});

test("describes the installer for both the Electron and Tauri updaters", (t) => {
  const { pubkey, signature } = signInstaller(INSTALLER);
  const root = createProject(t, pubkey, signature);
  const name = prepareRelease(root, DATE);
  assert.equal(name, "uneti-schedule-widget-2.0.0-setup.exe");
  const read = (file) => fs.readFileSync(path.join(root, "dist", file), "utf8");
  const sha512 = createHash("sha512").update(INSTALLER).digest("base64");
  assert.match(read("latest.yml"), /^version: 2\.0\.0\nfiles:\n {2}- url: uneti-/);
  assert.ok(read("latest.yml").includes(`path: ${name}\nsha512: ${sha512}\n`));
  assert.deepEqual(JSON.parse(read("latest.json")), {
    version: "2.0.0",
    notes: "- Bản mới\n",
    pub_date: DATE,
    platforms: {
      "windows-x86_64": {
        signature,
        url: `https://github.com/hoaug-tran/uneti-schedule-app/releases/download/v2.0.0/${name}`,
      },
    },
  });
});

test("refuses to release without a matching key", (t) => {
  const root = createProject(t, "", signInstaller(INSTALLER).signature);
  assert.throws(() => prepareRelease(root, DATE), /not signed/);
});
