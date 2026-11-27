import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { channels, serviceUUID, uuidFor } from "../web/piano.mjs";

const executable = fileURLToPath(new URL("../.petpiano-build/petpiano-ble", import.meta.url));

export class NativeGatt {
  constructor(device, launch = spawn) {
    this.device = device;
    this.launch = launch;
    this.connected = false;
  }

  async connect() {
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
    const { device, writable } = await receive;
    this.device = device;
    this.writable = new Set(writable);
    this.connected = true;
    return this;
  }

  async getPrimaryService() { return this; }

  async getCharacteristic(uuid) {
    return {
      properties: { write: this.writable.has(uuid) },
      readValue: async () => {
        const { bytes } = await this.request({ op: "read", uuid });
        return new DataView(Uint8Array.from(bytes).buffer);
      },
      writeValueWithResponse: bytes => this.request({ op: "write", uuid, bytes: [...bytes] }),
    };
  }

  request(command) {
    if (!this.connected) throw new Error("The macOS Bluetooth connection closed.");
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
