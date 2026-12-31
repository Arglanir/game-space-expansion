export const scoreUrl = new URL('./partition.json', import.meta.url);
export const sampleIndexUrl = new URL('./samples/index.json', import.meta.url);
export const instrumentId = /^[a-z][a-z0-9_-]{0,39}$/;

const integer = (value, min, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && value >= min && value <= max;
const object = value => value && typeof value === 'object' && !Array.isArray(value);

export function validateTrack(notes, end) {
  if (!Array.isArray(notes)) throw new Error('La piste doit être un tableau de notes.');
  return notes.map((note, index) => {
    if (!object(note) || !integer(note.tick, 0, end - 1) || !integer(note.duration, 1, end - note.tick)
      || !integer(note.note, 0, 127) || !integer(note.velocity, 1, 127)) {
      throw new Error(`Note ${index + 1} : position, durée, hauteur ou vélocité invalide.`);
    }
    return { tick: note.tick, duration: note.duration, note: note.note, velocity: note.velocity };
  }).sort((first, second) => first.tick - second.tick || first.note - second.note);
}

export function validateScore(score) {
  if (!object(score) || score.version !== 1 || !integer(score.ticksPerQuarter, 1)) {
    throw new Error('Partition invalide : version 1 et ticksPerQuarter entier positif attendus.');
  }
  const { measureBoundaries, tempo, variants } = score;
  if (!Array.isArray(measureBoundaries) || measureBoundaries[0] !== 0 || measureBoundaries.length < 2
    || measureBoundaries.some((tick, index) => !integer(tick, 0) || (index > 0 && tick <= measureBoundaries[index - 1]))) {
    throw new Error('Les bornes de mesure doivent commencer à 0 et être strictement croissantes.');
  }
  const end = measureBoundaries.at(-1);
  if (!Array.isArray(tempo) || tempo[0]?.tick !== 0 || tempo.some((entry, index) => !object(entry)
    || !integer(entry.tick, 0, end - 1) || (index > 0 && entry.tick <= tempo[index - 1].tick)
    || !Number.isFinite(entry.bpm) || entry.bpm <= 0)) {
    throw new Error('Le tempo doit commencer à 0 et contenir des positions croissantes et des BPM positifs.');
  }
  if (!object(variants) || !Object.hasOwn(variants, 'normal')) throw new Error('Il manque le variant normal.');
  const tracks = Object.fromEntries(Object.entries(variants).map(([variant, instruments]) => {
    if (!instrumentId.test(variant) || !object(instruments)) throw new Error(`Variant invalide : ${variant}.`);
    return [variant, Object.fromEntries(Object.entries(instruments).map(([id, notes]) => {
      if (!instrumentId.test(id)) throw new Error(`Identifiant d’instrument invalide : ${id}.`);
      try { return [id, validateTrack(notes, end)]; }
      catch (error) { throw new Error(`${variant} / ${id} : ${error.message}`); }
    }))];
  }));
  return { version: 1, ticksPerQuarter: score.ticksPerQuarter, tempo: structuredClone(tempo),
    measureBoundaries: [...measureBoundaries], variants: tracks };
}

export async function loadScore() {
  const response = await fetch(scoreUrl);
  if (!response.ok) throw new Error(`Partition indisponible (${response.status}).`);
  return validateScore(await response.json());
}

export function hasNotes(score, variant) {
  return Object.values(score.variants[variant] ?? {}).some(notes => notes.length);
}
