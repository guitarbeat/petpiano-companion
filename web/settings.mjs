import { settingField, writeLayout } from "./piano.mjs";

export const mealCount = 3;

const option = (value, token, label = token) => ({ value, token, label });
const numbers = (minimum, maximum, label = String) =>
  Array.from({ length: maximum - minimum + 1 }, (_, index) => {
    const value = minimum + index;
    return option(value, String(value), label(value));
  });
const toggle = [option(0, "off", "Off"), option(1, "on", "On")];

export const settings = {
  volume: { token: "volume", label: "Volume", button: "Set volume", choices: numbers(0, 7) },
  training: {
    token: "training", label: "Training mode", button: "Set mode",
    choices: [
      option(0, "normal", "Normal · tutor off"),
      ...numbers(1, 7, value => `Tutor · level ${value}`),
      option(8, "concert", "Concert"),
    ],
  },
  melody: { token: "melody-assist", label: "Melody assist", choices: toggle },
  limit: { token: "daily-limit", label: "Daily portion limit", min: 0, max: 255, unit: "portions" },
  doubleNote: { token: "double-note", label: "Double note", choices: toggle },
  songMode: {
    token: "song-selection", label: "Song selection",
    choices: [option(1, "custom", "Custom song"), option(2, "random", "Random library")],
  },
};

export const mealSettings = {
  mealEnabled: { token: "state", label: "state", choices: [option(0, "off", "Disabled"), option(1, "on", "Enabled")] },
  mealTime: { token: "time", label: "time", type: "time", step: 900, unit: "piano clock (24-hour)" },
  mealSize: { token: "size", label: "size", min: 0, max: 31, unit: "portions" },
};

export function settingChangeRequest(setting, input, { index, useToken = false } = {}) {
  const definition = index === undefined ? settings[setting] : mealSettings[setting];
  if (!definition || (index !== undefined && (!Number.isInteger(index) || index < 0 || index >= mealCount))) {
    throw new Error("Choose a valid setting and meal number.");
  }
  let value = input;
  if (definition.choices) {
    const choice = definition.choices.find(item => (useToken ? item.token : String(item.value)) === input);
    if (!choice) throw new Error(`Choose ${definition.choices.map(item => useToken ? item.token : item.label).join(", ")}.`);
    value = choice.value;
  } else if (definition.type !== "time") {
    value = input !== "" && (!useToken || /^\d+$/.test(input)) ? Number(input) : NaN;
    if (!Number.isInteger(value) || value < definition.min || value > definition.max) {
      throw new Error(`Enter an integer from ${definition.min} to ${definition.max}.`);
    }
  }
  const change = { layout: writeLayout, setting, value: index === undefined ? value : { index, input: value } };
  settingField(change.layout, change.setting, change.value);
  return change;
}

function choicesHelp(definition) {
  if (definition.choices) return definition.choices.map(choice => choice.token).join("|");
  return definition.type === "time" ? "HH:MM" : `${definition.min}–${definition.max}`;
}

export const cliSettingHelp = [
  ...Object.values(settings).map(definition => `  set ${definition.token} <${choicesHelp(definition)}>`),
  ...Object.values(mealSettings).map(definition => `  set meal <1–${mealCount}> ${definition.token} <${choicesHelp(definition)}>`),
].join("\n");

export function parseCliSetting(args) {
  const [name, input, field, mealValue] = args;
  if (name === "meal" && args.length === 4) {
    const setting = Object.keys(mealSettings).find(key => mealSettings[key].token === field);
    const index = /^\d+$/.test(input) ? Number(input) - 1 : NaN;
    return settingChangeRequest(setting, mealValue, { index, useToken: true });
  }
  if (args.length === 2) {
    const setting = Object.keys(settings).find(key => settings[key].token === name);
    return settingChangeRequest(setting, input, { useToken: true });
  }
  throw new Error("Use --help for the setting commands.");
}
