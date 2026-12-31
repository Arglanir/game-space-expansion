import { createPlayer } from './player.js';
import { hasNotes, instrumentId, loadScore, validateScore, validateTrack } from './score.js';
import { copyMeasures, lastMusicalMeasure } from './measures.js';

const byId = id => document.getElementById(id);
const grid = byId('grid');
const roll = byId('roll');
const noteLayer = byId('notes');
const noteForm = byId('note-form');
const copyDialog = byId('copy-dialog');
const noteFields = ['tick', 'duration', 'pitch', 'velocity'].map(byId);
const history = [];
const rowHeight = 24;
const names = ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
const nameOf = note => `${names[note % 12]}${Math.floor(note / 12) - 1}`;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const defaultInstruments = () => ({ contrebasse: [], harpe: [], flute: [] });
let score = { version: 1, ticksPerQuarter: 480, tempo: [{ tick: 0, bpm: 80 }],
  measureBoundaries: [0, 1920, 3840, 5760, 7680], variants: { normal: defaultInstruments() } };
let variant = 'normal';
let instrument = 'contrebasse';
let selected;
let step = 240;
let lowest = 48;
let highest = 72;
let drag;
let player;
let playback = 0;
let changed = false;
let noteDraft = [];

const endOfScore = () => score.measureBoundaries.at(-1);
const tracks = () => score.variants[variant];
const track = () => tracks()?.[instrument];
const scale = () => Math.min(29 / step, 250000 / endOfScore());

function message(text, error = false) {
  byId('status').textContent = text;
  byId('status').toggleAttribute('data-error', error);
}

function labelOption(value, label = value) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  return option;
}

function chooseTrack(id = instrument) {
  instrument = Object.hasOwn(tracks() ?? {}, id) ? id : Object.keys(tracks() ?? {})[0];
  selected = undefined;
  const pitches = (track() ?? []).map(note => note.note);
  lowest = pitches.length ? Math.max(0, pitches.reduce((a, b) => Math.min(a, b)) - 1) : 48;
  highest = pitches.length ? Math.min(127, pitches.reduce((a, b) => Math.max(a, b)) + 1) : 72;
  render();
  roll.scrollTop = 0;
}

function syncNoteForm() {
  byId('apply-note').textContent = selected ? 'Appliquer la modification' : 'Ajouter la note';
  byId('apply-note').disabled = !track();
  byId('delete-note').disabled = byId('deselect').disabled = !selected;
  if (selected) {
    byId('tick').value = selected.tick;
    byId('duration').value = selected.duration;
    byId('pitch').value = selected.note;
    byId('velocity').value = selected.velocity;
  }
  noteDraft = noteFields.map(field => field.value);
  syncUndo();
}

const hasNoteDraft = () => Boolean(track()) && noteFields.some((field, index) => field.value !== noteDraft[index] || field.validity.badInput);

function syncUndo() {
  byId('undo').disabled = !history.length && !hasNoteDraft();
}

function place(element, note) {
  element.style.left = `${note.tick * scale()}px`;
  element.style.top = `${(highest - note.note) * rowHeight + 2}px`;
  element.style.width = `${Math.max(2, note.duration * scale())}px`;
}

function renderNotes() {
  const notes = (track() ?? []).flatMap((note, index) => {
    if (note.note < lowest || note.note > highest) return [];
    const element = document.createElement('div');
    element.className = note === selected ? 'note selected' : 'note';
    element.dataset.index = index;
    element.title = `${nameOf(note.note)} · ${note.tick} + ${note.duration} ticks · vélocité ${note.velocity}`;
    const handle = document.createElement('span');
    handle.className = 'handle';
    element.append(handle);
    place(element, note);
    return [element];
  });
  noteLayer.replaceChildren(...notes);
  byId('clear-score').disabled = !Object.keys(score.variants).some(id => hasNotes(score, id));
  byId('trim-measures').disabled = lastMusicalMeasure(score) === score.measureBoundaries.length - 1;
  syncNoteForm();
}

function highlightScale() {
  const root = Number(byId('root-note').value);
  const minor = byId('minor-scale').checked;
  const chord = [minor ? 3 : 4, 7];
  const scaleDegrees = minor ? [2, 5, 8, 10] : [2, 5, 9, 11];
  const rows = byId('lines').children;
  for (const [index, label] of Array.from(byId('pitches').children).entries()) {
    const interval = (highest - index - root + 12) % 12;
    const role = interval === 0 ? 'root' : chord.includes(interval) ? 'chord' : scaleDegrees.includes(interval) ? 'scale' : '';
    if (role) {
      label.dataset.scaleRole = rows[index].dataset.scaleRole = role;
    } else {
      delete label.dataset.scaleRole;
      delete rows[index].dataset.scaleRole;
    }
  }
}

function renderGrid() {
  const width = endOfScore() * scale();
  const cell = step * scale();
  grid.style.width = `${width}px`;
  grid.style.height = `${(highest - lowest + 1) * rowHeight}px`;
  grid.style.backgroundImage = cell < 4 ? '' : `repeating-linear-gradient(90deg, #46577788 0 1px, transparent 1px ${cell}px)`;
  const lines = document.createDocumentFragment();
  const labels = document.createDocumentFragment();
  for (let pitch = highest; pitch >= lowest; pitch -= 1) {
    const row = document.createElement('div');
    row.className = names[pitch % 12].endsWith('♯') ? 'row accidental' : 'row';
    lines.append(row);
    const label = document.createElement('span');
    label.textContent = `${nameOf(pitch)} · ${pitch}`;
    labels.append(label);
  }
  const timeline = document.createDocumentFragment();
  score.measureBoundaries.slice(0, -1).forEach((tick, index) => {
    const position = `${tick * scale()}px`;
    const line = document.createElement('div');
    line.className = 'measure-line';
    line.style.left = position;
    lines.append(line);
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.measure = index;
    button.style.left = position;
    button.style.width = `${(score.measureBoundaries[index + 1] - tick) * scale()}px`;
    button.textContent = index + 1;
    button.title = `Mesure ${index + 1}`;
    button.setAttribute('aria-pressed', index === Number(byId('measure').value));
    timeline.append(button);
  });
  byId('lines').replaceChildren(lines);
  byId('pitches').replaceChildren(labels);
  highlightScale();
  byId('timeline').replaceChildren(timeline);
  byId('lowest').value = lowest;
  byId('highest').value = highest;
  renderNotes();
}

function render() {
  const variants = [...new Set(['normal', 'combat', 'finale', ...Object.keys(score.variants)])];
  byId('variant').replaceChildren(...variants.map(id => labelOption(id)));
  byId('variant').value = variant;
  const measure = Number(byId('measure').value);
  byId('measure').replaceChildren(...score.measureBoundaries.slice(0, -1).map((_, index) => labelOption(index, index + 1)));
  byId('measure').value = Math.min(measure, score.measureBoundaries.length - 2);
  const buttons = Object.keys(tracks() ?? {}).map(id => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.instrument = id;
    button.textContent = id;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', id === instrument);
    return button;
  });
  byId('tracks').replaceChildren(...buttons);
  for (const id of ['remove-track', 'paste-track', 'show-track', 'solo']) byId(id).disabled = !track();
  byId('metadata').textContent = `${score.tempo[0].bpm} BPM · ${score.measureBoundaries.length - 1} mesures`;
  renderGrid();
}

function stop() {
  playback += 1;
  player?.stop();
  byId('cursor').hidden = true;
}

function updateScore() {
  history.push({ score: structuredClone(score), variant, instrument, lowest, highest,
    noteIndex: selected ? track().indexOf(selected) : -1, measure: byId('measure').value, scrollLeft: roll.scrollLeft });
  if (history.length > 50) history.shift();
  changed = true;
  stop();
}

function undo() {
  if (drag) finishDrag({ pointerId: drag.id }, false);
  else if (hasNoteDraft()) {
    noteFields.forEach((field, index) => { field.value = noteDraft[index]; });
    syncUndo();
    message('Saisie de la note annulée.');
  } else if (history.length) {
    stop();
    const previous = history.pop();
    ({ score, variant, instrument, lowest, highest } = previous);
    selected = track()?.[previous.noteIndex];
    render();
    changeMeasure(Number(previous.measure));
    roll.scrollLeft = previous.scrollLeft;
    message('Dernière modification annulée.');
  }
}

function changeMeasure(index, scroll = false) {
  byId('measure').value = index;
  for (const button of byId('timeline').children) button.setAttribute('aria-pressed', Number(button.dataset.measure) === index);
  if (scroll) roll.scrollLeft = score.measureBoundaries[index] * scale();
}

function pointerPosition(event) {
  const rect = grid.getBoundingClientRect();
  const rawTick = clamp((event.clientX - rect.left) / scale(), 0, endOfScore() - 1);
  return { tick: Math.floor(rawTick / step) * step,
    note: clamp(highest - Math.floor((event.clientY - rect.top) / rowHeight), lowest, highest) };
}

grid.addEventListener('pointerdown', event => {
  if (event.button !== 0 || drag || !track()) return;
  const point = pointerPosition(event);
  const element = event.target.closest('.note');
  const existing = element && track()[element.dataset.index];
  const preview = document.createElement('div');
  preview.className = 'note preview';
  const note = existing ? { ...existing } : { ...point, duration: Math.min(step, endOfScore() - point.tick),
    velocity: clamp(byId('velocity').valueAsNumber || 80, 1, 127) };
  const mode = existing ? (event.target.classList.contains('handle') ? 'resize' : 'move') : 'draw';
  drag = { id: event.pointerId, point, existing, note, preview, mode };
  noteLayer.append(preview);
  place(preview, note);
  grid.setPointerCapture(event.pointerId);
  if (event.pointerType === 'mouse') {
    roll.focus({ preventScroll: true });
    event.preventDefault();
  }
});

grid.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  const point = pointerPosition(event);
  const delta = point.tick - drag.point.tick;
  const { note, existing, mode } = drag;
  if (mode === 'move') {
    note.tick = clamp(existing.tick + delta, 0, endOfScore() - note.duration);
    note.note = clamp(existing.note + point.note - drag.point.note, lowest, highest);
  } else if (mode === 'resize') {
    note.duration = clamp(existing.duration + delta, 1, endOfScore() - note.tick);
  } else {
    note.tick = Math.min(point.tick, drag.point.tick);
    note.duration = Math.min(Math.abs(delta) + step, endOfScore() - note.tick);
  }
  place(drag.preview, note);
});

function finishDrag(event, commit) {
  if (drag?.id !== event.pointerId) return;
  const { existing, note, preview } = drag;
  drag = undefined;
  preview.remove();
  if (!commit) return;
  if (!existing || Object.keys(note).some(key => note[key] !== existing[key])) {
    updateScore();
    if (existing) Object.assign(existing, note);
    else track().push(note);
  }
  selected = existing ?? note;
  renderNotes();
}

grid.addEventListener('pointerup', event => finishDrag(event, true));
grid.addEventListener('pointercancel', event => finishDrag(event, false));
grid.addEventListener('lostpointercapture', event => finishDrag(event, false));

function deleteNote() {
  if (!selected) return;
  updateScore();
  track().splice(track().indexOf(selected), 1);
  selected = undefined;
  renderNotes();
}

byId('delete-note').addEventListener('click', deleteNote);
roll.addEventListener('keydown', event => {
  if (event.key !== 'Delete' || !selected) return;
  event.preventDefault();
  deleteNote();
});
byId('deselect').addEventListener('click', () => { selected = undefined; renderNotes(); });
byId('undo').addEventListener('click', undo);
noteForm.addEventListener('input', syncUndo);
document.addEventListener('keydown', event => {
  if (copyDialog.open) return;
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'z') return;
  if (event.target.matches?.('input, textarea, [contenteditable]') && !noteFields.includes(event.target)) return;
  if (!drag && !history.length && !hasNoteDraft()) return;
  event.preventDefault();
  undo();
});
noteForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!track()) return;
  try {
    const [note] = validateTrack([{ tick: byId('tick').valueAsNumber, duration: byId('duration').valueAsNumber,
      note: byId('pitch').valueAsNumber, velocity: byId('velocity').valueAsNumber }], endOfScore());
    if (selected && Object.keys(note).every(key => note[key] === selected[key])) return;
    updateScore();
    if (selected) Object.assign(selected, note);
    else {
      track().push(note);
      selected = note;
    }
    lowest = Math.min(note.note, lowest);
    highest = Math.max(note.note, highest);
    renderGrid();
    message('Note enregistrée.');
  } catch (error) { message(error.message, true); }
});

byId('tracks').addEventListener('click', event => {
  const id = event.target.dataset.instrument;
  if (!id) return;
  chooseTrack(id);
  byId('tracks').querySelector('[aria-selected="true"]')?.focus();
});
byId('variant').addEventListener('change', event => {
  stop();
  variant = event.target.value;
  chooseTrack();
});
byId('duplicate').addEventListener('click', () => {
  if (hasNotes(score, 'combat') && !confirm('Remplacer les notes du variant combat ?')) return;
  updateScore();
  score.variants.combat = structuredClone(score.variants.normal);
  variant = 'combat';
  chooseTrack();
  message('Le variant normal a été copié vers combat.');
});
byId('add-track').addEventListener('submit', event => {
  event.preventDefault();
  const field = byId('track-id');
  const id = field.value.trim();
  if (!instrumentId.test(id) || Object.hasOwn(tracks() ?? {}, id)) return message('Identifiant invalide ou déjà utilisé.', true);
  updateScore();
  score.variants[variant] ??= {};
  tracks()[id] = [];
  field.value = '';
  chooseTrack(id);
});
byId('remove-track').addEventListener('click', () => {
  if (!track() || (track().length && !confirm(`Retirer ${instrument} et ses notes ?`))) return;
  updateScore();
  delete tracks()[instrument];
  chooseTrack();
});
byId('step').addEventListener('change', event => {
  if (!event.target.validity.valid || !Number.isInteger(event.target.valueAsNumber)) {
    event.target.value = step;
    return;
  }
  step = event.target.valueAsNumber;
  if (!selected) byId('duration').value = step;
  renderGrid();
});
for (const id of ['lowest', 'highest']) byId(id).addEventListener('change', event => {
  const value = event.target.valueAsNumber;
  if (event.target.validity.valid && Number.isInteger(value)) {
    if (id === 'lowest') lowest = Math.min(value, highest);
    else highest = Math.max(value, lowest);
  }
  renderGrid();
});
byId('touch-draw').addEventListener('change', event => grid.classList.toggle('draw-touch', event.target.checked));
byId('measure').addEventListener('change', event => changeMeasure(Number(event.target.value), true));
byId('add-measure').addEventListener('click', () => {
  const last = endOfScore();
  const duration = last - score.measureBoundaries.at(-2);
  if (!Number.isSafeInteger(last + duration)) return message('La partition ne peut pas être allongée.', true);
  updateScore();
  score.measureBoundaries.push(last + duration);
  render();
  const index = score.measureBoundaries.length - 2;
  changeMeasure(index, true);
  message(`Mesure ${index + 1} ajoutée à tous les variants.`);
});
byId('trim-measures').addEventListener('click', () => {
  const last = lastMusicalMeasure(score);
  const removed = score.measureBoundaries.length - 1 - last;
  if (!removed) return;
  updateScore();
  score.measureBoundaries.length = last + 1;
  score.tempo = score.tempo.filter(entry => entry.tick < endOfScore());
  render();
  message(removed === 1 ? 'Une mesure vide retirée en fin de partition.' : `${removed} mesures vides retirées en fin de partition.`);
});

byId('copy-measures').addEventListener('click', () => {
  const count = score.measureBoundaries.length - 1;
  const last = lastMusicalMeasure(score);
  byId('copy-first').max = byId('copy-last').max = count;
  byId('copy-first').value = 1;
  byId('copy-last').value = last;
  byId('copy-destination').value = last + 1;
  byId('copy-insert').checked = false;
  byId('copy-error').hidden = true;
  copyDialog.showModal();
});
byId('cancel-copy').addEventListener('click', () => copyDialog.close());
byId('copy-form').addEventListener('submit', event => {
  event.preventDefault();
  const first = byId('copy-first').valueAsNumber;
  const last = byId('copy-last').valueAsNumber;
  const destination = byId('copy-destination').valueAsNumber;
  const insert = byId('copy-insert').checked;
  try {
    const result = copyMeasures(score, first, last, destination, insert);
    copyDialog.close();
    if (result === score) return message('Les mesures sont déjà à cet emplacement.');
    updateScore();
    score = result;
    selected = undefined;
    render();
    changeMeasure(destination - 1, true);
    message(`Copie effectuée à partir de la mesure ${destination}.`);
  } catch (error) {
    byId('copy-error').textContent = error.message;
    byId('copy-error').hidden = false;
  }
});
byId('clear-score').addEventListener('click', () => {
  if (!confirm('Effacer toutes les notes de tous les variants ? Les mesures, le tempo et les instruments seront conservés.')) return;
  updateScore();
  for (const instruments of Object.values(score.variants)) {
    for (const notes of Object.values(instruments)) notes.length = 0;
  }
  selected = undefined;
  render();
  message('Toutes les notes ont été effacées. Ctrl+Z pour les rétablir.');
});
byId('timeline').addEventListener('click', event => {
  if (event.target.dataset.measure !== undefined) changeMeasure(Number(event.target.dataset.measure));
});

byId('ignore-samples').addEventListener('change', () => {
  stop();
  message(byId('ignore-samples').checked ? 'Prochaine écoute : sons synthétiques.' : 'Prochaine écoute : instruments enregistrés si disponibles.');
});

byId('play').addEventListener('click', async () => {
  const solo = byId('solo').checked ? instrument : undefined;
  if (!hasNotes(score, variant) || (solo && !track()?.length)) return message('Aucune note à jouer.', true);
  stop();
  const run = playback;
  try {
    player ??= createPlayer();
    const useSamples = !byId('ignore-samples').checked;
    player.setUseSamples(useSamples);
    player.setVolume(0.75);
    await player.unlock();
    if (useSamples) await player.loadSamples();
    if (run !== playback) return;
    const tick = score.measureBoundaries[Number(byId('measure').value)];
    player.start(score, { variant, tick, loop: false, solo });
    const cursor = byId('cursor');
    function showPosition() {
      if (run !== playback) return;
      const position = player.position();
      cursor.hidden = position === null;
      if (position === null) {
        message('Lecture terminée.');
        return;
      }
      cursor.style.left = `${position * scale()}px`;
      requestAnimationFrame(showPosition);
    }
    showPosition();
    message('Lecture en cours.');
  } catch (error) { message(`Lecture indisponible : ${error.message}`, true); }
});
byId('stop').addEventListener('click', () => { stop(); message('Lecture arrêtée.'); });

const json = byId('json');
for (const wrapper of document.querySelectorAll('.with-tooltip')) {
  const tooltip = wrapper.querySelector('[role="tooltip"]');
  const position = () => {
    const left = wrapper.getBoundingClientRect().left;
    const rightLimit = document.documentElement.clientWidth - tooltip.offsetWidth - 16;
    wrapper.style.setProperty('--tooltip-offset', `${Math.min(0, rightLimit - left)}px`);
  };
  wrapper.addEventListener('pointerenter', position);
  wrapper.addEventListener('focusin', position);
}
const format = value => JSON.stringify(value, null, 2);
const exportScore = () => format(validateScore(score));
function importScore(text) {
  const imported = validateScore(JSON.parse(text));
  updateScore();
  score = imported;
  variant = 'normal';
  chooseTrack();
  changeMeasure(0, true);
  message('Partition importée.');
}
byId('show-track').addEventListener('click', () => { json.value = format(validateTrack(track(), endOfScore())); });
byId('show-score').addEventListener('click', () => { json.value = exportScore(); });
byId('paste-score').addEventListener('click', () => {
  try { importScore(json.value); }
  catch (error) { message(error.message, true); }
});
byId('paste-track').addEventListener('click', () => {
  try {
    const notes = validateTrack(JSON.parse(json.value), endOfScore());
    updateScore();
    tracks()[instrument] = notes;
    chooseTrack();
    message('Piste importée.');
  } catch (error) { message(error.message, true); }
});
byId('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(json.value);
    message('JSON copié.');
  } catch {
    json.select();
    message('JSON sélectionné. Utilise le raccourci de copie de ton navigateur.');
  }
});
byId('download').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([exportScore(), '\n'], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'partition.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
byId('file').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try { importScore(await file.text()); }
  catch (error) { message(error.message, true); }
  finally { event.target.value = ''; }
});

byId('root-note').replaceChildren(...names.map((name, pitch) => labelOption(pitch, name)));
for (const id of ['root-note', 'minor-scale']) byId(id).addEventListener('change', highlightScale);
chooseTrack();
try {
  const loaded = await loadScore();
  if (!changed) {
    score = loaded;
    chooseTrack();
    message('partition.json chargée.');
  }
} catch (error) {
  if (!changed) message(`${error.message} Tu peux ouvrir un fichier JSON ou commencer sur la grille vide.`, true);
}
