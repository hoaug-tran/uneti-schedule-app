import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DIST, ROOT, installerName, isMain, readVersion } from "./project.js";

const COMPILER = "NSIS/makensis.exe";
const BINARY = "target/release/uneti-schedule-widget.exe";
const VISUAL_C_RUNTIME = "VCRUNTIME140";

function findCompiler() {
  const compilers = [
    process.env.MAKENSIS,
    ...[process.env["ProgramFiles(x86)"], process.env.ProgramFiles]
      .filter(Boolean)
      .map((dir) => path.join(dir, COMPILER)),
  ];
  const compiler = compilers.find((file) => file && fs.existsSync(file));
  if (!compiler) throw new Error("NSIS is missing: install it or set MAKENSIS");
  return compiler;
}

function assertSelfContained(binary) {
  if (fs.readFileSync(binary).includes(VISUAL_C_RUNTIME)) {
    throw new Error(`${binary} needs ${VISUAL_C_RUNTIME}, which a clean Windows lacks`);
  }
}

export function buildInstaller(root) {
  const run = (program, args) =>
    execFileSync(program, args, { cwd: root, stdio: "inherit" });
  const version = readVersion(root);
  const output = path.join(root, DIST, installerName(version));
  const compiler = findCompiler();
  run("cargo", ["build", "--release", "--locked"]);
  assertSelfContained(path.join(root, BINARY));
  fs.mkdirSync(path.dirname(output), { recursive: true });
  run(compiler, [
    "/WX",
    "/V2",
    "/INPUTCHARSET",
    "UTF8",
    `/DVERSION=${version}`,
    `/DOUTPUT=${output}`,
    "installer/installer.nsi",
  ]);
  return output;
}

if (isMain(import.meta.url)) console.log(`Built ${buildInstaller(ROOT)}`);
