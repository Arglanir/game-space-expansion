import { createPlayer } from '../assets/music/player.js';
import { hasNotes, loadScore } from '../assets/music/score.js';

export function gameMusic() {
  let player;
  let loading;
  let mode;
  let revision = 0;
  let playingRevision;
  let volume = 0;
  let hidden = true;
  let fight = false;
  let fleets = 0;

  function update(combat, movingFleets) {
    fight = combat;
    fleets = movingFleets;
    if (mode !== 'playing') return;
    player?.setCombat(fight);
    player?.setSpeed(1 + Math.min(fleets, 4) * 0.05);
  }

  async function sync() {
    if (!mode || !volume || hidden) {
      player?.setPaused(true);
      return;
    }
    try {
      player ??= createPlayer();
      player.setVolume(volume);
      player.setPaused(false);
      const unlocked = player.unlock();
      loading ??= Promise.all([loadScore(), player.loadSamples()]).then(([score]) => score)
        .catch(() => { loading = undefined; });
      const [score] = await Promise.all([loading, unlocked]);
      if (!score || !volume || hidden || playingRevision === revision) return;
      playingRevision = revision;
      if (mode === 'finale') {
        if (hasNotes(score, 'finale')) player.start(score, { variant: 'finale', loop: false });
        else player.stop();
      } else {
        player.start(score, { adaptive: true });
        update(fight, fleets);
      }
    } catch { /* Audio output is optional; browsers may deny it. */ }
  }

  function setMode(value) {
    mode = value;
    revision += 1;
    player?.resetCombat();
  }

  return {
    update,
    setVolume(value) {
      volume = value;
      player?.setVolume(volume);
      void sync();
    },
    setHidden(value) {
      hidden = value;
      void sync();
    },
    start({ reset = false, ended = false } = {}) {
      if (reset || !mode) setMode(ended ? 'finale' : 'playing');
      void sync();
    },
    end() {
      if (mode === 'finale') return;
      setMode('finale');
      void sync();
    },
  };
}
