import path from "node:path";
import { getStoreDir } from "./storePath.js";
import { readJson, writeJsonAtomic, eraseJson } from "./jsonStore.js";
import { getStudentId } from "./userStore.js";
import {
  captureSession,
  assertSession,
  invalidateSession,
} from "./sessionState.js";
import { CONFIG } from "../config.js";
const getPath = () => path.join(getStoreDir(), "schedules.json");
let queue = Promise.resolve();
function enqueue(fn) {
  const next = queue.catch(() => {}).then(fn);
  queue = next;
  return next;
}
async function loadEnvelope(owner) {
  const saved = await readJson(getPath());
  return saved?.owner === owner && saved?.schema === 1
    ? (saved.weeks ?? {})
    : {};
}
// Every sync replaces all weeks and leaves out those without classes.
function freeWeekBetween(weeks, key) {
  const busy = Object.keys(weeks)
    .filter((week) => weeks[week]?.data?.length)
    .sort();
  if (!(busy[0] < key && key < busy.at(-1))) return null;
  return {
    week_start: new Date(`${key}T00:00:00`).toISOString(),
    data: [],
    updated_at: weeks[busy.at(-1)].updated_at,
  };
}
export async function loadScheduleAsync(key) {
  const snapshot = captureSession();
  const owner = await getStudentId();
  if (!owner) return null;
  const weeks = await loadEnvelope(owner);
  assertSession(snapshot);
  const entry = weeks[key] ?? freeWeekBetween(weeks, key);
  if (
    !entry ||
    !Array.isArray(entry.data) ||
    !Number.isFinite(entry.updated_at)
  )
    return null;
  const age = Date.now() - entry.updated_at;
  if (age < 0 || age > CONFIG.SCHEDULE_CACHE_MAX_AGE_MS) return null;
  return { ...entry, stale: age > CONFIG.SCHEDULE_CACHE_TTL_MS };
}
export async function loadAllSchedulesAsync() {
  const snapshot = captureSession();
  const owner = await getStudentId();
  if (!owner) return null;
  const weeks = await loadEnvelope(owner);
  assertSession(snapshot);
  const now = Date.now();
  const validWeeks = {};
  for (const [key, entry] of Object.entries(weeks)) {
    if (
      entry &&
      Array.isArray(entry.data) &&
      Number.isFinite(entry.updated_at)
    ) {
      const age = now - entry.updated_at;
      if (age >= 0 && age <= CONFIG.SCHEDULE_CACHE_MAX_AGE_MS) {
        validWeeks[key] = { ...entry, stale: age > CONFIG.SCHEDULE_CACHE_TTL_MS };
      }
    }
  }
  return validWeeks;
}
export function saveAllSchedules(
  batch,
  { owner, snapshot = captureSession(), replace = false } = {}
) {
  return enqueue(async () => {
    assertSession(snapshot);
    const current = await getStudentId();
    if (!current || (owner && owner !== current))
      throw new Error("Session owner changed");
    const previous = replace ? {} : await loadEnvelope(current);
    const weeks = { ...previous, ...batch };
    for (const [key, value] of Object.entries(weeks)) {
      if (
        !Number.isFinite(value?.updated_at) ||
        Date.now() - value.updated_at > CONFIG.SCHEDULE_CACHE_MAX_AGE_MS
      )
        delete weeks[key];
    }
    await writeJsonAtomic(
      getPath(),
      { schema: 1, owner: current, weeks },
      { guard: () => assertSession(snapshot) }
    );
  });
}
export function deleteAllSchedules() {
  invalidateSession();
  return enqueue(() => eraseJson(getPath()));
}
export async function closeDatabase() {
  await queue;
}
