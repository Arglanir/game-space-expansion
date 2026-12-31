export function lastMusicalMeasure(score) {
  let lastNoteEnd = 0;
  for (const instruments of Object.values(score.variants)) {
    for (const notes of Object.values(instruments)) {
      for (const note of notes) lastNoteEnd = Math.max(lastNoteEnd, note.tick + note.duration);
    }
  }
  return Math.max(1, score.measureBoundaries.findIndex(tick => tick >= lastNoteEnd));
}

function noteSegment(notes, start, end, destination = start) {
  if (start >= end) return [];
  return notes.flatMap(note => {
    const first = Math.max(note.tick, start);
    const last = Math.min(note.tick + note.duration, end);
    return first < last ? [{ ...note, tick: destination + (first - start), duration: last - first }] : [];
  });
}

function tempoSegment(tempo, start, end, destination) {
  if (start >= end) return [];
  return [
    { tick: destination, bpm: tempo.findLast(entry => entry.tick <= start).bpm },
    ...tempo.filter(entry => entry.tick > start && entry.tick < end)
      .map(entry => ({ ...entry, tick: destination + (entry.tick - start) })),
  ];
}

export function copyMeasures(score, first, last, destination, insert) {
  const { measureBoundaries: original, tempo, variants } = score;
  const count = original.length - 1;
  if (![first, last, destination].every(Number.isSafeInteger) || first < 1 || last < first || last > count || destination < 1) {
    throw new Error('Indique une plage de mesures existante et une destination valide.');
  }
  const destinationIndex = destination - 1;
  if (destinationIndex - count > 10000) throw new Error('La destination ajouterait trop de mesures vides.');
  if (!insert && destination === first) return score;

  // Use the original score as the source, even when source and destination overlap.
  const boundaries = [...original];
  const lastDuration = original.at(-1) - original.at(-2);
  while (boundaries.length <= destinationIndex) boundaries.push(boundaries.at(-1) + lastDuration);
  const sourceStart = original[first - 1];
  const sourceEnd = original[last];
  const copyStart = boundaries[destinationIndex];
  const copyEnd = copyStart + (sourceEnd - sourceStart);
  const suffixIndex = insert ? destinationIndex : Math.min(destinationIndex + last - first + 1, boundaries.length - 1);
  const suffixStart = boundaries[suffixIndex];
  const originalEnd = original.at(-1);
  const measureBoundaries = [
    ...boundaries.slice(0, destinationIndex + 1),
    ...original.slice(first, last + 1).map(tick => copyStart + (tick - sourceStart)),
    ...boundaries.slice(suffixIndex + 1).map(tick => copyEnd + (tick - suffixStart)),
  ];
  if (!Number.isSafeInteger(measureBoundaries.at(-1))) throw new Error('La partition ne peut pas être allongée.');

  return {
    ...score,
    measureBoundaries,
    tempo: [
      ...tempo.filter(entry => entry.tick < copyStart),
      ...tempoSegment(tempo, sourceStart, sourceEnd, copyStart),
      ...tempoSegment(tempo, suffixStart, originalEnd, copyEnd),
    ].filter((entry, index, entries) => index === 0 || entry.bpm !== entries[index - 1].bpm),
    variants: Object.fromEntries(Object.entries(variants).map(([variant, instruments]) => [
      variant, Object.fromEntries(Object.entries(instruments).map(([instrument, notes]) => [instrument, [
        ...noteSegment(notes, 0, copyStart),
        ...noteSegment(notes, sourceStart, sourceEnd, copyStart),
        ...noteSegment(notes, suffixStart, originalEnd, copyEnd),
      ]])),
    ])),
  };
}
