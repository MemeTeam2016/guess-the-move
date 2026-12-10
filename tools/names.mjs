// One name per player. The sources spell players differently ("Anand, Viswanathan",
// "Anand,V"; "Kortschnoj" / "Korchnoi"), so names are grouped by surname and first initial
// and each group gets its fullest spelling, or the full name listed below.

const ALIAS = {
  'Korchnoi,V': 'Korchnoi, Viktor',
  'Kortschnoj, Viktor': 'Korchnoi, Viktor',
  'Ding, Liren': 'Ding Liren',
  'Gukesh,D': 'Gukesh D',
  'Praggnanandhaa,R': 'Praggnanandhaa R',
  'Wei, Yi': 'Wei Yi',
  'Kobalija, Mihail': 'Kobalia, Mikhail',
  'Kobalija,M': 'Kobalia, Mikhail',
  'Kobalia,M': 'Kobalia, Mikhail',
  'Sutovskij, Emil': 'Sutovsky, Emil',
  'Ivanov,AV': 'Ivanov, Alexander',
  'Ivanov,AV USA': 'Ivanov, Alexander',
  'Volkov,S1': 'Volkov, Sergey',
  'Vachier Lagrave,M': 'Vachier-Lagrave, Maxime',
  'Janowsky, Dawid Markelowicz': 'Janowski, Dawid',
  'Jussupow, Artur': 'Yusupov, Artur',
};

// full first names for players the sources only give with an initial
const FIRST = {
  'nepomniachtchi|i': 'Ian', 'duda|j': 'Jan-Krzysztof', 'rapport|r': 'Richard', 'abasov|n': 'Nijat',
  'alekseenko|k': 'Kirill', 'dominguez|l': 'Leinier', 'vidit|s': 'Santosh Gujrathi', 'bruzon|l': 'Lazaro',
  'harikrishna|p': 'Pentala', 'sasikiran|k': 'Krishnan', 'naiditsch|a': 'Arkadij', 'inarkiev|e': 'Ernesto',
  'motylev|a': 'Alexander', 'malakhov|v': 'Vladimir', 'delchev|a': 'Aleksander', 'filippov|v': 'Valerij',
  'lputian|s': 'Smbat', 'smirnov|p': 'Pavel', 'vladimirov|e': 'Evgeny', 'lastin|a': 'Alexander',
  'baklan|v': 'Vladimir', 'kharlov|a': 'Andrei', 'felgaer|r': 'Ruben', 'ghaem maghami|e': 'Ehsan',
  'volkov|s': 'Sergey', 'lutz|c': 'Christopher', 'nataf|i': 'Igor-Alexandre', 'el taher|f': 'Fouad',
  'gurevich|m': 'Mikhail', 'iordachescu|v': 'Viorel', 'tregubov|p': 'Pavel', 'dautov|r': 'Rustem',
  'khenkin|i': 'Igor', 'minasian|a': 'Artashes', 'dizdarevic|e': 'Emir', 'vallejo pons|f': 'Francisco',
  'bareev|e': 'Evgeny', 'grischuk|a': 'Alexander', 'agrest|e': 'Evgenij', 'acs|p': 'Peter',
  'kozul|z': 'Zdenko', 'zaja|i': 'Ivan', 'moiseenko|a': 'Alexander', 'galkin|a': 'Alexander',
  'pigusov|e': 'Evgeny', 'rustemov|a': 'Alexander', 'barsov|a': 'Alexei', 'graf|a': 'Alexander',
  'maric|a': 'Alisa', 'campora|d': 'Daniel', 'vescovi|g': 'Giovanni', 'vasquez|r': 'Rodrigo',
  'villamayor|b': 'Buenaventura', 'onischuk|a': 'Alexander', 'volokitin|a': 'Andrei', 'lima|d': 'Darcy',
  'lesiege|a': 'Alexandre', 'guseinov|g': 'Gadir', 'baramidze|d': 'David', 'serper|g': 'Gregory',
  'shabalov|a': 'Alexander', 'wojtkiewicz|a': 'Aleksander', 'simutowe|a': 'Amon', 'ganguly|s': 'Surya Shekhar',
  'mohota|n': 'Nisha', 'kunte|a': 'Abhijit', 'kritz|l': 'Leonid', 'landa|k': 'Konstantin',
  'gyimesi|z': 'Zoltan', 'godena|m': 'Michele', 'kacheishvili|g': 'Giorgi', 'neverov|v': 'Valeriy',
  'nevednichy|v': 'Vladislav', 'eingorn|v': 'Viacheslav', 'paehtz|e': 'Elisabeth', 'pina|s': 'Sergio',
  'savchenko|s': 'Stanislav', 'rytshagov|m': 'Mikhail', 'garcia palermo|c': 'Carlos', 'gaprindashvili|n': 'Nona',
  'baginskaite|c': 'Camilla', 'kempinski|r': 'Robert', 'ramirez|a': 'Alejandro', 'mahjoob|m': 'Morteza',
  'paragua|m': 'Mark', 'radziewicz|i': 'Iweta', 'touzane|o': 'Olivier', 'prudnikova|s': 'Svetlana',
  'zielinska|m': 'Marta', 'stepovaia dianchenko|t': 'Tatiana', 'kiseleva|n': 'Natalia', 'jobava|b': 'Baadur',
  'hansen|s': 'Sune Berg', 'neelotpal|d': 'Das', 'firouzja|a': 'Alireza', 'alekseev|e': 'Evgeny',
};

const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

function split(raw) {
  const i = raw.indexOf(',');
  if (i < 0) return { sur: raw.trim(), first: '' };
  return { sur: raw.slice(0, i).trim(), first: raw.slice(i + 1).trim() };
}

const groups = new Map(); // key -> best display name seen
function groupKey(name) {
  const { sur, first } = split(name);
  return fold(sur) + '|' + fold(first).charAt(0);
}

function display(name) {
  const { sur, first } = split(name);
  if (!first) return sur;
  const k = groupKey(name);
  if (first.length <= 3 && FIRST[k]) return `${sur}, ${FIRST[k]}`;
  return `${sur}, ${first}`;
}

// a fuller first name wins ("Anand, Viswanathan" over "Anand,V")
function better(a, b) {
  return split(a).first.length >= split(b).first.length ? a : b;
}

export function canonicalName(raw) {
  let name = (raw || '?').replace(/\s+/g, ' ').trim();
  name = ALIAS[name] || name;
  const k = groupKey(name);
  const cand = display(name);
  const prev = groups.get(k);
  const best = prev ? better(prev, cand) : cand;
  groups.set(k, best);
  return k; // resolved to a display name at the end, see resolveName
}

export const resolveName = (k) => groups.get(k);
