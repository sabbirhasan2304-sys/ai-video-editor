import type {Project} from './types';

export interface Preset {
  label: string;
  description: string;
  apply: (p: Project) => void;
}

/** Style presets: one click sets format, captions, grade and pacing defaults. */
export const PRESETS: Record<string, Preset> = {
  lecture: {
    label: 'Lecture 16:9',
    description: 'Course lecture: 1920×1080, calm captions at the bottom, natural grade.',
    apply(p) {
      p.width = 1920;
      p.height = 1080;
      Object.assign(p.captionStyle, {enabled: true, size: 50, y: 0.88, background: 'rgba(0,0,0,0.55)', highlight: '#ffd400', animation: 'fade', uppercase: false, maxWidth: 0.8, stroke: 0});
      Object.assign(p.color, {contrast: 1.05, saturation: 1.05, vignette: 0.15});
      for (const s of p.segments) {
        s.focusX = 0.5;
        s.focusY = 0.5;
      }
    },
  },
  reel: {
    label: 'Reel 9:16 energetic',
    description: 'Shorts/Reels: 1080×1920, big pop captions in the centre, punchy grade.',
    apply(p) {
      p.width = 1080;
      p.height = 1920;
      Object.assign(p.captionStyle, {enabled: true, size: 78, y: 0.68, background: '', stroke: 6, highlight: '#ffd400', animation: 'pop', maxWidth: 0.86});
      Object.assign(p.color, {contrast: 1.15, saturation: 1.2, vignette: 0.25});
    },
  },
  square: {
    label: 'Feed 1:1',
    description: 'Square feed post 1080×1080 with mid-size captions.',
    apply(p) {
      p.width = 1080;
      p.height = 1080;
      Object.assign(p.captionStyle, {enabled: true, size: 60, y: 0.82, background: 'rgba(0,0,0,0.6)', animation: 'pop'});
    },
  },
  ad: {
    label: 'Ad 4:5 bold',
    description: 'Ads: 1080×1350, bold captions, high contrast, warm grade.',
    apply(p) {
      p.width = 1080;
      p.height = 1350;
      Object.assign(p.captionStyle, {enabled: true, size: 70, y: 0.75, background: '', stroke: 6, highlight: p.brand.secondary, animation: 'pop', uppercase: false});
      Object.assign(p.color, {contrast: 1.2, saturation: 1.15, temperature: 0.15, vignette: 0.3});
    },
  },
  cinematic: {
    label: 'Cinematic look',
    description: 'Teal shadows / warm highlights, softer contrast. Grade only.',
    apply(p) {
      Object.assign(p.color, {contrast: 1.1, saturation: 0.9, temperature: 0.1, lift: {r: -0.02, g: 0.01, b: 0.04}, gain: {r: 1.06, g: 1.0, b: 0.94}, vignette: 0.35});
    },
  },
  // ---- added 2026-11-21: one-click looks for TechBorno / DiplomaCareer work (format + captions + grade)
  boardClass: {
    label: 'Board class 16:9',
    description: 'Teacher at a digital board: 1920×1080, calm full-width caption bar at the bottom, clean neutral grade so the board stays readable.',
    apply(p) {
      p.width = 1920;
      p.height = 1080;
      Object.assign(p.captionStyle, {enabled: true, preset: 'lectureBar', size: 48, weight: 600, y: 0.92, maxWidth: 0.9, background: 'rgba(8,10,14,0.72)', color: '#ffffff', highlight: '#ffd400', stroke: 0, uppercase: false, animation: 'fade'});
      Object.assign(p.color, {exposure: 0.05, contrast: 1.04, saturation: 1.0, temperature: 0, vignette: 0});
    },
  },
  podcastReel: {
    label: 'Podcast reel 9:16',
    description: 'Talking-head clip: 1080×1920, bouncing word captions in the lower third, warm skin-friendly grade.',
    apply(p) {
      p.width = 1080;
      p.height = 1920;
      Object.assign(p.captionStyle, {enabled: true, preset: 'bounce', size: 74, weight: 900, y: 0.7, maxWidth: 0.86, background: '', color: '#ffffff', highlight: '#ffd400', stroke: 5, animation: 'pop'});
      Object.assign(p.color, {contrast: 1.1, saturation: 1.1, temperature: 0.08, vignette: 0.2});
    },
  },
  bdAgency: {
    label: 'BD agency (style G) 9:16',
    description: 'Loud promo reel: 1080×1920, sticker-tag captions, punchy saturated grade, strong vignette.',
    apply(p) {
      p.width = 1080;
      p.height = 1920;
      Object.assign(p.captionStyle, {enabled: true, preset: 'tag', size: 70, weight: 900, y: 0.66, maxWidth: 0.9, background: '', color: '#ffffff', highlight: '#c6f432', stroke: 0, animation: 'pop'});
      Object.assign(p.color, {contrast: 1.22, saturation: 1.3, temperature: 0.05, vignette: 0.35});
    },
  },
  explainer: {
    label: 'Explainer 16:9 clean',
    description: 'Skill-course or screen lesson: 1920×1080, underline-sweep captions, neutral bright grade.',
    apply(p) {
      p.width = 1920;
      p.height = 1080;
      Object.assign(p.captionStyle, {enabled: true, preset: 'underline', size: 52, weight: 700, y: 0.86, maxWidth: 0.8, background: '', color: '#ffffff', highlight: '#22d3ee', stroke: 3, animation: 'fade'});
      Object.assign(p.color, {exposure: 0.08, contrast: 1.06, saturation: 1.05, vignette: 0.08});
    },
  },
  neonNight: {
    label: 'Neon night 9:16',
    description: 'Tech / AI topic reel: 1080×1920, neon-glow captions, cool high-contrast grade.',
    apply(p) {
      p.width = 1080;
      p.height = 1920;
      Object.assign(p.captionStyle, {enabled: true, preset: 'neon', size: 72, weight: 900, y: 0.68, maxWidth: 0.86, background: '', color: '#e8f7ff', highlight: '#22d3ee', stroke: 0, animation: 'pop'});
      Object.assign(p.color, {contrast: 1.2, saturation: 1.1, temperature: -0.15, tint: 0.05, vignette: 0.4});
    },
  },
  retro: {
    label: 'Retro warm',
    description: 'Faded warm film look with loud two-colour captions. Keeps the current format.',
    apply(p) {
      Object.assign(p.captionStyle, {enabled: true, preset: 'duo', size: 72, weight: 900, color: '#fff4e0', highlight: '#ff9f43', stroke: 6, animation: 'pop'});
      Object.assign(p.color, {contrast: 0.92, saturation: 0.82, temperature: 0.22, lift: {r: 0.04, g: 0.03, b: 0.0}, gain: {r: 1.04, g: 1.0, b: 0.92}, vignette: 0.3});
    },
  },
  premium: {
    label: 'Premium ad 4:5',
    description: 'Calm premium ad: 1080×1350, frosted-glass captions, soft contrast, gentle warmth.',
    apply(p) {
      p.width = 1080;
      p.height = 1350;
      Object.assign(p.captionStyle, {enabled: true, preset: 'glass', size: 60, weight: 700, y: 0.8, maxWidth: 0.84, background: '', color: '#ffffff', highlight: '#ffd400', stroke: 0, animation: 'fade'});
      Object.assign(p.color, {contrast: 1.04, saturation: 1.04, temperature: 0.06, vignette: 0.18});
    },
  },
  storyReveal: {
    label: 'Story reveal 9:16',
    description: 'Storytelling reel: 1080×1920, words fade up as they are spoken, soft cinematic grade.',
    apply(p) {
      p.width = 1080;
      p.height = 1920;
      Object.assign(p.captionStyle, {enabled: true, preset: 'reveal', size: 66, weight: 800, y: 0.72, maxWidth: 0.84, background: '', color: '#ffffff', highlight: '#ffd400', stroke: 3, animation: 'none'});
      Object.assign(p.color, {contrast: 1.06, saturation: 0.95, temperature: 0.05, lift: {r: -0.01, g: 0.0, b: 0.03}, vignette: 0.3});
    },
  },
  youtube: {
    label: 'YouTube 16:9 bold',
    description: 'YouTube video: 1920×1080, bold outlined captions near the bottom, lively grade.',
    apply(p) {
      p.width = 1920;
      p.height = 1080;
      Object.assign(p.captionStyle, {enabled: true, preset: 'outline', size: 58, weight: 900, y: 0.86, maxWidth: 0.82, background: '', color: '#ffffff', highlight: '#ffd400', stroke: 6, animation: 'pop'});
      Object.assign(p.color, {contrast: 1.12, saturation: 1.15, vignette: 0.15});
    },
  },
  focusReel: {
    label: 'Focus word 9:16',
    description: 'Motivational / quote reel: 1080×1920, only the spoken word is sharp, moody grade.',
    apply(p) {
      p.width = 1080;
      p.height = 1920;
      Object.assign(p.captionStyle, {enabled: true, preset: 'focus', size: 76, weight: 900, y: 0.6, maxWidth: 0.86, background: '', color: '#ffffff', highlight: '#ffffff', stroke: 0, animation: 'none'});
      Object.assign(p.color, {contrast: 1.15, saturation: 0.85, temperature: -0.05, vignette: 0.45});
    },
  },
};
