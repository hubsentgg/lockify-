const CHARSETS = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!@#$%^&*()_+-=[]{}|;:,.<>?",
};

const STYLES = {
  simple: { length: 8, sets: ["lower", "upper"] },
  medium: { length: 12, sets: ["lower", "upper", "digits"] },
  secure: { length: 16, sets: ["lower", "upper", "digits", "symbols"] },
  "very-secure": { length: 24, sets: ["lower", "upper", "digits", "symbols"] },
};

// small built-in word list used for "Simple" style (no custom word set)
const WORD_LIST = [
  "apple","train","tiger","cloud","river","stone","flame","brave","eagle","spark",
  "coral","lunar","ember","frost","quartz","willow","maple","otter","raven","comet",
  "delta","glide","haven","ivory","joker","karma","lemon","mango","noble","opal",
  "panda","quill","robin","saber","tulip","vault","wheat","yield","zebra","amber"
];

const SUB_MAP = { a: "@", e: "3", i: "!", o: "0", s: "$", l: "1" };

// word-based tier config: how "dressed up" the word gets per difficulty
const WORD_TIERS = {
  simple:       { extraWords: 0, subProb: 0,    digits: [1, 2], symbols: [0, 0] },
  medium:       { extraWords: 0, subProb: 0.15, digits: [2, 3], symbols: [0, 1] },
  secure:       { extraWords: 1, subProb: 0.4,  digits: [2, 3], symbols: [1, 2] },
  "very-secure":{ extraWords: 1, subProb: 0.7,  digits: [3, 4], symbols: [2, 3] },
};

function secureRandomInt(max) {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0] % max;
}
function secureRandomFloat() {
  return secureRandomInt(1_000_000) / 1_000_000;
}
function randomWord() {
  return WORD_LIST[secureRandomInt(WORD_LIST.length)];
}
function randomInRange([min, max]) {
  return min + secureRandomInt(max - min + 1);
}

function randomCaseWord(word) {
  return word.split("").map(ch => (secureRandomFloat() < 0.35 ? ch.toUpperCase() : ch.toLowerCase())).join("");
}
function applySubstitutions(word, probability) {
  if (probability <= 0) return word;
  return word.split("").map(ch => {
    const sub = SUB_MAP[ch.toLowerCase()];
    return sub && secureRandomFloat() < probability ? sub : ch;
  }).join("");
}
function randomChars(pool, count) {
  let out = "";
  for (let i = 0; i < count; i++) out += pool[secureRandomInt(pool.length)];
  return out;
}

// ---------------- fully-random "Complicated" style (original behavior) ----------------
function generateComplicated(tierKey) {
  const style = STYLES[tierKey] || STYLES.simple;
  const pool = style.sets.map(s => CHARSETS[s]).join("");
  let pw = "";
  style.sets.forEach(setKey => {
    const set = CHARSETS[setKey];
    pw += set[secureRandomInt(set.length)];
  });
  while (pw.length < style.length) {
    pw += pool[secureRandomInt(pool.length)];
  }
  const arr = pw.split("");
  for (let i = arr.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.join("");
}

// ---------------- word-based "Simple" / "Custom" styles ----------------
function generateWordBased(tierKey, baseWord) {
  const tier = WORD_TIERS[tierKey] || WORD_TIERS.simple;
  const words = [baseWord];
  for (let i = 0; i < tier.extraWords; i++) words.push(randomWord());

  let core = words
    .map(w => applySubstitutions(randomCaseWord(w), tier.subProb))
    .join(tier.symbols[1] > 0 && secureRandomFloat() < 0.5 ? CHARSETS.symbols[secureRandomInt(CHARSETS.symbols.length)] : "");

  const digitCount = randomInRange(tier.digits);
  core += randomChars(CHARSETS.digits, digitCount);

  const symbolCount = randomInRange(tier.symbols);
  core += randomChars(CHARSETS.symbols, symbolCount);

  return core;
}

let currentTierMode = "complicated"; // 'complicated' | 'simple' | 'custom'
let customWord = "";

export function setPasswordStyleMode(mode, word = "") {
  currentTierMode = mode;
  customWord = word;
}
export function getPasswordStyleMode() {
  return { mode: currentTierMode, word: customWord };
}

function generatePassword(tierKey) {
  if (currentTierMode === "complicated") return generateComplicated(tierKey);
  if (currentTierMode === "custom" && customWord) return generateWordBased(tierKey, customWord);
  return generateWordBased(tierKey, randomWord()); // 'simple' mode (or custom with no word set yet)
}

// ---------------- generation speed ----------------
let generatorSpeedMs = 5000;
export function setGeneratorSpeed(ms) {
  generatorSpeedMs = ms;
}
export function getGeneratorSpeed() {
  return generatorSpeedMs;
}

export function resetGeneratorDefaults() {
  currentTierMode = "complicated";
  customWord = "";
  generatorSpeedMs = 5000;
}

// ---- dial tick construction (shared visual for both decorative & main dial) ----
export function buildTicks(groupEl, cx, cy, radius, count = 48) {
  groupEl.innerHTML = "";
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const isMajor = i % 4 === 0;
    const inner = radius - (isMajor ? 14 : 8);
    const outer = radius;
    const x1 = cx + Math.cos(angle) * inner;
    const y1 = cy + Math.sin(angle) * inner;
    const x2 = cx + Math.cos(angle) * outer;
    const y2 = cy + Math.sin(angle) * outer;
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", x1); line.setAttribute("y1", y1);
    line.setAttribute("x2", x2); line.setAttribute("y2", y2);
    line.setAttribute("class", isMajor ? "tick--major" : "");
    groupEl.appendChild(line);
  }
}

let currentTier = "simple";
let scrambleInterval = null;

export function initGenerator() {
  const styleButtons = document.querySelectorAll(".style-btn");
  const generateBtn = document.getElementById("generate-btn");
  const dial = document.getElementById("main-dial");
  const status = document.getElementById("dial-status");
  const resultField = document.getElementById("result-field");
  const resultOutput = document.getElementById("result-output");
  const copyBtn = document.getElementById("copy-btn");
  const copyToast = document.getElementById("copy-toast");

  buildTicks(document.getElementById("main-ticks"), 150, 150, 138, 60);
  buildTicks(document.getElementById("deco-ticks"), 120, 120, 112, 48);

  styleButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      styleButtons.forEach(b => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      currentTier = btn.dataset.style;
      if (!generateBtn.disabled) status.textContent = "Choose a password style";
    });
  });

  generateBtn.addEventListener("click", () => {
    if (generateBtn.disabled) return;
    generateBtn.disabled = true;
    resultField.hidden = true;
    copyToast.hidden = true;
    dial.classList.remove("is-done");

    const finalPassword = generatePassword(currentTier);
    const scrambleChars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%";
    resultField.hidden = false;
    resultOutput.value = "";

    const speed = generatorSpeedMs;

    if (speed <= 0) {
      // instant — no spin, no scramble
      status.textContent = "Password ready";
      resultOutput.value = finalPassword;
      dial.classList.add("is-done");
      generateBtn.disabled = false;
      return;
    }

    dial.classList.add("is-spinning");
    status.textContent = "Generating your password…";

    scrambleInterval = setInterval(() => {
      let scrambled = "";
      for (let i = 0; i < finalPassword.length; i++) {
        scrambled += scrambleChars[secureRandomInt(scrambleChars.length)];
      }
      resultOutput.value = scrambled;
    }, 60);

    setTimeout(() => {
      clearInterval(scrambleInterval);
      dial.classList.remove("is-spinning");
      dial.classList.add("is-done");
      resultOutput.value = finalPassword;
      status.textContent = "Password ready";
      generateBtn.disabled = false;
    }, speed);
  });

  copyBtn.addEventListener("click", async () => {
    if (!resultOutput.value) return;
    try {
      await navigator.clipboard.writeText(resultOutput.value);
      copyToast.hidden = false;
      copyToast.style.animation = "none";
      // eslint-disable-next-line no-unused-expressions
      copyToast.offsetHeight;
      copyToast.style.animation = "";
    } catch {
      resultOutput.select();
      document.execCommand("copy");
    }
  });
}
