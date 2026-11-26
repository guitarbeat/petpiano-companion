import { maxNotes, readSong, sampleIDs, writeSong } from "./song-format.mjs";

const element = id => document.getElementById(id);
const picker = element("note-picker");
const sequence = element("song-notes");
const fileInput = element("song-file");
const status = element("song-status");
const previous = [];
let notes = [];
const audio = new Audio();
const play = element("play-song");
const audioStatus = element("audio-status");
const audioInput = element("audio-files");
let bank = new Map();
let playing = [];
let audioURL;
let playbackID = 0;

function button(label, accessibleLabel, onClick) {
  const key = document.createElement("button");
  key.type = "button";
  key.className = "secondary";
  key.textContent = label;
  key.setAttribute("aria-label", accessibleLabel);
  key.addEventListener("click", onClick);
  return key;
}

function render() {
  element("song-count").textContent = `${notes.length} / ${maxNotes}`;
  element("song-empty").hidden = notes.length > 0;
  element("song-undo").disabled = previous.length === 0;
  element("song-download").disabled = notes.length === 0;
  play.disabled = playing.length === 0 && (notes.length === 0 || bank.size === 0);
  play.textContent = playing.length ? "Stop preview" : "Play sequence";
  for (const key of picker.children) key.disabled = notes.length === maxNotes;
  sequence.replaceChildren(...notes.map((note, pos) => {
    const item = document.createElement("li");
    item.append(button(note, `Remove sample ${note} at position ${pos + 1}`, () => {
      edit(notes.filter((_, index) => index !== pos));
      const next = sequence.children[Math.min(pos, notes.length - 1)]?.firstElementChild;
      (next ?? picker.firstElementChild).focus();
    }));
    return item;
  }));
}

function edit(next) {
  if (playing.length) stopPreview();
  previous.push(notes);
  if (previous.length > 50) previous.shift();
  notes = next;
  status.textContent = "";
  render();
}

picker.append(...sampleIDs.map(note => button(note, `Add sample ${note}`, () => {
  if (notes.length < maxNotes) edit([...notes, note]);
})));

element("song-undo").addEventListener("click", () => {
  if (!previous.length) return;
  if (playing.length) stopPreview();
  notes = previous.pop();
  status.textContent = "";
  render();
  if (!previous.length) picker.firstElementChild.focus();
});

element("song-import").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
  const [file] = fileInput.files;
  if (!file) return;
  fileInput.value = "";
  const open = element("song-import");
  open.disabled = true;
  try {
    if (file.size > maxNotes * 4) throw new Error("This file is too large for a 25-note song.");
    const imported = readSong(await file.text());
    edit(imported);
    status.textContent = `Imported ${imported.length} samples.`;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    open.disabled = false;
    open.focus();
  }
});

element("song-download").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([writeSong(notes)], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "cs.pp";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
  status.textContent = "Downloaded cs.pp.";
});

function stopPreview() {
  playbackID++;
  playing = [];
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  if (audioURL) URL.revokeObjectURL(audioURL);
  audioURL = undefined;
}

function nextSample() {
  const id = playbackID;
  if (playing.length === 0) {
    stopPreview();
    audioStatus.textContent = "Preview finished.";
    render();
    return;
  }
  if (audioURL) URL.revokeObjectURL(audioURL);
  audioURL = URL.createObjectURL(playing[0]);
  audio.src = audioURL;
  audio.play().catch(() => {
    if (id !== playbackID) return;
    stopPreview();
    audioStatus.textContent = "Couldn’t play a WAV file from this folder.";
    render();
  });
}

audio.addEventListener("ended", () => {
  if (!playing.length || !audio.ended) return;
  playing.shift();
  nextSample();
});

element("load-audio").addEventListener("click", () => audioInput.click());
audioInput.addEventListener("change", () => {
  const candidates = new Map();
  for (const file of audioInput.files) {
    const match = /^raw_(\d+)\.wav$/i.exec(file.name);
    const note = match ? Number(match[1]) : 0;
    if (!sampleIDs.includes(note)) continue;
    if (candidates.has(note)) {
      audioStatus.textContent = "Choose a single volume folder inside RAW.";
      audioInput.value = "";
      return;
    }
    candidates.set(note, file);
  }
  stopPreview();
  bank = candidates;
  audioStatus.textContent = bank.size ? `Loaded ${bank.size} WAV samples for this tab.` : "No RAW_1.wav–RAW_18.wav files were found.";
  audioInput.value = "";
  render();
});

play.addEventListener("click", () => {
  if (playing.length) {
    stopPreview();
    audioStatus.textContent = "Preview stopped.";
    render();
    return;
  }
  const missing = [...new Set(notes)].filter(note => !bank.has(note));
  if (missing.length) {
    audioStatus.textContent = `This folder is missing samples ${missing.join(", ")}.`;
    return;
  }
  playing = notes.map(note => bank.get(note));
  audioStatus.textContent = "Playing sequence…";
  nextSample();
  render();
});

render();
