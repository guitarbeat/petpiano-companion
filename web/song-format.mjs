export const maxNotes = 25;
export const sampleIDs = Object.freeze(Array.from({ length: 18 }, (_, index) => index + 1));

export function sampleBank(files, nameOf) {
  const bank = new Map();
  for (const file of files) {
    const match = /^raw_(\d+)\.wav$/i.exec(nameOf(file));
    const note = match ? Number(match[1]) : 0;
    if (!sampleIDs.includes(note)) continue;
    if (bank.has(note)) throw new Error("Choose a single volume folder inside RAW.");
    bank.set(note, file);
  }
  return bank;
}

export function previewSequence(notes, bank) {
  const missing = [...new Set(notes)].filter(note => !bank.has(note));
  if (missing.length) throw new Error(`This folder is missing samples ${missing.join(", ")}.`);
  return notes.map(note => bank.get(note));
}

export function writeSong(notes) {
  if (notes.length < 1 || notes.length > maxNotes) {
    throw new Error(`A song must contain 1–${maxNotes} samples.`);
  }
  const invalidIndex = notes.findIndex(note => !sampleIDs.includes(note));
  if (invalidIndex !== -1) {
    throw new Error(`Entry ${invalidIndex + 1} must be a sample ID from 1 to 18.`);
  }
  return notes.join("\n") + "\n";
}

export function readSong(text) {
  const lines = text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  const notes = lines.map(line => /^(?:[1-9]|1[0-8])$/.test(line) ? Number(line) : NaN);
  writeSong(notes);
  return notes;
}
