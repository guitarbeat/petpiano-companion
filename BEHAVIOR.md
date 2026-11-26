# Stock firmware behavior

These findings apply to the SHA-256-pinned `Frmware/main.bin` identified
in [FIRMWARE.md](FIRMWARE.md). Addresses are ESP32 virtual addresses.
Names in the task table come from the image's task-creation literals.
Other labels describe observed behavior. This pass is static analysis.

| Task | Entry | Role |
| --- | --- | --- |
| MainLogicTask | `0x400d6e64` | Training timers, reward dispatch, settings and custom-song button actions |
| KeyboardHandlingTask | `0x400d8f8c` | Key input, mode and reward gates |
| MotorHandlingTask | `0x400d9304` | Dispense requests, daily limit and jam handling |
| RTCHandlingTask | `0x400da32c` | Clock reads, meal scheduling and counter reset |
| AudioTask | `0x400da494` | Sample playback and I2S output |
| SDCardTask | `0x400db214` | Card insertion/removal and loading configuration and song data |
| BatteryTask | `0x400dc304` | Power-input state and battery ADC |

## Key press to training reward

The keyboard worker consumes events from an interrupt-fed queue, with
MCP23017 input at I2C address `0x20` and two direct key inputs. In its
general play path it checks card state, the motor's daily limit and jam
state, and the mode-1 play-window flag. The closed-window branch at
`0x400dccc4` reports the condition and waits for key release.

The play handler at `0x400dccfc` calls the note selector, then updates
training state only when the cooldown is zero. Level 0 arms a reward
countdown of 3. At nonzero levels it resets the training timers and calls
the progression helper at `0x400d8ee8`. When the streak equals the level,
the helper clears the attempts counter and sets the reward countdown to
the current step multiplied by the delay factor. Steps advance through
3. Completing step 3 can advance the level and reset the step to 1.
The helper also has a branch that resets the step and reduces the level
after attempts exceed the configured maximum. The main loop resets level
and step after their respective timers expire. Its delay call uses 100
RTOS ticks per iteration. The settings loader at `0x400daaec` maps
`level_reset_time`, `step_reset_time`, `cooldown_time`,
`max_time_between_notes`, `food_drop_delay_factor`, and
`max_number_of_attempts` from `/sdcard/config.pp` to these controls.

When the reward countdown reaches zero, the main loop queues one motor
unit if the motor is idle. The BLE-visible reward-due counter increments
on both the queue and motor-busy paths (`0x400d6f4f–0x400d6f56`).
It lives at state offset `0x6b` and is packed into characteristic 34
bits 14–21 (`0x400dcde7`). It is distinct from the motor worker's
successful-request counter at state offset `0x6a`.

## Dispensing and scheduled play

The motor worker tests its successful-request count against the daily
limit before accepting a request (`0x400d9394`), and checks the jam latch
before that comparison. The motor routine at `0x400d920c` waits for rotor
feedback routed from the GPIO 35 interrupt through `0x40083ce8`. It
consumes one feedback event per requested unit, retries by toggling the
drive at miss counter 8, and stops and latches a jam when the counter
exceeds 16. A completed request increments the count once at
`0x400d92fd`, even for a request that waits for multiple feedback events.
The counter measures completed requests. Actual food delivery depends on
the mechanism.

The RTC worker reads seven registers from I2C address `0x68`
(`0x400d9b15–0x400d9b49`) and converts all seven bytes from BCD. Ghidra's
pseudocode omits the hardware loop there. The final register supplies
the two-digit year packed into characteristic 36 bits 26–31. The six-bit
wire field can only represent 0–63.

The schedule routine at `0x400d9f44` compares hour, minute, and AM/PM
against three enabled slots. Mode 0 queues requests against each slot's
configured portion budget. Mode 1 queues a request with a cue and opens
the play window by storing 30 in its countdown
(`0x400da07b`, `0x400da0f3`, `0x400da175`). RTCHandlingTask passes
6,000 ticks to its delay call. The window is expressed here in RTC-loop
iterations because wall-clock timing also depends on the tick rate and
when the match is re-evaluated. The midnight condition clears both
counters with a single halfword store at `0x400da296`.

## Battery and power indication

BatteryTask reads GPIO 4. On its low branch it stores 1 at state offset
`0xa4` and samples ADC channel 4, writing a percentage byte at `0xa8`.
On the high transition it stores 0 at `0xa4`. The GATT schedule read
packs these at bits 28 and 21–27 respectively (`0x400dcfe6` and
`0x400dcfef`). A previously sampled percentage can remain in the byte
after a power transition. Physical wall-adapter polarity still needs a
bench comparison.

## Audio and custom songs

The playback enqueue function at `0x400da3c4` opens `/sdcard/%s` in binary
read mode, starts reading at offset `0x2c`, and keeps up to four active
sample records. AudioTask reads streams in 16-bit units into a sample
buffer and writes to I2S. The note selector at `0x400d7328` constructs
paths such as `RAW/<volume>/RAW_<note>.wav`. The assisted path picks a
melody and advances its playback index; the custom melody selector
(`0x400d6d88`) derives its end index from the stored length.

The SD-card insertion path calls the custom-song loader at `0x400daf4c`.
It reads `/sdcard/cs.pp` as numeric text, with a five-byte line buffer
including the terminator, and stores one byte per parsed value. The
array has 25 slots at state offsets `0xac–0xc4`, with the length at
`0xc7`. A missing file selects the built-in 25-entry default
(`0x400da9f8`). The writer at `0x400daa80` emits one decimal number and
newline per entry. MainLogicTask can save the locally recorded sequence
there. The local recording handler at `0x400dc7b0` stores sample IDs
1–18. Those are the IDs supported by the web editor. The characteristic
35 custom-song field selects a mode; the
observed GATT definitions contain no bulk song payload characteristic.

## Reproduction and open checks

Use the headless `trace` command in [FIRMWARE.md](FIRMWARE.md) with the
addresses above. Useful cross-checks are the task literals at
`0x400d06c0–0x400d0704`, the two stores to offsets `0x6a` and `0x6b`,
and the song file mode and format literals referenced by the loader
and writer.

The exact progression inputs and key-to-note mapping still need a
complete trace. The I2S format, behavior with malformed song files,
hardware timing, and the effective GATT write contract remain open.
