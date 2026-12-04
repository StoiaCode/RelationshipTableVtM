// Fonts players pick from for their character's name, grouped by mood. Includes every font the
// spreadsheet used. Any other Google Font can still be entered by name in the picker.
export const FONT_GROUPS: { label: string; fonts: string[] }[] = [
  {
    label: "Gothic & old",
    fonts: [
      "UnifrakturMaguntia", "Jacquard 24", "Texturina", "Grenze Gotisch", "Pirata One", "New Rocker", "Germania One",
      "MedievalSharp", "Almendra", "Uncial Antiqua", "IM Fell English", "Metamorphous", "Eagle Lake",
      "Cinzel", "Cinzel Decorative", "Fredericka the Great", "Berkshire Swash", "Bellefair",
    ],
  },
  {
    label: "Elegant script",
    fonts: [
      "Alex Brush", "Great Vibes", "Pinyon Script", "Parisienne", "Allura", "Tangerine", "Italianno",
      "Monsieur La Doulaise", "Sacramento", "Comforter Brush", "Beth Ellen", "Dancing Script", "Kaushan Script",
      "Pacifico", "Lobster",
    ],
  },
  {
    label: "Handwritten",
    fonts: [
      "Caveat", "Bad Script", "Nothing You Could Do", "Homemade Apple", "La Belle Aurore", "Cedarville Cursive",
      "Reenie Beanie", "Shadows Into Light", "Indie Flower", "Rock Salt", "Permanent Marker", "Hachi Maru Pop",
    ],
  },
  {
    label: "Horror",
    fonts: ["Creepster", "Nosifer", "Eater", "Butcherman", "Metal Mania", "Rubik Wet Paint", "Rubik Glitch", "Special Elite", "Henny Penny"],
  },
  {
    label: "Bold & display",
    fonts: [
      "Oswald", "Bebas Neue", "Anton", "Russo One", "Black Ops One", "Bungee", "Abril Fatface", "Righteous",
      "Cherry Cream Soda", "Monoton", "Workbench",
    ],
  },
  {
    label: "Classic",
    fonts: [
      "Playfair Display", "Cormorant Garamond", "EB Garamond", "Libre Baskerville", "Merriweather", "Lora",
      "Spectral", "Nanum Myeongjo", "Brawler", "Georgia", "Times New Roman",
    ],
  },
  {
    label: "Modern & tech",
    fonts: [
      "Montserrat", "Raleway", "Josefin Sans", "Orbitron", "Audiowide", "Press Start 2P", "VT323",
      "Share Tech Mono", "Arial", "Verdana", "Courier New",
    ],
  },
];

export const FONT_CHOICES = FONT_GROUPS.flatMap((g) => g.fonts);

/**
 * Scripts that "fancy text" names borrow letters from (Ꮩᥲᥣꫀᥒtเᥒᥲ) and that many systems have no font for.
 * Always requested; Google splits them by character range, so a browser only downloads one when a name
 * on the page uses those letters. Used as fallbacks via the --script-fallback CSS variable.
 */
export const SCRIPT_FALLBACK_FONTS = [
  "Noto Sans Tai Le",
  "Noto Sans Tai Viet",
  "Noto Sans Thai",
  "Noto Sans Cherokee",
  "Noto Sans Lepcha",
  "Noto Sans Canadian Aboriginal",
];

// Installed on nearly every system; never requested from Google.
export const SYSTEM_FONTS = ["Arial", "Courier New", "Georgia", "Times New Roman", "Verdana"];

export const FONT_NAME_RE = /^[A-Za-z0-9 ]{1,60}$/;

// Google's spelling of every font we know, keyed by lower case. Google rejects a whole stylesheet
// request (HTTP 400) when one family is spelled with the wrong capitals, e.g. "Im Fell English".
const KNOWN = new Map([...FONT_CHOICES, ...SCRIPT_FALLBACK_FONTS].map((f) => [f.toLowerCase(), f]));

/** The exact spelling Google expects, if we know the font; otherwise the name as given. */
export function canonicalFont(name: string): string {
  return KNOWN.get(name.toLowerCase()) ?? name;
}

export function cleanFontName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/\s+/g, " ");
  return s && FONT_NAME_RE.test(s) ? canonicalFont(s) : null;
}

function cssUrl(names: string[], text?: string): string {
  const families = names.map((n) => `family=${n.replace(/ /g, "+")}`).join("&");
  const only = text ? `&text=${encodeURIComponent([...new Set(text)].sort().join(""))}` : "";
  return `https://fonts.googleapis.com/css2?${families}${only}&display=swap`;
}

/**
 * Stylesheet URLs for these fonts. Known fonts share one request; every unknown name gets its own,
 * because a single misspelt family makes Google refuse the entire request and no font would load.
 * `text` limits the download to those letters (used for the picker's previews).
 */
export function googleFontsHrefs(fonts: (string | null | undefined)[], text?: string): string[] {
  const names = [...new Set(fonts.filter((f): f is string => !!f && FONT_NAME_RE.test(f)).map(canonicalFont))]
    .filter((f) => !SYSTEM_FONTS.includes(f))
    .sort();
  const known = names.filter((n) => KNOWN.has(n.toLowerCase()));
  const unknown = names.filter((n) => !KNOWN.has(n.toLowerCase()));
  return [...(known.length ? [cssUrl(known, text)] : []), ...unknown.map((n) => cssUrl([n], text))];
}
