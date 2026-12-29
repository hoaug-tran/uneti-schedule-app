import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign,
} from "node:crypto";

const KEY_TYPE = Buffer.from("Ed");
const PREHASHED = Buffer.from("ED");
const KEY_ID_BYTES = 8;
const RAW_KEY_BYTES = 32;

const rawPublicKey = (privateKey) =>
  createPublicKey(privateKey)
    .export({ format: "der", type: "spki" })
    .subarray(-RAW_KEY_BYTES);

function encodePublicKey(privateKey, id) {
  const key = Buffer.concat([KEY_TYPE, id, rawPublicKey(privateKey)]).toString("base64");
  return `untrusted comment: UNETI Schedule Widget\n${key}\n`;
}

function readKeyId(publicKey) {
  const key = Buffer.from(publicKey.split("\n")[1] ?? "", "base64");
  return key.subarray(KEY_TYPE.length, KEY_TYPE.length + KEY_ID_BYTES);
}

export function createKeys(
  privateKey = generateKeyPairSync("ed25519").privateKey,
  id = randomBytes(KEY_ID_BYTES)
) {
  return {
    privateKey: privateKey.export({ format: "pem", type: "pkcs8" }),
    publicKey: encodePublicKey(privateKey, id),
  };
}

export function signInstaller({ installer, name, version, date, privateKey, publicKey }) {
  const key = createPrivateKey(privateKey);
  const id = readKeyId(publicKey);
  if (encodePublicKey(key, id) !== publicKey)
    throw new Error("The signing key does not match the public key in the app");
  const hash = createHash("blake2b512").update(installer).digest();
  const signature = sign(null, hash, key);
  const seconds = Math.floor(Date.parse(date) / 1000);
  const comment = `timestamp:${seconds}\tfile:${name}\tversion:${version}`;
  const signed = sign(null, Buffer.concat([signature, Buffer.from(comment)]), key);
  return [
    "untrusted comment: UNETI Schedule Widget",
    Buffer.concat([PREHASHED, id, signature]).toString("base64"),
    `trusted comment: ${comment}`,
    signed.toString("base64"),
    "",
  ].join("\n");
}
