import { execFileSync } from "node:child_process";
import fs from "node:fs";
import https from "node:https";
import path from "node:path";
import { respond, STUDENT_ID } from "../golden/student.js";

const FIXTURE_MONDAY = Date.UTC(2025, 10, 10);
const DAY_MS = 24 * 60 * 60 * 1000;
const TOKEN_LIFETIME_S = 60 * 60;
const DATE_FIELDS = [
  "NgayBatDau",
  "TC_SV_KetQuaHocTap_LichThiSinhVien_NgayThi",
];

const LOGIN_PAGE = `<!doctype html><title>UNETI giả</title><h1>Đăng nhập</h1><script>
  fetch("https://example.com/").catch(() => {});
  setTimeout(() => localStorage.setItem("persist:root", JSON.stringify({
    auth: JSON.stringify({
      isAuthenticated: true,
      currentUser: { MaSinhVien: "${STUDENT_ID}", KhoaHoc: "2023", NganhHoc: "Công nghệ thông tin" },
    }),
  })), 800);
</script>`;

function createCertificate(dir) {
  const key = path.join(dir, "key.pem");
  const cert = path.join(dir, "cert.pem");
  const subject = "/CN=support.uneti.edu.vn";
  execFileSync(
    process.env.OPENSSL || "openssl",
    `req -x509 -newkey rsa:2048 -nodes -days 1 -keyout ${key} -out ${cert} -subj ${subject}`.split(" "),
    { stdio: "ignore", env: { ...process.env, MSYS_NO_PATHCONV: "1" } }
  );
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
}

function createToken() {
  const expiry = Math.floor(Date.now() / 1000) + TOKEN_LIFETIME_S;
  const payload = Buffer.from(JSON.stringify({ exp: expiry }));
  return `e30.${payload.toString("base64url")}.signature`;
}

function thisMonday() {
  const today = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const day = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return day - ((today.getUTCDay() + 6) % 7) * DAY_MS;
}

function moveToThisWeek(row) {
  const moved = { ...row };
  for (const field of DATE_FIELDS.filter((name) => row[name])) {
    const day = Date.parse(`${row[field].slice(0, 10)}T00:00:00Z`);
    const shifted = new Date(day - FIXTURE_MONDAY + thisMonday());
    moved[field] = shifted.toISOString().slice(0, 10) + row[field].slice(10);
  }
  return moved;
}

export async function startUnetiServer(dir) {
  const server = { token: createToken(), isSessionExpired: false, requests: [] };
  const listener = https.createServer(createCertificate(dir), (req, res) => {
    if (req.headers.host.startsWith("support.")) {
      res.setHeader("Set-Cookie", `access_token=${server.token}; Path=/; Secure; HttpOnly`);
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(LOGIN_PAGE);
    }
    const url = `https://${req.headers.host}${req.url}`;
    server.requests.push(url);
    const isSignedIn = req.headers.cookie?.includes(`access_token=${server.token}`);
    if (!isSignedIn || server.isSessionExpired) return res.writeHead(401).end();
    const { body } = respond({ endpoint: url });
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ body: body.map(moveToThisWeek) }));
  });
  await new Promise((resolve) => listener.listen(0, "127.0.0.1", resolve));
  server.port = listener.address().port;
  server.close = () => {
    listener.closeAllConnections();
    listener.close();
  };
  return server;
}
