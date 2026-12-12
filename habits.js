// Pure habit logic: streaks, week view, habit list changes, and step-goal auto-complete.
// No React and no phone APIs in here, so it can be tested with plain Node (habits.test.js).
//
// Dates are plain YYYY-MM-DD strings in the user's local calendar. They are converted to
// whole day numbers (days since 1970) for arithmetic, which avoids daylight-saving bugs.

const MS_PER_DAY = 86400000;
const MIN_STEP_GOAL = 100;
const MAX_STEP_GOAL = 100000;

function dayNumber(key) {
  const [y, m, d] = key.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

function keyFromNumber(n) {
  const dt = new Date(n * MS_PER_DAY);
  const p = (x) => String(x).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
}

// Consecutive days ending today, or ending yesterday if today isn't done yet
// (the day isn't over, so it doesn't break the streak).
function currentStreak(dates, today) {
  const set = new Set(dates.map(dayNumber));
  const t = dayNumber(today);
  let cursor = set.has(t) ? t : t - 1;
  let n = 0;
  while (set.has(cursor)) {
    n += 1;
    cursor -= 1;
  }
  return n;
}

function longestStreak(dates) {
  const nums = [...new Set(dates.map(dayNumber))].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev = null;
  for (const x of nums) {
    run = prev !== null && x - prev === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = x;
  }
  return best;
}

// Monday to Sunday of the week containing `today`.
function weekDates(today) {
  const t = dayNumber(today);
  const dow = new Date(t * MS_PER_DAY).getUTCDay(); // 0 = Sunday
  const monday = t - ((dow + 6) % 7);
  return Array.from({ length: 7 }, (_, i) => keyFromNumber(monday + i));
}

// Completion % for the week so far. Only days up to and including today count.
function weeklyPercent(flagsList, today) {
  const elapsed = ((new Date(dayNumber(today) * MS_PER_DAY).getUTCDay() + 6) % 7) + 1;
  const total = flagsList.length * elapsed;
  if (total === 0) return 0;
  const done = flagsList.reduce((sum, flags) => sum + flags.slice(0, elapsed).filter(Boolean).length, 0);
  return Math.round((100 * done) / total);
}

// ---- habit list state: { habits: [{ id, name, stepGoal }], checkins: { [id]: [dates] }, nextId } ----

function emptyData() {
  return { habits: [], checkins: {}, nextId: 1 };
}

// Make sure data loaded from storage has the right shape, whatever is in there.
function normalize(raw) {
  if (!raw || typeof raw !== "object") return emptyData();
  const habits = Array.isArray(raw.habits)
    ? raw.habits.filter((h) => h && typeof h.name === "string" && Number.isInteger(h.id))
    : [];
  const checkins = raw.checkins && typeof raw.checkins === "object" ? raw.checkins : {};
  const maxId = habits.reduce((m, h) => Math.max(m, h.id), 0);
  const nextId = Math.max(Number.isInteger(raw.nextId) ? raw.nextId : 1, maxId + 1);
  return { habits, checkins, nextId };
}

function validStepGoal(goal) {
  return goal === null || (Number.isInteger(goal) && goal >= MIN_STEP_GOAL && goal <= MAX_STEP_GOAL);
}

// Returns the same object if the input is invalid, so callers can detect "nothing changed".
function addHabit(data, name, stepGoal = null) {
  const n = String(name || "").trim();
  if (n.length < 1 || n.length > 60) return data;
  if (!validStepGoal(stepGoal)) return data;
  const habit = { id: data.nextId, name: n, stepGoal };
  return { ...data, habits: [...data.habits, habit], nextId: data.nextId + 1 };
}

function deleteHabit(data, id) {
  const { [id]: _removed, ...rest } = data.checkins;
  return { ...data, habits: data.habits.filter((h) => h.id !== id), checkins: rest };
}

function toggleCheckin(data, id, day) {
  const current = data.checkins[id] || [];
  const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day];
  return { ...data, checkins: { ...data.checkins, [id]: next } };
}

// Auto-complete today for every habit whose step goal has been reached.
// Returns the same object when nothing changes, so it never causes a re-render loop.
function applyStepGoals(data, countedSteps, today) {
  let changed = false;
  const checkins = { ...data.checkins };
  for (const h of data.habits) {
    if (h.stepGoal && countedSteps >= h.stepGoal) {
      const current = checkins[h.id] || [];
      if (!current.includes(today)) {
        checkins[h.id] = [...current, today];
        changed = true;
      }
    }
  }
  return changed ? { ...data, checkins } : data;
}

module.exports = {
  currentStreak,
  longestStreak,
  weekDates,
  weeklyPercent,
  emptyData,
  normalize,
  addHabit,
  deleteHabit,
  toggleCheckin,
  applyStepGoals,
};
