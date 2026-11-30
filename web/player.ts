import type {PlayerRef} from '@remotion/player';
import {get, set} from './store';

let ref: PlayerRef | null = null;
export const setPlayer = (r: PlayerRef | null) => (ref = r);
export const player = () => ref;

export function seek(t: number) {
  const p = get().project;
  if (!p) return;
  const time = Math.max(0, t);
  set({time});
  ref?.seekTo(Math.round(time * p.fps));
}
export function togglePlay() {
  if (!ref) return;
  if (ref.isPlaying()) ref.pause();
  else ref.play();
}
export function step(frames: number) {
  const p = get().project;
  if (p) seek(get().time + frames / p.fps);
}
