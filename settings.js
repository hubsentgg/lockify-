import { auth, db } from "./firebase-config.js";
import {
  sendPasswordResetEmail, EmailAuthProvider, reauthenticateWithCredential, deleteUser
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc, getDoc, setDoc, collection, getDocs, deleteDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { setPasswordStyleMode, setGeneratorSpeed, resetGeneratorDefaults } from "./generator.js";

const STYLE_LABELS = { complicated: "Complicated", simple: "Simple", custom: "Custom" };
const THEME_LABELS = {
  default: "Default — Brass & Cyan",
  crimson: "Crimson — Red & Silver",
  emerald: "Emerald — Green & Gold",
  violet: "Violet — Purple & Pink",
  ocean: "Ocean — Blue & Teal",
};
const SPEED_PRESET_LABELS = {
  0: "Instant", 2000: "2 seconds", 3000: "3 seconds", 4000: "4 seconds",
  5000: "5 seconds (default)", 10000: "10 seconds",
};
function speedLabelFor(ms) {
  return SPEED_PRESET_LABELS[ms] || `${ms / 1000}s (custom)`;
}

const toastStack = document.getElementById("toast-stack");
function toast(message, type = "") {
  const t = document.createElement("div");
  t.className = `toast ${type ? "toast--" + type : ""}`;
  t.textContent = message;
  toastStack.appendChild(t);
  setTimeout(() => t.remove(), 3600);
}

const customWordRow = document.getElementById("custom-word-row");
const customWordInput = document.getElementById("custom-word-input");
const customWordError = document.getElementById("custom-word-error");
const customWordApply = document.getElementById("custom-word-apply");

const customSpeedRow = document.getElementById("custom-speed-row");
const customSpeedInput = document.getElementById("custom-speed-input");
const customSpeedApply = document.getElementById("custom-speed-apply");

const styleLabel = document.getElementById("style-dropdown-label");
const speedLabel = document.getElementById("speed-dropdown-label");
const themeLabel = document.getElementById("theme-dropdown-label");

let currentUid = null;

function saveSettings(partial) {
  if (!currentUid) return;
  setDoc(doc(db, "users", currentUid), partial, { merge: true }).catch(() => {
    toast("Couldn't save settings — check your connection", "error");
  });
}

// ---------------- generic dropdown wiring ----------------
function wireDropdown(containerId, onSelect) {
  const container = document.getElementById(containerId);
  const btn = container.querySelector(".dropdown-btn");
  const menu = container.querySelector(".dropdown-menu");

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    document.querySelectorAll(".dropdown-menu").forEach(m => { if (m !== menu) m.hidden = true; });
    menu.hidden = !menu.hidden;
  });
  menu.querySelectorAll(".dropdown-item").forEach(item => {
    item.addEventListener("click", () => {
      menu.hidden = true;
      onSelect(item.dataset.value);
    });
  });
}
document.addEventListener("click", () => {
  document.querySelectorAll(".dropdown-menu").forEach(m => m.hidden = true);
});

// ---------------- style dropdown ----------------
wireDropdown("style-dropdown", (value) => {
  styleLabel.textContent = STYLE_LABELS[value];
  customWordRow.hidden = value !== "custom";
  customWordError.hidden = true;

  if (value === "custom") {
    const word = customWordInput.value.trim();
    if (/^[A-Za-z]{5,}$/.test(word)) {
      setPasswordStyleMode("custom", word);
      saveSettings({ passwordStyle: "custom", customWord: word });
    }
    // else: wait for the user to type a valid word and hit Apply
  } else {
    setPasswordStyleMode(value);
    saveSettings({ passwordStyle: value });
  }
});

customWordApply.addEventListener("click", () => {
  const word = customWordInput.value.trim();
  if (!/^[A-Za-z]+$/.test(word) || word.length < 5) {
    customWordError.textContent = "Please use letters only, at least 5 characters.";
    customWordError.hidden = false;
    return;
  }
  customWordError.hidden = true;
  setPasswordStyleMode("custom", word);
  saveSettings({ passwordStyle: "custom", customWord: word });
  toast("Custom word applied", "success");
});

// ---------------- speed dropdown ----------------
wireDropdown("speed-dropdown", (value) => {
  if (value === "custom") {
    customSpeedRow.hidden = false;
    speedLabel.textContent = "Custom…";
    return;
  }
  customSpeedRow.hidden = true;
  const ms = Number(value);
  speedLabel.textContent = speedLabelFor(ms);
  setGeneratorSpeed(ms);
  saveSettings({ generatorSpeedMs: ms });
});

customSpeedApply.addEventListener("click", () => {
  let seconds = Number(customSpeedInput.value);
  if (Number.isNaN(seconds) || seconds < 0) seconds = 0;
  if (seconds > 60) seconds = 60;
  const ms = Math.round(seconds * 1000);
  speedLabel.textContent = speedLabelFor(ms);
  setGeneratorSpeed(ms);
  saveSettings({ generatorSpeedMs: ms });
  toast("Generation speed updated", "success");
});

// ---------------- theme dropdown ----------------
function applyTheme(themeKey) {
  document.documentElement.setAttribute("data-theme", themeKey === "default" ? "" : themeKey);
  themeLabel.textContent = THEME_LABELS[themeKey] || THEME_LABELS.default;
}
wireDropdown("theme-dropdown", (value) => {
  applyTheme(value);
  saveSettings({ theme: value });
});

// ---------------- danger zone: reset password ----------------
document.getElementById("settings-reset-password").addEventListener("click", async () => {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await sendPasswordResetEmail(auth, user.email);
    toast("Reset email sent — check your inbox", "success");
  } catch {
    toast("Couldn't send reset email — try again shortly", "error");
  }
});

// ---------------- danger zone: delete account ----------------
const deleteAccountOverlay = document.getElementById("delete-account-overlay");
const deleteAccountPassword = document.getElementById("delete-account-password");
const deleteAccountError = document.getElementById("delete-account-error");
const deleteAccountConfirm = document.getElementById("delete-account-confirm");
const deleteAccountCancel = document.getElementById("delete-account-cancel");

document.getElementById("settings-delete-account").addEventListener("click", () => {
  deleteAccountPassword.value = "";
  deleteAccountError.hidden = true;
  deleteAccountOverlay.hidden = false;
});
deleteAccountCancel.addEventListener("click", () => {
  deleteAccountOverlay.hidden = true;
});

function setDeleteLoading(loading) {
  deleteAccountConfirm.disabled = loading;
  deleteAccountConfirm.classList.toggle("is-loading", loading);
  deleteAccountConfirm.querySelector(".btn-spinner").hidden = !loading;
}

deleteAccountConfirm.addEventListener("click", async () => {
  const user = auth.currentUser;
  if (!user) return;
  deleteAccountError.hidden = true;
  setDeleteLoading(true);
  try {
    const credential = EmailAuthProvider.credential(user.email, deleteAccountPassword.value);
    await reauthenticateWithCredential(user, credential);

    // clean up this user's Firestore data before removing the account
    const vaultSnap = await getDocs(collection(db, "users", user.uid, "vaultItems"));
    await Promise.all(vaultSnap.docs.map(d => deleteDoc(d.ref)));
    await deleteDoc(doc(db, "users", user.uid)).catch(() => {}); // settings doc may not exist

    await deleteUser(user);
    deleteAccountOverlay.hidden = true;
    toast("Account deleted", "success");
  } catch (err) {
    deleteAccountError.textContent =
      err.code === "auth/invalid-credential" || err.code === "auth/wrong-password"
        ? "Incorrect password."
        : "Couldn't delete account — please try again.";
    deleteAccountError.hidden = false;
  } finally {
    setDeleteLoading(false);
  }
});

// ---------------- lifecycle ----------------
function resetSettingsUI() {
  styleLabel.textContent = STYLE_LABELS.complicated;
  customWordRow.hidden = true;
  customWordInput.value = "";
  customWordError.hidden = true;

  speedLabel.textContent = speedLabelFor(5000);
  customSpeedRow.hidden = true;
  customSpeedInput.value = "";

  applyTheme("default");
}

export async function initSettings(uid) {
  currentUid = uid;
  resetSettingsUI();
  resetGeneratorDefaults();

  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (snap.exists()) {
      const data = snap.data();
      if (data.passwordStyle) {
        styleLabel.textContent = STYLE_LABELS[data.passwordStyle] || STYLE_LABELS.complicated;
        customWordRow.hidden = data.passwordStyle !== "custom";
        if (data.customWord) customWordInput.value = data.customWord;
        setPasswordStyleMode(data.passwordStyle, data.customWord || "");
      }
      if (typeof data.generatorSpeedMs === "number") {
        speedLabel.textContent = speedLabelFor(data.generatorSpeedMs);
        setGeneratorSpeed(data.generatorSpeedMs);
      }
      if (data.theme) {
        applyTheme(data.theme);
      }
    }
  } catch {
    toast("Couldn't load your settings — using defaults", "error");
  }
}

export function teardownSettings() {
  currentUid = null;
  resetSettingsUI();
  resetGeneratorDefaults();
}
