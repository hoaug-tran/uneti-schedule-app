import { createHash, createPublicKey, verify } from "node:crypto";

const KEY_BYTES = { algorithm: 2, id: 8 };
const KEY_START = KEY_BYTES.algorithm + KEY_BYTES.id;
const PREHASHED = "ED";
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

const decodeLine = (encodedFile, line) =>
  Buffer.from(
    Buffer.from(encodedFile, "base64").toString("utf8").split("\n")[line] ?? "",
    "base64"
  );

export function isSignedBy(publicKey, installer, signature) {
  const key = decodeLine(publicKey, 1);
  const signed = decodeLine(signature, 1);
  const isSameKey = key
    .subarray(KEY_BYTES.algorithm, KEY_START)
    .equals(signed.subarray(KEY_BYTES.algorithm, KEY_START));
  const algorithm = signed.toString("latin1", 0, KEY_BYTES.algorithm);
  if (!key.length || !isSameKey || algorithm !== PREHASHED) return false;
  return verify(
    null,
    createHash("blake2b512").update(installer).digest(),
    createPublicKey({
      key: Buffer.concat([ED25519_SPKI_PREFIX, key.subarray(KEY_START)]),
      format: "der",
      type: "spki",
    }),
    signed.subarray(KEY_START)
  );
}
