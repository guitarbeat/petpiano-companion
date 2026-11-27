import { channels, compareVolume, decode, estimateGrams, readPiano, sample, serviceUUID, settingField } from "./piano.mjs";

const element = id => document.getElementById(id);
const connect = element("connect");
const demo = element("demo");
const status = element("status");
const monitor = element("monitor");
const observed = element("observed");
const calibration = element("grams-per-portion");
const views = [...document.querySelectorAll("[data-view]")];
const navigation = [...document.querySelectorAll("nav a")];
const history = [];
const comparisons = new Map();
let device;
let historyDevice;
let lastLive;
let showingLive = false;
let busy = false;
let monitoring = false;
let monitorTimer;
let displayedUpstream;
const settings = [];
const compareLink = element("control-layout").querySelector("a");

function controlLayout() {
  const layout = compareVolume([...comparisons.values()]);
  return layout === "firmware" || layout === "upstream" ? layout : null;
}

function showView() {
  const hash = location.hash.slice(1);
  const selected = hash === "history-heading" ? "activity" :
    views.some(view => view.id === hash) ? hash : "overview";
  for (const view of views) view.hidden = view.id !== selected;
  for (const link of navigation) {
    if (link.hash === `#${selected}`) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

window.addEventListener("hashchange", showView);
showView();

const pad = number => String(number).padStart(2, "0");
const monthName = new Intl.DateTimeFormat(undefined, { month: "long", timeZone: "UTC" });
const yesNo = value => value ? "Yes" : "No";
const onOff = value => value ? "On" : "Off";
const formatDate = ({ month, day }) => `${monthName.format(new Date(Date.UTC(2000, month - 1)))} ${day}`;
const formatTime = ({ hour, minute, second, pm }) => {
  const seconds = second === undefined ? "" : `:${pad(second)}`;
  return `${hour}:${pad(minute)}${seconds} ${pm ? "PM" : "AM"}`;
};

function registerSetting(form, setting, options = {}) {
  const input = form.querySelector("select, input");
  const { index, firmwareOnly = false, upstreamOnly = false } = options;
  settings.push({ form, input, setting, index, firmwareOnly, upstreamOnly });
  form.addEventListener("submit", event => {
    event.preventDefault();
    const layout = controlLayout();
    if (!layout || !device || !showingLive || monitoring || busy || !form.reportValidity()) return;
    const selected = input.type === "time" ? input.value : Number(input.value);
    const value = index === undefined ? selected : { index, input: selected };
    try {
      settingField(layout, setting, value);
    } catch (error) {
      status.textContent = error.message;
      return;
    }
    refresh({ layout, setting, value });
  });
}

function addSetting(parent, labelText, setting, options = {}) {
  const form = document.createElement("form");
  const label = document.createElement("label");
  label.textContent = labelText;
  const input = document.createElement(options.choices ? "select" : "input");
  input.id = `setting-${setting}-${options.index ?? "global"}`;
  label.htmlFor = input.id;
  input.required = true;
  if (options.choices) {
    for (const [value, label] of options.choices) input.add(new Option(label, value));
  } else {
    input.type = options.type ?? "number";
    input.step = input.type === "time" ? "900" : "1";
    if (options.max !== undefined) {
      input.min = "0";
      input.max = String(options.max);
    }
  }
  const save = document.createElement("button");
  save.type = "submit";
  save.className = "secondary";
  save.textContent = `Save ${labelText.toLowerCase()}`;
  const actions = document.createElement("div");
  actions.className = "actions";
  actions.append(input, save);
  form.append(label, actions);
  parent.append(form);
  registerSetting(form, setting, options);
}

registerSetting(element("set-volume"), "volume");
registerSetting(element("set-training"), "training");
const toggleChoices = [[0, "Off"], [1, "On"]];
const extras = element("extra-settings");
addSetting(extras, "Melody assist", "melody", { choices: toggleChoices });
addSetting(extras, "Daily portion limit", "limit", { max: 255 });
addSetting(extras, "Double note", "doubleNote", { choices: toggleChoices, firmwareOnly: true });
addSetting(extras, "Song selection", "songMode", {
  choices: [[1, "Custom song"], [2, "Random library"]], firmwareOnly: true,
});
const schedule = element("schedule-settings");
addSetting(schedule, "Schedule", "schedule", { choices: toggleChoices, upstreamOnly: true });
for (let index = 0; index < 3; index++) {
  const title = document.createElement("h3");
  title.textContent = `Meal ${index + 1}`;
  const row = document.createElement("div");
  row.className = "setting-controls";
  schedule.append(title, row);
  addSetting(row, title.textContent + " state", "mealEnabled", { index, choices: [[0, "Disabled"], [1, "Enabled"]] });
  addSetting(row, title.textContent + " time", "mealTime", { index, type: "time" });
  addSetting(row, title.textContent + " size", "mealSize", { index, max: 31, firmwareOnly: index === 2 });
}

function populateSettings(values) {
  const upstream = controlLayout() === "upstream";
  const fields = upstream ? values.upstream : values.firmware;
  const selected = {
    volume: upstream ? values.upstreamVolume : values.firmwareVolume,
    training: fields.mode === "Concert" || fields.mode === 1 ? 8 : values.level,
    melody: Number(fields.melodyAssist),
    limit: fields.maxPortions,
    doubleNote: Number(values.firmware.doubleNote),
    songMode: values.firmware.songMode,
    schedule: Number(values.upstream.scheduleEnabled),
  };
  for (const { input, setting, index } of settings) {
    if (index === undefined) {
      input.value = String(selected[setting]);
      continue;
    }
    const meal = fields.meals[index];
    if (setting === "mealEnabled") input.value = String(Number(meal.enabled));
    else if (setting === "mealSize") input.value = meal.portions ?? "";
    else input.value = meal.hour >= 1 && meal.hour <= 12
      ? `${pad(meal.hour % 12 + (meal.pm ? 12 : 0))}:${pad(meal.minute)}`
      : "";
  }
}

function renderRows(container, entries) {
  container.replaceChildren(...entries.map(([name, text]) => {
    const row = document.createElement("div");
    const label = document.createElement("dt");
    const value = document.createElement("dd");
    label.textContent = name;
    value.textContent = text;
    row.append(label, value);
    return row;
  }));
}

function renderFirmware(firmware) {
  const { mode, step, melodyAssist, maxPortions, rewardDue, jammed, battery,
    powerInputLow, doubleNote, birthday, songMode, rtcYear, meals } = firmware;
  renderRows(element("firmware-status"), [
    ["Mode code", mode],
    ["Training step", step],
    ["Melody assist", melodyAssist ? "On" : "Off"],
    ["Double note", doubleNote ? "On" : "Off"],
    ["Custom-song code", songMode],
    ["Daily request limit", maxPortions],
    ["Training rewards due today", rewardDue],
    ["Motor jam flag", jammed ? "Set" : "Clear"],
    ["Battery estimate", battery <= 100 ? `${battery}%` : `Out of range (${battery})`],
    ["Power input · GPIO 4", powerInputLow ? "Low" : "High"],
    ["Clock year code", rtcYear],
    ["Birthday · month / day / year code", `${birthday.month} / ${birthday.day} / ${birthday.yearCode}`],
  ]);
  renderRows(element("firmware-meals"), meals.map(({ enabled, hour, minute, pm, portions }, index) => {
    if (!enabled) return [`Meal ${index + 1}`, "Disabled"];
    const time = hour >= 1 && hour <= 12
      ? formatTime({ hour, minute, pm })
      : `Invalid hour (${hour})`;
    return [`Meal ${index + 1}`, `${time} · ${portions} requested units`];
  }));
}

function renderGrams() {
  if (!displayedUpstream) return;
  const grams = estimateGrams(displayedUpstream.portionsToday, calibration.valueAsNumber);
  element("grams-estimate").textContent = grams === null
    ? calibration.value === "" ? "Estimate unavailable" : "Enter 0.1–500 g per portion"
    : `Estimated grams: ${grams.toFixed(1)} g`;
}

function renderUpstream(upstream) {
  displayedUpstream = upstream;
  const { clock, battery, wallPower, jammed, mode, level, volume, portionsToday,
    scheduleEnabled, maxPortions, melodyAssist, meals } = upstream;
  renderRows(element("upstream-readings"), [
    ["Mode", mode],
    ["Tutor level", `${level} / 7`],
    ["Volume", `${volume} / 7`],
    ["Device time", clock ? `${formatTime(clock)} · ${formatDate(clock)}` : "Unavailable"],
    ["Battery", `${battery}%`],
    ["Wall power", yesNo(wallPower)],
    ["Motor jam", yesNo(jammed)],
    ["Schedule active", onOff(scheduleEnabled)],
    ["Portions today (upstream count)", portionsToday],
    ["Daily portion limit", maxPortions],
    ["Melody assist", onOff(melodyAssist)],
  ]);
  renderRows(element("upstream-meals"), meals.map((meal, index) => {
    const { enabled, hour, portions } = meal;
    const slot = enabled
      ? `Enabled · ${hour >= 1 && hour <= 12 ? formatTime(meal) : "Time unavailable"}`
      : "Disabled";
    return [`Meal ${index + 1}`, portions === null ? slot : `${slot} · Size: ${portions} portions`];
  }));
  renderGrams();
}

calibration.addEventListener("input", renderGrams);

function render({ packets, values, capturedAt }, source) {
  const { clock, level, firmwareVolume, upstreamVolume } = values;
  element("snapshot").hidden = false;
  element("empty-overview").hidden = true;
  element("snapshot").dataset.source = source.startsWith("Stale") ? "stale" :
    capturedAt ? "live" : "sample";
  element("snapshot-source").textContent = capturedAt
    ? `${source} · ${capturedAt.toLocaleTimeString()}`
    : source;
  element("clock").textContent = clock
    ? formatTime(clock)
    : "Unavailable";
  element("clock-date").textContent = clock
    ? formatDate(clock)
    : "Clock packet has out-of-range fields.";
  element("level").textContent = String(level);
  const volumesAgree = firmwareVolume === upstreamVolume;
  element("volume-summary").textContent = volumesAgree
    ? `${firmwareVolume} / 7`
    : `${firmwareVolume} vs ${upstreamVolume}`;
  element("volume-note").textContent = volumesAgree
    ? "Both decoders agree"
    : "main.bin / PetPianoHass";
  element("volume-firmware").textContent = `${firmwareVolume} / 7`;
  element("volume-upstream").textContent = `${upstreamVolume} / 7`;

  renderFirmware(values.firmware);
  renderUpstream(values.upstream);
  renderRows(element("packets"), channels.map(channel => [
    channel,
    Array.from(packets[channel], byte => byte.toString(16).padStart(2, "0")).join(" "),
  ]));
}

function errorMessage(error) {
  switch (error.name) {
    case "NotFoundError":
      return "No piano was selected or a Bluetooth service was missing. Try again.";
    case "NotAllowedError":
    case "SecurityError":
      return "Chrome couldn’t use Bluetooth. Check its site and macOS permissions.";
    case "NetworkError":
      return "Bluetooth connection failed. Check the piano’s power and disconnect the official app.";
    default:
      return error.message;
  }
}

function updateControls() {
  const canCompare = showingLive && !busy && !monitoring;
  connect.disabled = busy || !navigator.bluetooth;
  connect.textContent = device ? "Refresh" : "Connect & read";
  demo.disabled = busy;
  monitor.disabled = !monitoring && (!device || busy || document.hidden);
  monitor.textContent = monitoring ? "Stop monitor" : "Monitor";
  monitor.setAttribute("aria-pressed", String(monitoring));
  observed.disabled = !canCompare;
  element("record").disabled = !canCompare;
  element("export").disabled = history.length === 0;
  const layout = controlLayout();
  const canWrite = canCompare && Boolean(device && layout);
  for (const { form, firmwareOnly, upstreamOnly } of settings) {
    const available = (!firmwareOnly || layout === "firmware") && (!upstreamOnly || layout === "upstream");
    form.hidden = !available;
    for (const input of form.elements) input.disabled = !canWrite || !available;
  }
  const message = element("control-layout");
  if (!layout) message.replaceChildren("Compare two live volume readings in ", compareLink, " to unlock controls.");
  else if (!canWrite) message.textContent = "Take a fresh live reading with Monitor off to change settings.";
  else message.textContent = layout === "firmware" ? "Volume matched main.bin (34)." : "Volume matched PetPianoHass (35).";
}

function updateHistory() {
  element("empty-history").hidden = history.length > 0;
  element("history").replaceChildren(...history.map(snapshot => {
    const row = document.createElement("li");
    const time = document.createElement("time");
    time.dateTime = snapshot.capturedAt.toISOString();
    time.textContent = snapshot.capturedAt.toLocaleTimeString();
    const reading = document.createElement("span");
    const { level, firmware, upstream, firmwareVolume, upstreamVolume } = snapshot.values;
    reading.textContent = `Level ${level} · Rewards due (main.bin): ${firmware.rewardDue} · ${upstream.mode} (PetPianoHass) · Volume 34: ${firmwareVolume}, 35: ${upstreamVolume}`;
    row.append(time, reading);
    return row;
  }));

  const messages = {
    more: "Record reads at two different volume settings.",
    both: "Both fields match. These readings don’t distinguish the layouts.",
    firmware: "Characteristic 34 matches all recorded observations.",
    upstream: "Characteristic 35 matches all recorded observations.",
    neither: "Neither field matches every observation. Recheck the official app values.",
  };
  const count = comparisons.size;
  element("comparison-result").textContent = count
    ? `${count} recorded · ${messages[compareVolume([...comparisons.values()])]}`
    : "A fresh live reading is required.";
  updateControls();
}

function stopMonitoring() {
  monitoring = false;
  clearTimeout(monitorTimer);
  updateControls();
}

demo.addEventListener("click", () => {
  showingLive = false;
  stopMonitoring();
  render({ packets: sample, values: decode(sample) }, "Recorded sample · Nov 26, 2026");
  location.hash = "overview";
  status.textContent = "Showing a recorded read from the retail piano.";
});

async function refresh(change) {
  if (busy) return;
  clearTimeout(monitorTimer);
  busy = true;
  updateControls();
  try {
    if (!device) {
      status.textContent = "Choose PetPiano in Chrome’s Bluetooth picker.";
      device = await navigator.bluetooth.requestDevice({
        filters: [{ name: "PetPiano" }, { services: [serviceUUID] }],
        optionalServices: [serviceUUID],
      });
    }
    status.textContent = "Connecting to PetPiano…";
    const snapshot = await readPiano(device.gatt, phase => { status.textContent = phase; }, undefined, change);
    if (device.id !== historyDevice) {
      historyDevice = device.id;
      history.length = 0;
      comparisons.clear();
    }
    lastLive = snapshot;
    showingLive = true;
    history.unshift(snapshot);
    if (history.length > 25) history.pop();
    observed.value = "";
    render(lastLive, "Live read");
    populateSettings(snapshot.values);
    if (change) {
      status.textContent = snapshot.settingVerified
        ? "Setting confirmed by the piano."
        : "The piano did not report the requested setting. Review the new reading before trying again.";
    } else {
      status.textContent = monitoring ? "Monitoring · next read in 30 seconds." : "Read complete. Bluetooth disconnected.";
    }
  } catch (error) {
    device = undefined;
    showingLive = false;
    stopMonitoring();
    if (lastLive) render(lastLive, "Stale · last successful read");
    status.textContent = change
      ? `Change unconfirmed. ${errorMessage(error)} Read the piano again before retrying.`
      : errorMessage(error);
  } finally {
    busy = false;
    updateHistory();
    if (monitoring && !document.hidden) monitorTimer = setTimeout(refresh, 30_000);
  }
}

connect.addEventListener("click", () => refresh());
monitor.addEventListener("click", () => {
  if (monitoring) {
    stopMonitoring();
    status.textContent = "Monitoring stopped.";
  } else if (device && !busy && !document.hidden) {
    monitoring = true;
    refresh();
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && monitoring) {
    stopMonitoring();
    if (!busy) status.textContent = "Monitoring stopped when the tab was hidden.";
  }
  updateControls();
});

element("comparison").addEventListener("submit", event => {
  event.preventDefault();
  if (!showingLive || busy || monitoring || observed.value === "") return;
  const { firmwareVolume, upstreamVolume } = lastLive.values;
  comparisons.set(lastLive.capturedAt.toISOString(), {
    capturedAt: lastLive.capturedAt,
    observed: Number(observed.value),
    firmwareVolume,
    upstreamVolume,
  });
  populateSettings(lastLive.values);
  updateHistory();
});

element("export").addEventListener("click", () => {
  const calibrationValue = calibration.valueAsNumber;
  const gramsPerPortion = estimateGrams(1, calibrationValue) === null ? null : calibrationValue;
  const snapshots = history.map(snapshot => ({
    ...snapshot,
    packets: Object.fromEntries(channels.map(channel => [channel, [...snapshot.packets[channel]]])),
    values: {
      ...snapshot.values,
      upstream: {
        ...snapshot.values.upstream,
        estimatedGrams: estimateGrams(snapshot.values.upstream.portionsToday, gramsPerPortion),
      },
    },
  }));
  const url = URL.createObjectURL(new Blob([
    JSON.stringify({ snapshots, gramsPerPortion, comparisons: [...comparisons.values()] }, null, 2),
  ], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "pet-piano-readings.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
});

if (!navigator.bluetooth) {
  connect.disabled = true;
  status.textContent = "Open this local page in Google Chrome to use Bluetooth.";
}
updateControls();
