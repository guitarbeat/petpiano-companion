export const serviceUUID = "60462f12-9543-9999-12c8-58b459a2712d";
export const writeLayout = "firmware";
export const monitorIntervalMs = 30_000;
export const historyLimit = 25;
export const readingsSchemaVersion = 1;
export const channels = ["34", "35", "36", "37"];
export const uuidFor = channel => channel + "333333-2222-2222-1111-111100000000";

export const sample = {
  34: [0x03, 0x40, 0x82, 0xa0],
  35: [0x10, 0x85, 0x33, 0x27],
  36: [0x6a, 0xf4, 0xbd, 0x2e],
  37: [0x00, 0x1b, 0x38, 0x5c],
};

const field = (word, shift, mask) => (word >>> shift) & mask;
const readWord = bytes => bytes.reduce((word, byte) => (word << 8) | byte, 0) >>> 0;
const wordBytes = word => Uint8Array.of(word >>> 24, word >>> 16, word >>> 8, word);

export function decode(packets) {
  const words = {};
  for (const channel of channels) {
    const bytes = packets[channel];
    if (!bytes || bytes.length !== 4) {
      throw new Error(`Characteristic ${channel} requires four bytes.`);
    }
    words[channel] = readWord(bytes);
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

export function exportReadings(history, calibration) {
  const gramsPerPortion = estimateGrams(1, calibration) === null ? null : calibration;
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
  return JSON.stringify({ schemaVersion: readingsSchemaVersion, snapshots, gramsPerPortion }, null, 2);
}

const latestRead = new WeakMap();

export function settingField(layout, setting, value) {
  if (layout !== "firmware" && layout !== "upstream") throw new Error("Resolve the Bluetooth layout first.");
  const firmware = layout === "firmware";
  const field = (channel, shift, max, input = value) => {
    if (!Number.isInteger(input) || input < 0 || input > max) throw new Error("Invalid setting value.");
    return { channel, mask: max << shift, bits: input << shift };
  };
  switch (setting) {
    case "volume": return field(firmware ? "34" : "35", 3, 7);
    case "training":
      if (value === 8) return { channel: "34", mask: (7 << 24) | 3, bits: 1 };
      return { ...field("34", 24, 7), mask: (7 << 24) | 3 };
    case "melody": return field(firmware ? "34" : "35", 2, 1);
    case "limit": return field(firmware ? "34" : "35", 6, 255);
    case "doubleNote":
      if (firmware) return field("37", 29, 1);
      break;
    case "songMode":
      if (firmware && (value === 1 || value === 2)) return field("35", 15, 3);
      break;
    case "schedule":
      if (!firmware) return field("35", 31, 1);
      break;
    case "mealEnabled":
    case "mealTime":
    case "mealSize": {
      const { index, input } = value;
      if (!Number.isInteger(index) || index < 0 || index > 2) break;
      if (setting === "mealEnabled") return firmware
        ? field("34", 27 + index, 1, input)
        : field("37", index * 8 + 7, 1, input);
      if (setting === "mealSize") {
        if (firmware || index < 2) return field("35", 17 + index * 5, 31, input);
        break;
      }
      const match = /^(\d{2}):(00|15|30|45)$/.exec(input);
      if (!match || Number(match[1]) > 23) throw new Error("Choose a time at :00, :15, :30, or :45.");
      const hour = Number(match[1]);
      return field("37", index * (firmware ? 7 : 8), 127,
        Number(match[2]) / 15 | ((hour % 12 || 12) << 2) | ((hour >= 12 ? 1 : 0) << 6));
    }
  }
  throw new Error("This setting is unavailable for the selected Bluetooth layout.");
}

export function settingChange(packets, layout, setting, value) {
  const { channel, mask, bits } = settingField(layout, setting, value);
  const word = readWord(packets[channel]);
  if (channel === "34" && (word >>> 31)) {
    throw new Error("The dispense flag is set. Wait for it to clear before changing settings.");
  }
  const expected = ((word & ~mask) | bits) >>> 0;
  return {
    channel,
    bytes: expected === word ? null : wordBytes(expected),
    matches: actual => (readWord(actual[channel]) & mask) === (expected & mask),
  };
}

export async function readPiano(gatt, onPhase, timeoutMs = 15_000, change) {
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
      reject(new Error("Bluetooth operation timed out."));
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
    const characteristics = {};
    for (const channel of channels) {
      characteristics[channel] = await service.getCharacteristic(uuidFor(channel));
      checkTimeout();
    }
    async function snapshot() {
      const packets = {};
      for (const channel of channels) {
        const value = await characteristics[channel].readValue();
        checkTimeout();
        packets[channel] = new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice();
      }
      return { packets, values: decode(packets), capturedAt: new Date() };
    }
    // Read the write target immediately before editing the packed word.
    if (!change) return snapshot();
    const { layout, setting, value } = change;
    const { channel } = settingField(layout, setting, value);
    const characteristic = characteristics[channel];
    const current = await characteristic.readValue();
    checkTimeout();
    if (current.byteLength !== 4) throw new Error(`Characteristic ${channel} requires four bytes.`);
    const packet = new Uint8Array(current.buffer, current.byteOffset, current.byteLength);
    const command = settingChange({ [channel]: packet }, layout, setting, value);
    let writeError;
    if (command.bytes) {
      if (!characteristic.properties.write) throw new Error(`Characteristic ${channel} does not offer writes with response.`);
      onPhase("Writing setting and checking readback…");
      try {
        await characteristic.writeValueWithResponse(command.bytes);
      } catch (error) {
        writeError = error;
      }
      checkTimeout();
    }
    const result = await snapshot();
    const settingVerified = command.matches(result.packets);
    if (!settingVerified && writeError) throw writeError;
    return { ...result, settingVerified };
  };
  try {
    return await Promise.race([read(), deadline]);
  } finally {
    clearTimeout(timeout);
    disconnect();
  }
}
