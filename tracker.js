// Pure logic for the step tracker. No React and no phone APIs in here,
// so it can be tested with plain Node (see tracker.test.js).

const VEHICLE_SPEED_MPS = 3.3; // about 12 km/h: faster than most people can sustain on foot
const SPEED_WINDOW = 3; // average the last few GPS readings to smooth out jitter
const SPEED_MAX_AGE_MS = 15000; // speed readings older than this are ignored
const KCAL_PER_STEP = 0.04; // rough average; the real value depends on weight and pace

// Local calendar day as YYYY-MM-DD, so "today" follows the user's timezone.
function dayKey(date = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

// The last n day keys, newest first, starting from `today`.
function lastDays(today, n = 7) {
  const [y, m, d] = today.split("-").map(Number);
  const out = [];
  for (let i = 0; i < n; i++) out.push(dayKey(new Date(y, m - 1, d - i)));
  return out;
}

// samples: [{ speed, time }], newest last. GPS reports null or -1 when speed is unknown.
function addSpeedSample(samples, speed, time) {
  if (typeof speed !== "number" || !Number.isFinite(speed) || speed < 0) return samples;
  return [...samples, { speed, time }].slice(-SPEED_WINDOW);
}

// True when recent average speed is above walking/running pace.
// With no recent speed data we assume walking, so real steps are not lost.
function isInVehicle(samples, now, threshold = VEHICLE_SPEED_MPS) {
  const fresh = samples.filter((s) => now - s.time <= SPEED_MAX_AGE_MS);
  if (fresh.length === 0) return false;
  const avg = fresh.reduce((sum, s) => sum + s.speed, 0) / fresh.length;
  return avg > threshold;
}

// The pedometer reports a running total since tracking started.
// If the total ever drops, the sensor restarted, so the new value is all new steps.
function stepDelta(prevTotal, currentTotal) {
  if (currentTotal < prevTotal) return currentTotal;
  return currentTotal - prevTotal;
}

function emptyDay(day) {
  return { day, counted: 0, ignored: 0 };
}

// Add new steps to today's record, either as counted or as ignored (in a vehicle).
// A record from a previous day is replaced, which is how the day rolls over at midnight.
function addSteps(record, delta, inVehicle, today) {
  const base = record && record.day === today ? record : emptyDay(today);
  if (!(delta > 0)) return base;
  return inVehicle
    ? { ...base, ignored: base.ignored + delta }
    : { ...base, counted: base.counted + delta };
}

function estimateCalories(steps) {
  return Math.round(steps * KCAL_PER_STEP);
}

module.exports = {
  VEHICLE_SPEED_MPS,
  dayKey,
  lastDays,
  addSpeedSample,
  isInVehicle,
  stepDelta,
  emptyDay,
  addSteps,
  estimateCalories,
};
