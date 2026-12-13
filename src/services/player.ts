import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio';
import * as Speech from 'expo-speech';
import { create } from 'zustand';
import { useListening, type Track } from '../store/listening';
import { usePrefs } from '../store/prefs';
import { localFileFor } from './downloads';
import { aiVoiceUrl } from './voice';

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';
export type SleepTimer = { kind: 'off' } | { kind: 'at'; at: number } | { kind: 'end' };

type PlayerState = {
  queue: Track[];
  index: number;
  title: string;
  status: PlayerStatus;
  position: number;
  duration: number;
  rate: number;
  sleep: SleepTimer;
  error: string | null;
};

export const usePlayer = create<PlayerState>(() => ({
  queue: [],
  index: 0,
  title: '',
  status: 'idle',
  position: 0,
  duration: 0,
  rate: 1,
  sleep: { kind: 'off' },
  error: null,
}));

let player: AudioPlayer | null = null;
let modeReady = false;
let sleepTimer: ReturnType<typeof setTimeout> | null = null;
let lastSavedAt = 0;
let speechToken = 0;
const AI_VOICE_LABEL = 'AI voice · ElevenLabs';

async function ensureMode() {
  if (modeReady) return;
  await setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: 'doNotMix',
  });
  modeReady = true;
}

function getPlayer(): AudioPlayer {
  if (player) return player;
  player = createAudioPlayer(null, { updateInterval: 500 });
  player.addListener('playbackStatusUpdate', onStatus);
  return player;
}

function current(): Track | undefined {
  const { queue, index } = usePlayer.getState();
  return queue[index];
}

function onStatus(s: AudioStatus) {
  const track = current();
  if (!track || track.kind === 'speech') return;
  const patch: Partial<PlayerState> = { position: s.currentTime, duration: s.duration || usePlayer.getState().duration };
  if (s.isLoaded) {
    if (s.playing) patch.status = 'playing';
    else if (usePlayer.getState().status === 'loading' && !s.isBuffering) patch.status = 'paused';
  }
  usePlayer.setState(patch);
  const now = Date.now();
  if (now - lastSavedAt > 5000 && s.currentTime > 5) {
    lastSavedAt = now;
    useListening.getState().savePosition(track.id, s.currentTime);
  }
  if (s.didJustFinish) {
    useListening.getState().savePosition(track.id, 0);
    onTrackEnded();
  }
}

function onTrackEnded() {
  const { sleep, index, queue } = usePlayer.getState();
  if (sleep.kind === 'end') {
    usePlayer.setState({ status: 'paused', sleep: { kind: 'off' } });
    return;
  }
  if (usePrefs.getState().autoAdvance && index < queue.length - 1) {
    void loadIndex(index + 1, true);
  } else {
    usePlayer.setState({ status: 'paused', position: 0 });
  }
}

async function loadIndex(index: number, autoplay: boolean) {
  const { queue } = usePlayer.getState();
  const track = queue[index];
  if (!track) return;
  stopSpeech();
  usePlayer.setState({ index, status: 'loading', position: 0, duration: 0, error: null });
  useListening.getState().remember(track);
  useListening.getState().saveQueue({ tracks: queue, index, title: usePlayer.getState().title });

  if (track.kind === 'speech') {
    player?.pause();
    // Prefer the natural server voice when signed in and available; keep the
    // device voice as the always-working fallback.
    if (autoplay && track.speech && usePrefs.getState().aiVoice) {
      const url = await aiVoiceUrl(track.speech.text, track.speech.language);
      if (usePlayer.getState().queue[index]?.id !== track.id || usePlayer.getState().index !== index) return;
      if (url) {
        const upgraded: Track = { ...track, kind: 'narration', url, subtitle: AI_VOICE_LABEL };
        const q = [...usePlayer.getState().queue];
        q[index] = upgraded;
        usePlayer.setState({ queue: q });
        await loadIndex(index, true);
        return;
      }
    }
    if (autoplay) speak(track);
    else usePlayer.setState({ status: 'paused' });
    return;
  }

  try {
    await ensureMode();
    const p = getPlayer();
    const local = track.url ? localFileFor(track.url) : null;
    const uri = local ?? track.url;
    if (!uri) throw new Error('missing source');
    p.replace({ uri });
    p.setPlaybackRate(usePlayer.getState().rate);
    p.setActiveForLockScreen(
      true,
      { title: track.title, artist: 'Gitazen', albumTitle: track.subtitle },
      { showSeekBackward: true, showSeekForward: true },
    );
    const resume = useListening.getState().positions[track.id];
    if (resume && resume > 5 && track.kind === 'narration') await p.seekTo(resume);
    if (autoplay) p.play();
    else usePlayer.setState({ status: 'paused' });
  } catch (e) {
    usePlayer.setState({ status: 'error', error: e instanceof Error ? e.message : 'playback failed' });
  }
}

function speak(track: Track) {
  if (!track.speech) return;
  const token = ++speechToken;
  usePlayer.setState({ status: 'playing', position: 0, duration: 0 });
  Speech.speak(track.speech.text, {
    language: track.speech.language,
    rate: usePlayer.getState().rate,
    onDone: () => {
      if (token === speechToken) onTrackEnded();
    },
    onStopped: () => {
      if (token === speechToken) usePlayer.setState({ status: 'paused' });
    },
    onError: () => {
      if (token === speechToken) usePlayer.setState({ status: 'error', error: 'voice unavailable' });
    },
  });
}

function stopSpeech() {
  speechToken += 1;
  void Speech.stop();
}

export const playback = {
  /** Replaces the queue and starts playing at `start`. */
  async playQueue(tracks: Track[], start = 0, title = '') {
    usePlayer.setState({ queue: tracks, title, rate: usePrefs.getState().audioRate });
    await loadIndex(start, true);
  },

  async resumeLast() {
    const last = useListening.getState().lastQueue;
    if (!last) return;
    usePlayer.setState({ queue: last.tracks, title: last.title, rate: usePrefs.getState().audioRate });
    await loadIndex(last.index, true);
  },

  toggle() {
    const { status } = usePlayer.getState();
    if (status === 'playing') this.pause();
    else this.play();
  },

  play() {
    const track = current();
    if (!track) return;
    if (track.kind === 'speech') {
      speak(track);
      return;
    }
    if (usePlayer.getState().status === 'error') {
      void loadIndex(usePlayer.getState().index, true);
      return;
    }
    getPlayer().play();
    usePlayer.setState({ status: 'playing' });
  },

  pause() {
    const track = current();
    if (track?.kind === 'speech') stopSpeech();
    else player?.pause();
    if (track && track.kind !== 'speech') useListening.getState().savePosition(track.id, usePlayer.getState().position);
    usePlayer.setState({ status: 'paused' });
  },

  async seekBy(seconds: number) {
    if (!player || current()?.kind === 'speech') return;
    const { position, duration } = usePlayer.getState();
    const to = Math.max(0, Math.min(duration || position + seconds, position + seconds));
    await player.seekTo(to);
  },

  async seekTo(seconds: number) {
    if (!player || current()?.kind === 'speech') return;
    await player.seekTo(Math.max(0, seconds));
  },

  next() {
    const { index, queue } = usePlayer.getState();
    if (index < queue.length - 1) void loadIndex(index + 1, true);
  },

  previous() {
    const { index, position } = usePlayer.getState();
    if (position > 4 && player && current()?.kind !== 'speech') {
      void player.seekTo(0);
      return;
    }
    if (index > 0) void loadIndex(index - 1, true);
  },

  jumpTo(index: number) {
    void loadIndex(index, true);
  },

  setRate(rate: number) {
    usePlayer.setState({ rate });
    usePrefs.getState().set({ audioRate: rate });
    if (player) player.setPlaybackRate(rate);
  },

  setSleep(minutes: number | 'end' | null) {
    if (sleepTimer) clearTimeout(sleepTimer);
    sleepTimer = null;
    if (minutes === null) {
      usePlayer.setState({ sleep: { kind: 'off' } });
      return;
    }
    if (minutes === 'end') {
      usePlayer.setState({ sleep: { kind: 'end' } });
      return;
    }
    const at = Date.now() + minutes * 60_000;
    usePlayer.setState({ sleep: { kind: 'at', at } });
    sleepTimer = setTimeout(() => {
      playback.pause();
      usePlayer.setState({ sleep: { kind: 'off' } });
    }, minutes * 60_000);
  },

  stop() {
    stopSpeech();
    if (player) {
      player.pause();
      player.clearLockScreenControls();
    }
    usePlayer.setState({ queue: [], index: 0, status: 'idle', position: 0, duration: 0, title: '' });
  },
};
