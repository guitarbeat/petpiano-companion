import { sample } from "../web/piano.mjs";

export const fixturePackets = { ...sample, 35: [16, 133, 51, 55] };

// This function also runs in the browser, so it only uses its arguments.
export function createPianoFixture(packets) {
  const words = structuredClone(packets);
  const fixture = { writes: [], fail: false, ignoreWrites: false };
  fixture.gatt = {
    device: "piano-a",
    async connect() {
      if (fixture.fail) throw new DOMException("Offline", "NetworkError");
      this.connected = true;
      return this;
    },
    disconnect() { this.connected = false; },
    async getPrimaryService() { return this; },
    async getCharacteristic(uuid) {
      const channel = uuid.slice(0, 2);
      return {
        properties: { write: true },
        async readValue() { return new DataView(Uint8Array.from(words[channel]).buffer); },
        async writeValueWithResponse(value) {
          fixture.writes.push({ channel, bytes: [...value] });
          if (!fixture.ignoreWrites) words[channel] = [...value];
        },
      };
    },
  };
  return fixture;
}
