// Fonts players can pick for their character's name. The first block are the fonts already used
// in the spreadsheet; any other Google Font can be typed in by name.
export const FONT_CHOICES = [
  "Alex Brush", "Bad Script", "Bellefair", "Berkshire Swash", "Beth Ellen", "Brawler", "Caveat",
  "Cherry Cream Soda", "Cinzel", "Cinzel Decorative", "Comforter Brush", "Fredericka the Great",
  "Hachi Maru Pop", "MedievalSharp", "Merriweather", "Nanum Myeongjo", "Nothing You Could Do",
  "Oswald", "Pacifico", "Permanent Marker", "Rock Salt", "Russo One", "UnifrakturMaguntia", "Workbench",
  // extras
  "Almendra", "Butcherman", "Creepster", "Dancing Script", "Eater", "Great Vibes", "Grenze Gotisch",
  "IM Fell English", "Kaushan Script", "Lobster", "Metamorphous", "Monoton", "Nosifer", "Orbitron",
  "Pirata One", "Playfair Display", "Press Start 2P", "Sacramento", "Special Elite", "Uncial Antiqua",
];

// Installed on nearly every system; never requested from Google.
export const SYSTEM_FONTS = ["Arial", "Courier New", "Georgia", "Times New Roman", "Verdana"];

export const FONT_NAME_RE = /^[A-Za-z0-9 ]{1,60}$/;

export function cleanFontName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/\s+/g, " ");
  return s && FONT_NAME_RE.test(s) ? s : null;
}

export function googleFontsHref(fonts: (string | null | undefined)[]): string | null {
  const names = [...new Set(fonts.filter((f): f is string => !!f && FONT_NAME_RE.test(f)))]
    .filter((f) => !SYSTEM_FONTS.includes(f))
    .sort();
  if (!names.length) return null;
  const families = names.map((n) => `family=${n.replace(/ /g, "+")}`).join("&");
  return `https://fonts.googleapis.com/css2?${families}&display=swap`;
}
