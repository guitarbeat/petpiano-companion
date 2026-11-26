import { channels, decode, readPiano, sample, serviceUUID } from "./piano.mjs";

const element = id => document.getElementById(id);
const connect = element("connect");
const demo = element("demo");
const status = element("status");
let device;
let lastLive;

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

demo.addEventListener("click", () => {
  render({ packets: sample, values: decode(sample) }, "Recorded sample · Nov 26, 2026");
  status.textContent = "Showing a recorded read from the retail piano.";
});

connect.addEventListener("click", async () => {
  connect.disabled = true;
  demo.disabled = true;
  try {
    if (!device) {
      status.textContent = "Choose PetPiano in Chrome’s Bluetooth picker.";
      device = await navigator.bluetooth.requestDevice({
        filters: [{ name: "PetPiano" }, { services: [serviceUUID] }],
        optionalServices: [serviceUUID],
      });
    }
    status.textContent = "Connecting to PetPiano…";
    lastLive = await readPiano(device.gatt, phase => { status.textContent = phase; });
    render(lastLive, "Live read");
    status.textContent = "Read complete. Bluetooth disconnected.";
  } catch (error) {
    device = undefined;
    if (lastLive) render(lastLive, "Stale · last successful read");
    status.textContent = errorMessage(error);
  } finally {
    connect.textContent = device ? "Refresh" : "Connect & read";
    connect.disabled = false;
    demo.disabled = false;
  }
});

if (!navigator.bluetooth) {
  connect.disabled = true;
  status.textContent = "Open this local page in Google Chrome to use Bluetooth.";
}
