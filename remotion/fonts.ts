// Fonts bundled locally (no internet needed at render time).
// Bengali
import '@fontsource/hind-siliguri/400.css';
import '@fontsource/hind-siliguri/600.css';
import '@fontsource/hind-siliguri/700.css';
import '@fontsource/anek-bangla/400.css';
import '@fontsource/anek-bangla/700.css';
import '@fontsource/baloo-da-2/400.css';
import '@fontsource/baloo-da-2/700.css';
import '@fontsource/noto-sans-bengali/400.css';
import '@fontsource/noto-sans-bengali/700.css';
import '@fontsource/noto-serif-bengali/700.css';
import '@fontsource/tiro-bangla/400.css';
import '@fontsource/galada/400.css';
import '@fontsource/mina/700.css';
import '@fontsource/atma/700.css';
// Latin display
import '@fontsource/inter/400.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/900.css';
import '@fontsource/bebas-neue/400.css';
import '@fontsource/anton/400.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/900.css';
import '@fontsource/poppins/700.css';
import '@fontsource/poppins/900.css';
import '@fontsource/oswald/700.css';
import '@fontsource/fraunces/900.css';
import '@fontsource/permanent-marker/400.css';
import {continueRender, delayRender} from 'remotion';

export const BENGALI_FONTS = ['Hind Siliguri', 'Anek Bangla', 'Baloo Da 2', 'Noto Sans Bengali', 'Noto Serif Bengali', 'Tiro Bangla', 'Galada', 'Mina', 'Atma'] as const;
export const LATIN_FONTS = ['Inter', 'Bebas Neue', 'Anton', 'Montserrat', 'Poppins', 'Oswald', 'Fraunces', 'Permanent Marker'] as const;
export const FONTS = [...BENGALI_FONTS, ...LATIN_FONTS] as const;

/** Latin display fonts have no Bengali glyphs: fall back to a Bengali font for mixed text. */
export const fontStack = (name: string) => `'${name}', 'Hind Siliguri', 'Noto Sans Bengali', sans-serif`;

let loaded = false;
/** Make Remotion wait until the fonts are really loaded before capturing frames. */
export function loadFonts() {
  if (loaded || typeof document === 'undefined') return;
  loaded = true;
  const handle = delayRender('Loading fonts');
  const sample = 'বাংলা Abc';
  Promise.all(FONTS.flatMap((f) => ['400', '700', '900'].map((w) => document.fonts.load(`${w} 40px "${f}"`, sample))))
    .catch((e) => console.warn('font load failed', e))
    .finally(() => continueRender(handle));
}
