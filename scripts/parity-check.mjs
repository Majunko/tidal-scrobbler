// Parity check: run the same corpus through the original CLI implementation and
// through the ported `@tidal/core` build, and fail on any divergence.
//
//   OLD_MATCHING=../tidal_scrobbler_cli/src/utils/matching.js npm run parity
//
// Requires `npm run build` first (it reads packages/core/dist).
const oldPath =
  process.env.OLD_MATCHING ??
  new URL('../../tidal_scrobbler_cli/src/utils/matching.js', import.meta.url).pathname;
const newPath = new URL('../packages/core/dist/index.js', import.meta.url).pathname;

const oldMod = await import(oldPath);
const newMod = await import(newPath);

const strings = [
  'Strobe',
  'Strobe (Radio Edit)',
  'Strobe [Radio Edit]',
  'Strobe Radio Edit',
  'Strobe (radio edit)',
  'Fe\u0304le\u0304s',
  'F\u00e9l\u00e9s',
  'Feles',
  'Uv\u00e4ll',
  'Uva\u200bll',
  '\uff21\uff22\uff23',
  '  A   B  ',
  'Track (Original Mix)',
  'Track [Extended Mix]',
  'K\u00f6lsch, Tiga',
  'Tiga & K\u00f6lsch',
  '\u00d8\u0142\u0111\u0127\u0131',
  '',
  '(untitled)',
  'X (Album Version)',
  'a\ufeffb\u2060c',
];

const unary = [
  'stripInvisible',
  'removeDiacritics',
  'normalize',
  'titleNormalize',
  'normalizeTitleKey',
];

let checks = 0;
let mismatches = 0;

const report = (label, oldValue, newValue) => {
  checks++;
  if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
    mismatches++;
    console.log(
      `MISMATCH ${label}\n  old: ${JSON.stringify(oldValue)}\n  new: ${JSON.stringify(newValue)}`,
    );
  }
};

for (const fn of unary) {
  for (const s of strings) report(`${fn}(${JSON.stringify(s)})`, oldMod[fn](s), newMod[fn](s));
}

for (const s of strings) {
  report(
    `normalizeArtistSet(${JSON.stringify(s)})`,
    [...oldMod.normalizeArtistSet(s)].sort(),
    [...newMod.normalizeArtistSet(s)].sort(),
  );
}

const artistPairs = [
  ['A, B', 'B & A'],
  ['K\u00f6lsch', 'K\u00f6lsch, Tiga'],
  ['A', 'B'],
  ['', 'A'],
];
for (const [a, b] of artistPairs) {
  report(
    `isArtistSetMatch(${a},${b})`,
    oldMod.isArtistSetMatch(oldMod.normalizeArtistSet(a), oldMod.normalizeArtistSet(b)),
    newMod.isArtistSetMatch(newMod.normalizeArtistSet(a), newMod.normalizeArtistSet(b)),
  );
}

const dbSongs = [
  { name: 'Strobe', artist: 'deadmau5' },
  { name: 'Strobe (Radio Edit)', artist: 'deadmau5' },
  { name: 'Fe\u0304le\u0304s', artist: 'Uv\u00e4ll' },
  { name: 'Grey', artist: 'K\u00f6lsch' },
  { name: 'Nightdrive (Original Mix)', artist: 'X' },
  { name: 'Innerbloom Extended Mix', artist: 'RUFUS DU SOL' },
  { name: 'Adagio for Strings', artist: 'Ti\u00ebsto' },
];
const tidalSongs = [
  { name: 'Strobe', artist: 'deadmau5', id: 1 },
  { name: 'Strobe [Radio Edit]', artist: 'deadmau5', id: 2 },
  { name: 'Feles', artist: 'Uvall', id: 3 },
  { name: 'Grey', artist: 'K\u00f6lsch, Tiga', id: 4 },
  { name: 'Nightdrive [Original Mix]', artist: 'X', id: 5 },
  { name: 'Nightdrive (Extended Mix)', artist: 'X', id: 6 },
  { name: 'Innerbloom Extende Mix', artist: 'RUFUS DU SOL', id: 7 },
  { name: 'Strobe', artist: 'Someone Else', id: 8 },
  { name: 'Unrelated', artist: 'Nobody', id: 9 },
  { name: 'Innerbloom', artist: 'R\u00dcF\u00dcS DU SOL', id: 10 },
];

report(
  'compareSongsAlreadyListened',
  oldMod.compareSongsAlreadyListened(tidalSongs, dbSongs),
  newMod.compareSongsAlreadyListened(tidalSongs, dbSongs),
);
report(
  'findDuplicateTracks',
  oldMod.findDuplicateTracks(tidalSongs),
  newMod.findDuplicateTracks(tidalSongs),
);

console.log(`${checks} comparisons, ${mismatches} mismatches`);
process.exit(mismatches === 0 ? 0 : 1);
