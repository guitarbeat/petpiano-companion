export const maxNotes = 25;
export const sampleIDs = Object.freeze(Array.from({ length: 18 }, (_, index) => index + 1));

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
