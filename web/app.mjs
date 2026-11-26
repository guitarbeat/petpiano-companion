import { channels, compareVolume, decode, readPiano, sample, serviceUUID } from "./piano.mjs";

const element = id => document.getElementById(id);
const connect = element("connect");
const demo = element("demo");
const status = element("status");
const monitor = element("monitor");
const observed = element("observed");
const history = [];
const comparisons = new Map();
let device;
let historyDevice;
let lastLive;
let showingLive = false;
let busy = false;
let monitoring = false;
let monitorTimer;

const pad = number => String(number).padStart(2, "0");
const monthName = new Intl.DateTimeFormat(undefined, { month: "long", timeZone: "UTC" });

function render({ packets, values, capturedAt }, source) {
  const { clock, level, firmwareVolume, upstreamVolume } = values;
  element("snapshot").hidden = false;
  element("snapshot-source").textContent = capturedAt
    ? `${source} · ${capturedAt.toLocaleTimeString()}`
    : source;
  element("clock").textContent = clock
    ? `${clock.hour}:${pad(clock.minute)}:${pad(clock.second)} ${clock.pm ? "PM" : "AM"}`
    : "Unavailable";
  element("clock-date").textContent = clock
    ? `${monthName.format(new Date(Date.UTC(2000, clock.month - 1)))} ${clock.day}`
    : "Clock packet has out-of-range fields.";
  element("level").textContent = String(level);
  element("volume-firmware").textContent = `${firmwareVolume} / 7`;
  element("volume-upstream").textContent = `${upstreamVolume} / 7`;

  element("packets").replaceChildren(...channels.map(channel => {
    const row = document.createElement("div");
    const label = document.createElement("dt");
    const value = document.createElement("dd");
    label.textContent = channel;
    value.textContent = Array.from(packets[channel], byte => byte.toString(16).padStart(2, "0")).join(" ");
    row.append(label, value);
    return row;
  }));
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
}

function updateHistory() {
  element("history").replaceChildren(...history.map(snapshot => {
    const row = document.createElement("li");
    const time = document.createElement("time");
    time.dateTime = snapshot.capturedAt.toISOString();
    time.textContent = snapshot.capturedAt.toLocaleTimeString();
    const reading = document.createElement("span");
    const { level, firmwareVolume, upstreamVolume } = snapshot.values;
    reading.textContent = `Level ${level} · Volume 34: ${firmwareVolume}, 35: ${upstreamVolume}`;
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
  status.textContent = "Showing a recorded read from the retail piano.";
});

async function refresh() {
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
    const snapshot = await readPiano(device.gatt, phase => { status.textContent = phase; });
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
    status.textContent = monitoring ? "Monitoring · next read in 30 seconds." : "Read complete. Bluetooth disconnected.";
  } catch (error) {
    device = undefined;
    showingLive = false;
    stopMonitoring();
    if (lastLive) render(lastLive, "Stale · last successful read");
    status.textContent = errorMessage(error);
  } finally {
    busy = false;
    updateHistory();
    if (monitoring && !document.hidden) monitorTimer = setTimeout(refresh, 30_000);
  }
}

connect.addEventListener("click", refresh);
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
  updateHistory();
});

element("export").addEventListener("click", () => {
  const snapshots = history.map(snapshot => ({
    ...snapshot,
    packets: Object.fromEntries(channels.map(channel => [channel, [...snapshot.packets[channel]]])),
  }));
  const url = URL.createObjectURL(new Blob([
    JSON.stringify({ snapshots, comparisons: [...comparisons.values()] }, null, 2),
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
