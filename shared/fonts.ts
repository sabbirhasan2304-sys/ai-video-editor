// Font families available to captions and graphics (bundled through @fontsource, so no internet is needed).
// Plain data: used by the editor UI, the built-in preview and the optional Remotion renderer.
export const BENGALI_FONTS = ['Hind Siliguri', 'Anek Bangla', 'Baloo Da 2', 'Noto Sans Bengali', 'Noto Serif Bengali', 'Tiro Bangla', 'Galada', 'Mina', 'Atma'] as const;
export const LATIN_FONTS = ['Inter', 'Bebas Neue', 'Anton', 'Montserrat', 'Poppins', 'Oswald', 'Fraunces', 'Permanent Marker'] as const;
export const FONTS = [...BENGALI_FONTS, ...LATIN_FONTS] as const;

/** Latin display fonts have no Bengali glyphs: fall back to a Bengali font for mixed text. */
export const fontStack = (name: string) => `'${name}', 'Hind Siliguri', 'Noto Sans Bengali', sans-serif`;
