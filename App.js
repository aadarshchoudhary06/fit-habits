import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  AppState,
  Keyboard,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Pedometer } from "expo-sensors";
import * as Location from "expo-location";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  addSpeedSample,
  addSteps,
  dayKey,
  emptyDay,
  estimateCalories,
  isInVehicle,
  stepDelta,
} from "./tracker";
import * as H from "./habits";

const DATA_KEY = "habit-data-v1";
const stepsKey = (day) => `steps:${day}`;
const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function App() {
  const [data, setData] = useState(H.emptyData());
  const [loaded, setLoaded] = useState(false);
  const [today, setToday] = useState(emptyDay(dayKey()));
  const [dayNow, setDayNow] = useState(dayKey());
  const [tracking, setTracking] = useState(false);
  const [inVehicle, setInVehicle] = useState(false);
  const [newName, setNewName] = useState("");
  const [newGoal, setNewGoal] = useState("");

  const todayRef = useRef(today);
  const speeds = useRef([]);
  const lastTotal = useRef(0);
  const stepSub = useRef(null);
  const locSub = useRef(null);

  // Load today's step record from the phone.
  const loadSteps = useCallback(async () => {
    const key = dayKey();
    setDayNow(key);
    const raw = await AsyncStorage.getItem(stepsKey(key));
    const record = raw ? JSON.parse(raw) : emptyDay(key);
    todayRef.current = record;
    setToday(record);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(DATA_KEY);
        if (raw) setData(H.normalize(JSON.parse(raw)));
      } catch {
        /* start fresh if stored data is unreadable */
      }
      await loadSteps().catch(() => {});
      setLoaded(true);
    })();
    // If the app sat in the background past midnight, "today" has changed.
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") loadSteps().catch(() => {});
    });
    return () => {
      sub.remove();
      stopTracking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save habits whenever they change.
  useEffect(() => {
    if (loaded) AsyncStorage.setItem(DATA_KEY, JSON.stringify(data)).catch(() => {});
  }, [data, loaded]);

  // Tick off any habit whose step goal has been reached today.
  useEffect(() => {
    if (!loaded) return;
    setData((d) => H.applyStepGoals(d, today.counted, today.day));
  }, [loaded, today.counted, today.day, data.habits.length]);

  // Re-check the vehicle state every few seconds so old GPS readings expire.
  useEffect(() => {
    if (!tracking) return;
    const id = setInterval(() => setInVehicle(isInVehicle(speeds.current, Date.now())), 5000);
    return () => clearInterval(id);
  }, [tracking]);

  const onLocation = (loc) => {
    speeds.current = addSpeedSample(speeds.current, loc.coords.speed, Date.now());
    setInVehicle(isInVehicle(speeds.current, Date.now()));
  };

  const onSteps = (result) => {
    const delta = stepDelta(lastTotal.current, result.steps);
    lastTotal.current = result.steps;
    const now = new Date();
    const vehicle = isInVehicle(speeds.current, now.getTime());
    const key = dayKey(now);
    const next = addSteps(todayRef.current, delta, vehicle, key);
    todayRef.current = next;
    setToday(next);
    setDayNow(key);
    setInVehicle(vehicle);
    AsyncStorage.setItem(stepsKey(key), JSON.stringify(next)).catch(() => {});
  };

  const startTracking = async () => {
    const available = await Pedometer.isAvailableAsync();
    if (!available) {
      Alert.alert("Not available", "This phone does not have a step counter the app can use.");
      return;
    }
    const motion = await Pedometer.requestPermissionsAsync();
    if (!motion.granted) {
      Alert.alert("Permission needed", "Allow physical activity access so the app can count steps.");
      return;
    }
    const location = await Location.requestForegroundPermissionsAsync();
    if (location.status !== "granted") {
      Alert.alert(
        "Location is off",
        "Without location the app can't tell when you're in a vehicle, so every step will be counted."
      );
    }
    await loadSteps();
    speeds.current = [];
    lastTotal.current = 0;
    if (location.status === "granted") {
      locSub.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 0 },
        onLocation
      );
    }
    stepSub.current = Pedometer.watchStepCount(onSteps);
    setTracking(true);
  };

  const stopTracking = () => {
    if (stepSub.current) stepSub.current.remove();
    if (locSub.current) locSub.current.remove();
    stepSub.current = null;
    locSub.current = null;
    setTracking(false);
    setInVehicle(false);
  };

  const submitHabit = () => {
    const goalText = newGoal.trim();
    const goal = goalText ? Number(goalText) : null;
    if (goal !== null && !(Number.isInteger(goal) && goal >= 100 && goal <= 100000)) {
      Alert.alert("Step goal", "Enter a whole number between 100 and 100000, or leave it empty.");
      return;
    }
    const next = H.addHabit(data, newName, goal);
    if (next === data) {
      Alert.alert("Habit name", "Enter a name up to 60 characters.");
      return;
    }
    setData(next);
    setNewName("");
    setNewGoal("");
    Keyboard.dismiss();
  };

  const confirmDelete = (habit) =>
    Alert.alert("Delete habit", `Delete "${habit.name}" and its history?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => setData((d) => H.deleteHabit(d, habit.id)) },
    ]);

  const toggle = (habitId, day) => setData((d) => H.toggleCheckin(d, habitId, day));

  const week = H.weekDates(dayNow);
  const flagsByHabit = data.habits.map((h) => week.map((d) => (data.checkins[h.id] || []).includes(d)));
  const percent = H.weeklyPercent(flagsByHabit, dayNow);
  const status = !tracking ? "Not tracking" : inVehicle ? "In a vehicle: not counting" : "On foot: counting";

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Fit Habits</Text>

        <View style={styles.card}>
          <Text style={styles.label}>Steps today</Text>
          <Text style={styles.big}>{today.counted.toLocaleString()}</Text>
          <Text style={styles.sub}>~{estimateCalories(today.counted)} kcal (estimate)</Text>
          <View style={[styles.chip, tracking && inVehicle ? styles.chipWarn : tracking ? styles.chipOk : null]}>
            <Text style={styles.chipText}>{status}</Text>
          </View>
          {today.ignored > 0 && (
            <Text style={styles.sub}>{today.ignored.toLocaleString()} steps ignored while in a vehicle</Text>
          )}
        </View>

        <TouchableOpacity
          style={[styles.button, tracking && styles.buttonStop]}
          onPress={() =>
            tracking ? stopTracking() : startTracking().catch((e) => Alert.alert("Error", String(e.message || e)))
          }
        >
          <Text style={styles.buttonText}>{tracking ? "Stop tracking" : "Start tracking"}</Text>
        </TouchableOpacity>
        <Text style={styles.note}>Keep the app open while tracking.</Text>

        <Text style={styles.heading}>My habits</Text>
        {data.habits.length > 0 && <Text style={styles.summary}>This week: {percent}% complete</Text>}

        <View style={styles.addBox}>
          <TextInput
            style={styles.input}
            value={newName}
            onChangeText={setNewName}
            placeholder="New habit, e.g. Read 20 pages"
            placeholderTextColor="#6a737d"
            maxLength={60}
          />
          <View style={styles.addRow}>
            <TextInput
              style={[styles.input, styles.goalInput]}
              value={newGoal}
              onChangeText={setNewGoal}
              placeholder="Step goal (optional)"
              placeholderTextColor="#6a737d"
              keyboardType="number-pad"
              maxLength={6}
            />
            <TouchableOpacity style={styles.addButton} onPress={submitHabit}>
              <Text style={styles.buttonText}>Add</Text>
            </TouchableOpacity>
          </View>
        </View>

        {loaded && data.habits.length === 0 && (
          <Text style={styles.note}>No habits yet. Add one above, or give it a step goal like 8000.</Text>
        )}

        {data.habits.map((h, hi) => {
          const dates = data.checkins[h.id] || [];
          const doneToday = dates.includes(dayNow);
          return (
            <View key={h.id} style={styles.habit}>
              <View style={styles.habitHead}>
                <View style={styles.habitTitle}>
                  <Text style={styles.habitName}>{h.name}</Text>
                  {h.stepGoal ? (
                    <Text style={styles.goalText}>
                      Goal: {h.stepGoal.toLocaleString()} steps ({today.counted.toLocaleString()} today)
                    </Text>
                  ) : null}
                </View>
                <Text style={styles.streak}>
                  Streak {H.currentStreak(dates, dayNow)} · Best {H.longestStreak(dates)}
                </Text>
              </View>

              <View style={styles.week}>
                {week.map((d, i) => (
                  <TouchableOpacity
                    key={d}
                    disabled={d > dayNow}
                    style={[
                      styles.day,
                      flagsByHabit[hi][i] && styles.dayDone,
                      d === dayNow && styles.dayToday,
                      d > dayNow && styles.dayFuture,
                    ]}
                    onPress={() => toggle(h.id, d)}
                  >
                    <Text style={[styles.dayLabel, flagsByHabit[hi][i] && styles.dayLabelDone]}>{DAY_LABELS[i]}</Text>
                    <Text style={[styles.dayMark, flagsByHabit[hi][i] && styles.dayLabelDone]}>
                      {flagsByHabit[hi][i] ? "✓" : ""}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.actions}>
                <TouchableOpacity style={styles.smallButton} onPress={() => toggle(h.id, dayNow)}>
                  <Text style={styles.smallButtonText}>{doneToday ? "Undo today" : "Mark done today"}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.smallButton, styles.smallGhost]} onPress={() => confirmDelete(h)}>
                  <Text style={[styles.smallButtonText, styles.smallGhostText]}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#14171a" },
  content: { padding: 20, paddingTop: 64, paddingBottom: 60 },
  title: { color: "#e8eaed", fontSize: 24, fontWeight: "700", marginBottom: 16 },
  card: { backgroundColor: "#1e2227", borderRadius: 16, padding: 20, alignItems: "center", marginBottom: 16 },
  label: { color: "#9aa4af", fontSize: 14 },
  big: { color: "#e8eaed", fontSize: 56, fontWeight: "800", marginVertical: 4 },
  sub: { color: "#9aa4af", fontSize: 14, marginTop: 6, textAlign: "center" },
  chip: { marginTop: 12, paddingVertical: 6, paddingHorizontal: 14, borderRadius: 999, backgroundColor: "#2f353c" },
  chipOk: { backgroundColor: "#1f5b43" },
  chipWarn: { backgroundColor: "#6b4a1a" },
  chipText: { color: "#e8eaed", fontWeight: "600" },
  button: { backgroundColor: "#3fa57a", borderRadius: 12, padding: 16, alignItems: "center" },
  buttonStop: { backgroundColor: "#c0392b" },
  buttonText: { color: "#0c1511", fontSize: 17, fontWeight: "700" },
  note: { color: "#9aa4af", textAlign: "center", marginTop: 8, fontSize: 13 },
  heading: { color: "#e8eaed", fontSize: 20, fontWeight: "700", marginTop: 28, marginBottom: 4 },
  summary: { color: "#9aa4af", marginBottom: 8 },
  addBox: { marginVertical: 10, gap: 8 },
  addRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  input: {
    backgroundColor: "#1e2227",
    color: "#e8eaed",
    borderWidth: 1,
    borderColor: "#2f353c",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  goalInput: { flex: 1 },
  addButton: { backgroundColor: "#3fa57a", borderRadius: 10, paddingVertical: 12, paddingHorizontal: 22 },
  habit: { backgroundColor: "#1e2227", borderRadius: 14, padding: 14, marginTop: 12 },
  habitHead: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  habitTitle: { flex: 1 },
  habitName: { color: "#e8eaed", fontSize: 17, fontWeight: "700" },
  goalText: { color: "#3fa57a", fontSize: 13, marginTop: 2 },
  streak: { color: "#9aa4af", fontSize: 13 },
  week: { flexDirection: "row", gap: 6, marginTop: 12 },
  day: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#2f353c",
  },
  dayDone: { backgroundColor: "#3fa57a", borderColor: "#3fa57a" },
  dayToday: { borderWidth: 2, borderColor: "#e8eaed" },
  dayFuture: { opacity: 0.4 },
  dayLabel: { color: "#9aa4af", fontSize: 11 },
  dayLabelDone: { color: "#0c1511" },
  dayMark: { color: "#9aa4af", fontSize: 16, minHeight: 24, lineHeight: 24 },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  smallButton: { backgroundColor: "#3fa57a", borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12 },
  smallButtonText: { color: "#0c1511", fontWeight: "700", fontSize: 14 },
  smallGhost: { backgroundColor: "transparent", borderWidth: 1, borderColor: "#2f353c" },
  smallGhostText: { color: "#e8eaed" },
});
