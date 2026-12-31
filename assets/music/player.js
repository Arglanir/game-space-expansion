import { hasNotes, instrumentId, sampleIndexUrl } from './score.js';

const release = 0.18;
const sustainedInstruments = new Set(['flute', 'contrebasse']);
const frequency = note => 440 * 2 ** ((note - 69) / 12);

function prepareSustain(buffer, note) {
  if (buffer.duration < 0.1) return undefined;
  const start = Math.floor(buffer.length * 0.35);
  const nominalEnd = Math.floor(buffer.length * 0.75);
  const fade = Math.min(Math.round(buffer.sampleRate * 0.035), Math.floor(start / 2));
  const search = Math.min(Math.ceil(buffer.sampleRate / frequency(note)), Math.floor((nominalEnd - start - fade) / 2));
  const reference = buffer.getChannelData(0);
  const stride = Math.max(1, Math.floor(fade / 128));
  let end = nominalEnd;
  let bestError = Infinity;
  // Find a nearby phase match, then blend into the frames immediately before the loop start.
  for (let candidate = nominalEnd - search; candidate <= nominalEnd + search; candidate += 1) {
    let error = 0;
    for (let frame = 1; frame <= fade; frame += stride) {
      error += (reference[candidate - frame] - reference[start - frame]) ** 2;
    }
    if (error < bestError) {
      bestError = error;
      end = candidate;
    }
  }
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let frame = 0; frame < fade; frame += 1) {
      const mix = (1 - Math.cos(Math.PI * (frame + 1) / fade)) / 2;
      data[end - fade + frame] = data[end - fade + frame] * (1 - mix) + data[start - fade + frame] * mix;
    }
  }
  return { start: start / buffer.sampleRate, end: end / buffer.sampleRate };
}

function sampleBank(context) {
  const samples = new Map();
  let loading;
  return {
    load() {
      loading ??= (async () => {
        const response = await fetch(sampleIndexUrl);
        if (!response.ok) return;
        const index = await response.json();
        await Promise.all(Object.entries(index).filter(([id, notes]) => instrumentId.test(id) && Array.isArray(notes))
          .flatMap(([id, notes]) => [...new Set(notes)].filter(note => Number.isInteger(note) && note >= 0 && note <= 127)
            .map(async note => {
              try {
                const response = await fetch(new URL(`${id}/${note}.wav`, sampleIndexUrl));
                if (!response.ok) return;
                const buffer = await context.decodeAudioData(await response.arrayBuffer());
                const sustain = sustainedInstruments.has(id) ? prepareSustain(buffer, note) : undefined;
                if (!samples.has(id)) samples.set(id, []);
                samples.get(id).push({ note, buffer, sustain });
              } catch { /* Keep the oscillator fallback for unreadable samples. */ }
            })));
      })().catch(() => {});
      return loading;
    },
    nearest(id, note) {
      return samples.get(id)?.reduce((best, sample) =>
        Math.abs(sample.note - note) < Math.abs(best.note - note) ? sample : best);
    },
  };
}

function playVoice(context, output, sample, { instrument, note, velocity }, time, voices) {
  const pluck = instrument === 'harpe' && !sample;
  const gain = context.createGain();
  const source = sample ? context.createBufferSource() : context.createOscillator();
  const peak = (velocity / 127) ** 1.5 * (sample ? 0.34 : 0.21);
  const attack = pluck || sample ? 0.007 : 0.045;
  if (sample) {
    source.buffer = sample.buffer;
    source.playbackRate.value = 2 ** ((note - sample.note) / 12);
    if (sample.sustain) {
      source.loop = true;
      source.loopStart = sample.sustain.start;
      source.loopEnd = sample.sustain.end;
    }
  } else {
    source.type = instrument === 'flute' ? 'sine' : 'triangle';
    source.frequency.value = frequency(note);
  }
  source.connect(gain).connect(output);
  gain.gain.value = 0;
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(peak, time + attack);
  if (pluck) gain.gain.setTargetAtTime(0, time + attack, 0.25);
  source.start(time);
  const voice = { stop(at, tail = release) {
    if (!voices.has(voice)) return;
    if (gain.gain.cancelAndHoldAtTime) gain.gain.cancelAndHoldAtTime(at);
    else gain.gain.cancelScheduledValues(at);
    gain.gain.setTargetAtTime(0, at, tail / 5);
    source.stop(at + tail);
  } };
  voices.add(voice);
  source.onended = () => {
    voices.delete(voice);
    source.disconnect();
    gain.disconnect();
  };
  return voice;
}

function compile(score, solo) {
  const timeline = new Map();
  function event(tick) {
    if (!timeline.has(tick)) timeline.set(tick, { tick, notes: new Map() });
    return timeline.get(tick);
  }
  for (const tick of score.measureBoundaries) event(tick).boundary = true;
  for (const { tick, bpm } of score.tempo) event(tick).bpm = bpm;
  for (const [variant, instruments] of Object.entries(score.variants)) {
    for (const [instrument, notes] of Object.entries(instruments)) {
      if (solo && solo !== instrument) continue;
      for (const note of notes) {
        const start = event(note.tick);
        if (!start.notes.has(variant)) start.notes.set(variant, []);
        start.notes.get(variant).push({ ...note, instrument });
        event(note.tick + note.duration);
      }
    }
  }
  return [...timeline.values()].sort((a, b) => a.tick - b.tick);
}

export function createPlayer() {
  const context = new AudioContext();
  const volume = context.createGain();
  const compressor = context.createDynamicsCompressor();
  volume.connect(compressor).connect(context.destination);
  const samples = sampleBank(context);
  const voices = new Set();
  let held = [];
  let transport;
  let timer;
  let paused = false;
  let targetSpeed = 1;
  let combat = false;
  let pendingCombat = false;
  let useSamples = true;

  function startVoice(note, time) {
    const sample = useSamples ? samples.nearest(note.instrument, note.note) : undefined;
    return playVoice(context, volume, sample, note, time, voices);
  }

  function stop() {
    clearInterval(timer);
    timer = undefined;
    const now = context.currentTime;
    for (const voice of voices) voice.stop(now, 0.05);
    held = [];
    transport = undefined;
  }

  // Keep an audio-clock lookahead short enough for game events to change the next bar.
  function schedule() {
    const song = transport;
    if (!song || paused || context.state !== 'running') return;
    const now = context.currentTime;
    if (song.finished !== undefined) {
      if (now >= song.finished) stop();
      return;
    }
    song.time = Math.max(song.time, now);
    const horizon = now + 0.1;
    while (song.time < horizon) {
      const next = song.events[song.index];
      const currentSpeed = song.speed;
      const portion = song.ramp > 0 ? Math.min(song.ramp, next.tick - song.tick) : next.tick - song.tick;
      const slope = song.ramp > 0 ? (targetSpeed - currentSpeed) / song.ramp : 0;
      const rate = song.bpm * song.score.ticksPerQuarter / 60;
      const seconds = Math.abs(slope) < 1e-12 ? portion / (rate * currentSpeed)
        : Math.log1p(slope * portion / currentSpeed) / (rate * slope);
      const available = horizon - song.time;
      const distance = seconds <= available ? portion : Math.abs(slope) < 1e-12 ? available * rate * currentSpeed
        : Math.expm1(available * rate * slope) * currentSpeed / slope;
      song.time += Math.min(seconds, available);
      song.tick += distance;
      song.speed += distance * slope;
      song.ramp = Math.max(0, song.ramp - distance);
      if (seconds > available) break;
      if (song.tick < next.tick - 1e-7) continue;
      song.tick = next.tick;
      if (next.bpm) song.bpm = next.bpm;
      held = held.filter(({ voice, end }) => {
        if (end > next.tick) return true;
        voice.stop(song.time);
        return false;
      });
      if (next.tick === song.end) {
        if (!song.loop) {
          song.finished = song.time + release;
          return;
        }
        song.tick = 0;
        song.index = 0;
        continue;
      }
      if (next.boundary && song.adaptive) {
        song.variant = (combat || pendingCombat) && hasNotes(song.score, 'combat') ? 'combat' : 'normal';
        pendingCombat = false;
      }
      for (const note of next.notes.get(song.variant) ?? []) {
        held.push({ voice: startVoice(note, song.time), end: next.tick + note.duration });
      }
      song.index += 1;
    }
  }

  function armScheduler() {
    if (timer !== undefined || !transport || paused) return;
    schedule();
    if (transport) timer = setInterval(schedule, 25);
  }

  function start(score, { variant = 'normal', tick = 0, loop = true, adaptive = false, solo } = {}) {
    const hadTransport = Boolean(transport);
    stop();
    const events = compile(score, solo);
    const tracks = Object.entries(score.variants[variant] ?? {}).filter(([instrument]) => !solo || instrument === solo);
    const end = !loop && variant === 'finale'
      ? tracks.reduce((last, [, notes]) => notes.reduce((max, note) => Math.max(max, note.tick + note.duration), last), 0)
      : score.measureBoundaries.at(-1);
    if (tick >= end) return;
    const index = events.findIndex(event => event.tick >= tick);
    const bpm = score.tempo.findLast(entry => entry.tick <= tick).bpm;
    transport = { score, variant, events, end, loop, adaptive, tick, index, bpm, speed: 1, ramp: 0,
      time: context.currentTime + (hadTransport ? 0.06 : 0.025) };
    targetSpeed = 1;
    for (const [instrument, notes] of tracks) {
      for (const note of notes) {
        const end = note.tick + note.duration;
        if (note.tick < tick && end > tick) {
          held.push({ voice: startVoice({ ...note, instrument }, transport.time), end });
        }
      }
    }
    armScheduler();
  }

  return {
    unlock: () => context.resume(),
    loadSamples: () => samples.load(),
    setUseSamples(value) { useSamples = value; },
    setVolume(value) { volume.gain.setTargetAtTime(value ** 1.5, context.currentTime, 0.025); },
    setPaused(value) {
      if (value === paused) return;
      paused = value;
      if (paused) {
        clearInterval(timer);
        timer = undefined;
        void context.suspend().catch(() => {});
      } else {
        void context.resume().catch(() => {});
        armScheduler();
      }
    },
    setCombat(value) {
      if (value && !combat) pendingCombat = true;
      combat = value;
    },
    resetCombat() { combat = pendingCombat = false; },
    setSpeed(value) {
      if (!transport?.adaptive || value === targetSpeed) return;
      const boundaries = transport.score.measureBoundaries;
      const index = boundaries.findIndex(tick => tick > transport.tick);
      transport.ramp = boundaries[index] - boundaries[index - 1];
      targetSpeed = value;
    },
    position() {
      if (!transport) return null;
      const rate = transport.bpm * transport.score.ticksPerQuarter * transport.speed / 60;
      return Math.min(transport.end, Math.max(0, transport.tick - (transport.time - context.currentTime) * rate));
    },
    start, stop,
  };
}
