import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";

globalThis.localStorage = { getItem: () => null, setItem() {} };
const { i18nInstance: i18n } = await import("../app/utils/i18n.js");

const shared = new URL("../src-tauri/shared/i18n.json", import.meta.url);
const source = readFileSync(new URL("../app/utils/i18n.js", import.meta.url), "utf8");
const keys = [...new Set([...source.matchAll(/^\s{4}(\w+):/gm)].map(([, key]) => key))];

function translate(lang) {
  i18n.setLanguage(lang);
  return Object.fromEntries(keys.map((key) => [key, i18n.t(key)]));
}

test("the Rust app uses the same translations as the page", () => {
  const translations = { vi: translate("vi"), en: translate("en") };
  if (process.env.UPDATE_I18N)
    writeFileSync(shared, `${JSON.stringify(translations, null, 2)}\n`);
  assert.deepEqual(
    JSON.parse(readFileSync(shared, "utf8")),
    translations,
    "Run the tests with UPDATE_I18N=1 after changing app/utils/i18n.js"
  );
});
