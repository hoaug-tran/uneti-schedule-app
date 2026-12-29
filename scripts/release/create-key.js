import fs from "node:fs";
import path from "node:path";
import { PUBLIC_KEY, ROOT, isMain } from "./project.js";
import { createKeys } from "./signature.js";

export function saveKeys(root, privateKeyFile) {
  const publicKeyFile = path.join(root, PUBLIC_KEY);
  if (fs.readFileSync(publicKeyFile, "utf8").trim())
    throw new Error("The app already has a public key; a new one would block its updates");
  const { privateKey, publicKey } = createKeys();
  fs.writeFileSync(privateKeyFile, privateKey, { flag: "wx", mode: 0o600 });
  fs.writeFileSync(publicKeyFile, publicKey);
}

if (isMain(import.meta.url)) {
  const [file] = process.argv.slice(2);
  if (!file) throw new Error("Usage: npm run release:key -- <private key file>");
  saveKeys(ROOT, file);
  console.log(`Saved the private key to ${file} and the public key to ${PUBLIC_KEY}`);
}
