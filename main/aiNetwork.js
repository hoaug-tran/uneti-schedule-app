import { session } from "electron";

export function fetchAi(url, options) {
  return session.fromPartition("ai-network", { cache: false }).fetch(url, {
    ...options,
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
  });
}
