export const serviceUUID = "60462f12-9543-9999-12c8-58b459a2712d";
export const channels = ["34", "35", "36", "37"];
export const uuidFor = channel => channel + "333333-2222-2222-1111-111100000000";

export const sample = {
  34: [0x03, 0x40, 0x82, 0xa0],
  35: [0x10, 0x85, 0x33, 0x27],
  36: [0x6a, 0xf4, 0xbd, 0x2e],
  37: [0x00, 0x1b, 0x38, 0x5c],
};

const field = (word, shift, mask) => (word >>> shift) & mask;

export function decode(packets) {
  const words = {};
  for (const channel of channels) {
    const bytes = packets[channel];
    if (!bytes || bytes.length !== 4) {
      throw new Error(`Characteristic ${channel} requires four bytes.`);
    }
    words[channel] = bytes.reduce((word, byte) => (word << 8) | byte, 0) >>> 0;
  }

  const clock = {
    month: field(words[36], 22, 15),
    day: field(words[36], 17, 31),
    hour: field(words[36], 12, 15),
    minute: field(words[36], 6, 63),
    second: field(words[36], 0, 63),
    pm: field(words[36], 16, 1) === 1,
  };
  const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const clockValid = clock.month >= 1 && clock.month <= 12 &&
    clock.day >= 1 && clock.day <= daysInMonth[clock.month - 1] &&
    clock.hour >= 1 && clock.hour <= 12 && clock.minute < 60 && clock.second < 60;
  const clockReading = clockValid ? clock : null;
  const level = field(words[34], 24, 7);
  const upstreamVolume = field(words[35], 3, 7);

  return {
    clock: clockReading,
    level,
    firmwareVolume: field(words[34], 3, 7),
    upstreamVolume,
    // Comparison map from PetPianoHass e88ea01. The supplied binary uses a different layout.
    upstream: {
      clock: clockReading,
      level,
      volume: upstreamVolume,
      mode: level > 0 ? "Tutor" : field(words[34], 0, 3) === 1 ? "Concert" : "Normal",
      battery: Math.round(field(words[34], 8, 63) * 100 / 63),
      portionsToday: field(words[34], 14, 255),
      wallPower: Boolean(field(words[34], 23, 1)),
      jammed: Boolean(field(words[34], 30, 1)),
      melodyAssist: Boolean(field(words[35], 2, 1)),
      maxPortions: field(words[35], 6, 255),
      scheduleEnabled: Boolean(field(words[35], 31, 1)),
      meals: [0, 1, 2].map(index => ({
        enabled: Boolean(field(words[37], index * 8 + 7, 1)),
        hour: field(words[37], index * 8 + 2, 15),
        minute: field(words[37], index * 8, 3) * 15,
        pm: Boolean(field(words[37], index * 8 + 6, 1)),
        portions: index < 2 ? field(words[35], 17 + index * 5, 31) : null,
      })),
    },
    firmware: {
      mode: field(words[34], 0, 3),
      melodyAssist: Boolean(field(words[34], 2, 1)),
      maxPortions: field(words[34], 6, 255),
      rewardDue: field(words[34], 14, 255),
      step: field(words[34], 22, 3),
      jammed: Boolean(field(words[34], 30, 1)),
      birthday: {
        day: field(words[35], 0, 31),
        month: field(words[35], 5, 15),
        yearCode: field(words[35], 9, 63),
      },
      songMode: field(words[35], 15, 3),
      meals: [0, 1, 2].map(index => ({
        enabled: Boolean(field(words[34], 27 + index, 1)),
        hour: field(words[37], index * 7 + 2, 15),
        minute: field(words[37], index * 7, 3) * 15,
        pm: Boolean(field(words[37], index * 7 + 6, 1)),
        portions: field(words[35], 17 + index * 5, 31),
      })),
      battery: field(words[37], 21, 127),
      powerInputLow: Boolean(field(words[37], 28, 1)),
      doubleNote: Boolean(field(words[37], 29, 1)),
      rtcYear: field(words[36], 26, 63),
    },
  };
}

export function estimateGrams(portionsToday, gramsPerPortion) {
  if (!Number.isFinite(gramsPerPortion) || gramsPerPortion < 0.1 || gramsPerPortion > 500) return null;
  return Math.round(portionsToday * gramsPerPortion * 10) / 10;
}

const latestRead = new WeakMap();

export function compareVolume(observations) {
  if (new Set(observations.map(item => item.observed)).size < 2) return "more";
  const firmware = observations.every(item => item.observed === item.firmwareVolume);
  const upstream = observations.every(item => item.observed === item.upstreamVolume);
  if (firmware && upstream) return "both";
  if (firmware) return "firmware";
  if (upstream) return "upstream";
  return "neither";
}

export async function readPiano(gatt, onPhase, timeoutMs = 15_000) {
  const attempt = Symbol();
  latestRead.set(gatt, attempt);
  const disconnect = () => {
    if (latestRead.get(gatt) === attempt && gatt.connected) gatt.disconnect();
  };
  let timeout;
  let expired = false;
  const deadline = new Promise((_, reject) => {
    timeout = setTimeout(() => {
      expired = true;
      reject(new Error("Read timed out. Keep the piano nearby and try again."));
    }, timeoutMs);
  });
  const checkTimeout = () => {
    if (expired) {
      disconnect();
      throw new Error("Read timed out.");
    }
  };
  const read = async () => {
    const server = await gatt.connect();
    checkTimeout();
    onPhase("Reading Bluetooth values…");
    const service = await server.getPrimaryService(serviceUUID);
    checkTimeout();
    const packets = {};
    for (const channel of channels) {
      const characteristic = await service.getCharacteristic(uuidFor(channel));
      checkTimeout();
      const value = await characteristic.readValue();
      checkTimeout();
      packets[channel] = new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice();
    }
    return { packets, values: decode(packets), capturedAt: new Date() };
  };
  try {
    return await Promise.race([read(), deadline]);
  } finally {
    clearTimeout(timeout);
    disconnect();
  }
}
