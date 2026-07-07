const TIERS = [
  { min: 0, key: "unsecured", label: "Unsecured", color: "#ff6b6b" },
  { min: 26, key: "simple", label: "Simple", color: "#ff9f52" },
  { min: 40, key: "medium", label: "Medium", color: "#f5d547" },
  { min: 55, key: "secured", label: "Secured", color: "#9be564" },
  { min: 70, key: "easily-very-secured", label: "Easily Very Secured", color: "#52e8b0" },
  { min: 85, key: "very-secured", label: "Very Secured", color: "#52c8e8" },
];

const GUESSES_PER_SECOND = 1e10; // rough "fast offline attack" assumption, for a fun estimate
const YEAR = 365.25 * 24 * 3600;

// well-known weak passwords/bases — always floor these to Unsecured regardless of length
const COMMON_PASSWORDS = [
  "password", "123456", "12345678", "123456789", "qwerty", "letmein", "111111",
  "123123", "abc123", "iloveyou", "admin", "welcome", "monkey", "dragon",
  "football", "passw0rd", "trustno1", "000000", "qwertyuiop", "asdfghjkl",
  "zxcvbnm", "password1", "login", "master", "hello", "freedom", "whatever"
];

// common English dictionary words used in guessable passwords —
// if one of these appears in the password, it contributes far less
// entropy than its letter count would suggest (dictionary attacks try
// these directly, they don't need to be brute-forced character by character)
const DICTIONARY_WORDS = [
  "elephant","tiger","lion","monkey","dragon","dolphin","panda","giraffe","penguin","rabbit",
  "wolf","eagle","falcon","shark","whale","zebra","cheetah","jaguar","panther","cobra",
  "python","gecko","koala","otter","badger","beaver","moose","bison","buffalo","camel",
  "leopard","hippo","rhino","kangaroo","octopus","spider","scorpion","phoenix","unicorn","mermaid",
  "sunshine","rainbow","thunder","lightning","mountain","ocean","river","forest","desert","volcano",
  "hurricane","tornado","blizzard","avalanche","waterfall","meadow","valley","canyon","glacier","tsunami",
  "computer","keyboard","telephone","butterfly","chocolate","sandwich","birthday","christmas","vacation",
  "wonderful","beautiful","adventure","treasure","princess","warrior","samurai","ninja","wizard",
  "pirate","cowboy","superman","batman","spiderman","ironman","gladiator","soldier","captain",
  "football","baseball","basketball","volleyball","badminton","wrestling","swimming","running",
  "cycling","hockey","cricket","rugby","tennis","soccer","gymnast","marathon",
  "michael","jennifer","jessica","ashley","matthew","joshua","andrew","daniel","william","jonathan",
  "alexander","nicholas","christopher","elizabeth","samantha","brandon","tyler","jacob","ryan","kevin",
  "jordan","hunter","shadow","killer","angel","charlie","summer","winter","autumn","spring",
  "starwars","harrypotter","pokemon","minecraft","fortnite","gaming","player","dancing","singing",
  "flower","garden","apple","orange","banana","cherry","grape","peach","lemon","melon",
  "guitar","piano","violin","trumpet","drummer","music","concert","festival","holiday","weekend"
];

function poolSizeFor(pw) {
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/[0-9]/.test(pw)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(pw)) pool += 32;
  return pool || 1;
}

// find the longest dictionary word that appears anywhere in the password
function findDictionaryMatch(lowerPw) {
  let best = null;
  for (const word of DICTIONARY_WORDS) {
    if (lowerPw.includes(word) && (!best || word.length > best.length)) best = word;
  }
  return best;
}

// collapse consecutive repeated characters down to one instance ("aaaaaa" -> "a")
function collapseRuns(str) {
  let out = str[0] || "";
  for (let i = 1; i < str.length; i++) {
    if (str[i] !== str[i - 1]) out += str[i];
  }
  return out;
}

// collapse long ascending/descending sequences ("abcdefgh", "87654321") to 2 representative chars
function collapseSequences(str) {
  let out = "";
  let i = 0;
  while (i < str.length) {
    let runEnd = i;
    let direction = 0;
    while (runEnd + 1 < str.length) {
      const diff = str.charCodeAt(runEnd + 1) - str.charCodeAt(runEnd);
      if (diff === 1 && (direction === 0 || direction === 1)) { direction = 1; runEnd++; }
      else if (diff === -1 && (direction === 0 || direction === -1)) { direction = -1; runEnd++; }
      else break;
    }
    const runLength = runEnd - i + 1;
    if (runLength >= 4) {
      out += str.slice(i, i + 2); // keep just 2 chars of a long predictable run
    } else {
      out += str.slice(i, runEnd + 1);
    }
    i = runEnd + 1;
  }
  return out;
}

// detect whether the whole string is just a short unit repeated ("abcabcabc" -> "abc")
function repeatingUnit(str) {
  const n = str.length;
  for (let unitLen = 1; unitLen <= Math.floor(n / 2); unitLen++) {
    if (n % unitLen !== 0) continue;
    const unit = str.slice(0, unitLen);
    if (unit.repeat(n / unitLen) === str) return unit;
  }
  return null;
}

function isCommonPassword(pw) {
  const stripped = pw.toLowerCase().replace(/[0-9!@#$%^&*]+$/g, ""); // ignore trailing digits/symbols
  return COMMON_PASSWORDS.includes(pw.toLowerCase()) || (stripped.length >= 4 && COMMON_PASSWORDS.includes(stripped));
}

function effectiveLength(pw) {
  const unit = repeatingUnit(pw);
  const base = unit && unit.length < pw.length ? unit : pw;
  return collapseSequences(collapseRuns(base)).length;
}

function bitsFor(pw) {
  if (!pw.length) return 0;
  if (isCommonPassword(pw)) return 1; // force straight to "Unsecured"

  const lower = pw.toLowerCase();
  const match = findDictionaryMatch(lower);
  if (match) {
    const idx = lower.indexOf(match);
    const remainder = pw.slice(0, idx) + pw.slice(idx + match.length);
    // a dictionary word only costs an attacker "which word in the list" (tiny),
    // plus a few bits for capitalization guesses — the rest of the password
    // (anything typed around the word) is still scored at full strength
    const wordBits = Math.log2(DICTIONARY_WORDS.length) + 3;
    const remainderBits = remainder ? effectiveLength(remainder) * Math.log2(poolSizeFor(remainder)) : 0;
    return wordBits + remainderBits;
  }

  return effectiveLength(pw) * Math.log2(poolSizeFor(pw));
}

function tierForBits(bits) {
  let tier = TIERS[0];
  let index = 0;
  for (let i = 0; i < TIERS.length; i++) {
    if (bits >= TIERS[i].min) { tier = TIERS[i]; index = i; }
  }
  return { ...tier, index };
}

function formatDuration(seconds) {
  if (seconds < 1) return "instantly";
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} second${seconds >= 1.5 ? "s" : ""}`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} minute${seconds / 60 >= 1.5 ? "s" : ""}`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} hour${seconds / 3600 >= 1.5 ? "s" : ""}`;
  if (seconds < 30 * 86400) return `${Math.round(seconds / 86400)} day${seconds / 86400 >= 1.5 ? "s" : ""}`;
  if (seconds < YEAR) return `${Math.round(seconds / (30 * 86400))} month${seconds / (30 * 86400) >= 1.5 ? "s" : ""}`;
  if (seconds < YEAR * 1000) return `${Math.round(seconds / YEAR)} years`;
  if (seconds < YEAR * 1e6) return `${Math.round(seconds / (YEAR * 1000))} thousand years`;
  if (seconds < YEAR * 1e9) return `${Math.round(seconds / (YEAR * 1e6))} million years`;
  return "billions of years";
}

export function initStrengthChecker() {
  const input = document.getElementById("strength-input");
  const lock = document.getElementById("strength-lock");
  const label = document.getElementById("strength-label");
  const bar = document.getElementById("strength-meter-bar");
  const crackTime = document.getElementById("strength-crack-time");

  function render() {
    const pw = input.value;

    if (!pw) {
      lock.dataset.tier = "";
      label.textContent = "Type a password to test it";
      label.style.color = "";
      bar.style.width = "0%";
      bar.style.background = "";
      crackTime.textContent = "—";
      return;
    }

    const bits = bitsFor(pw);
    const tier = tierForBits(bits);
    const seconds = Math.pow(2, bits) / (2 * GUESSES_PER_SECOND);

    lock.dataset.tier = String(tier.index);
    label.textContent = tier.label;
    label.style.color = tier.color;
    bar.style.width = `${((tier.index + 1) / TIERS.length) * 100}%`;
    bar.style.background = tier.color;
    crackTime.textContent = formatDuration(seconds);
  }

  input.addEventListener("input", render);
  render();
}
