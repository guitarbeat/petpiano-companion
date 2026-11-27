import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { channels, serviceUUID, uuidFor } from "../web/piano.mjs";

const executable = fileURLToPath(new URL("../.petpiano-build/petpiano-ble", import.meta.url));
const expectedCharacteristics = new Set(channels.map(uuidFor));

export class NativeGatt {
  constructor(device, launch = spawn) {
    this.device = device;
    this.launch = launch;
    this.connected = false;
  }

  async connect() {
    if (this.child) throw new Error("A macOS Bluetooth connection is already active.");
    const args = [serviceUUID, ...channels.map(uuidFor)];
    if (this.device) args.push(this.device);
    const child = this.launch(executable, args, { stdio: ["pipe", "pipe", "inherit"] });
    this.child = child;
    const output = createInterface({ input: child.stdout });
    const receive = new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
    });
    const fail = error => {
      if (this.child !== child) return;
      this.connected = false;
      this.pending?.reject(error);
      this.pending = undefined;
    };
    output.on("line", line => {
      if (this.child !== child || !this.pending) return;
      const { resolve, reject } = this.pending;
      this.pending = undefined;
      try {
        const reply = JSON.parse(line);
        if (reply.error) throw new Error(reply.error);
        resolve(reply);
      } catch (error) {
        reject(error);
      }
    });
    child.on("error", error => fail(error.code === "ENOENT"
      ? new Error("Build the macOS Bluetooth bridge first with npm run cli:build.")
      : error));
    child.stdin.on("error", fail);
    child.on("close", () => {
      fail(new Error("The macOS Bluetooth connection closed."));
      if (this.child === child) this.child = undefined;
    });
    try {
      const { device, writable } = await receive;
      if (this.child !== child) throw new Error("The macOS Bluetooth connection closed.");
      if (typeof device !== "string" || !device || !Array.isArray(writable) ||
          !writable.every(uuid => expectedCharacteristics.has(uuid)) ||
          (this.device && this.device.toLowerCase() !== device.toLowerCase())) {
        throw new Error("The macOS Bluetooth bridge returned unexpected device information.");
      }
      this.device = device;
      this.writable = new Set(writable);
      this.connected = true;
      return this;
    } catch (error) {
      if (this.child === child) this.disconnect();
      throw error;
    }
  }

  async getPrimaryService() { return this; }

  async getCharacteristic(uuid) {
    return {
      properties: { write: this.writable.has(uuid) },
      readValue: async () => {
        const { bytes } = await this.request({ op: "read", uuid });
        if (!Array.isArray(bytes) || bytes.length !== 4 ||
            !bytes.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) {
          throw new Error("The macOS Bluetooth bridge returned an invalid piano reading.");
        }
        return new DataView(Uint8Array.from(bytes).buffer);
      },
      writeValueWithResponse: async bytes => {
        const { ok } = await this.request({ op: "write", uuid, bytes: [...bytes] });
        if (ok !== true) throw new Error("The macOS Bluetooth bridge did not acknowledge the write.");
      },
    };
  }

  request(command) {
    if (!this.connected) throw new Error("The macOS Bluetooth connection closed.");
    if (this.pending) throw new Error("A macOS Bluetooth request is already in progress.");
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
      this.child.stdin.write(JSON.stringify(command) + "\n");
    });
  }

  disconnect() {
    const child = this.child;
    if (!child) return;
    this.child = undefined;
    this.connected = false;
    this.pending?.reject(new Error("The macOS Bluetooth connection closed."));
    this.pending = undefined;
    const fallback = setTimeout(() => child.kill(), 1500);
    fallback.unref();
    child.once("close", () => clearTimeout(fallback));
    if (child.stdin.writable) child.stdin.end('{"op":"disconnect"}\n');
  }
}
