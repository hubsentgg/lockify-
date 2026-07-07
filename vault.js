import { db } from "./firebase-config.js";
import {
  collection, addDoc, deleteDoc, doc, onSnapshot,
  query, orderBy, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let currentUid = null;
let unsubscribe = null;
let slots = []; // cached, ordered ascending by createdAt

const grid = document.getElementById("vault-grid");
const emptyState = document.getElementById("vault-empty");

const createOverlay = document.getElementById("create-slot-overlay");
const createForm = document.getElementById("create-slot-form");
const slotNameInput = document.getElementById("slot-name");
const slotPasswordInput = document.getElementById("slot-password");
const slotCategoryInput = document.getElementById("slot-category");
const slotPinInput = document.getElementById("slot-pin");
const slotError = document.getElementById("slot-error");
const addSlotBtn = document.getElementById("add-slot-btn");
const cancelSlotBtn = document.getElementById("cancel-slot-btn");

const pinOverlay = document.getElementById("pin-overlay");
const pinInput = document.getElementById("pin-input");
const pinError = document.getElementById("pin-error");
const pinConfirmBtn = document.getElementById("pin-confirm-btn");
const pinCancelBtn = document.getElementById("pin-cancel-btn");
const pinModalTitle = document.getElementById("pin-modal-title");
const pinModalLead = document.getElementById("pin-modal-lead");

const deleteOverlay = document.getElementById("confirm-delete-overlay");
const deleteSlotName = document.getElementById("delete-slot-name");
const deleteConfirmBtn = document.getElementById("delete-confirm-btn");
const deleteCancelBtn = document.getElementById("delete-cancel-btn");

const toastStack = document.getElementById("toast-stack");

function toast(message, type = "") {
  const t = document.createElement("div");
  t.className = `toast ${type ? "toast--" + type : ""}`;
  t.textContent = message;
  toastStack.appendChild(t);
  setTimeout(() => t.remove(), 3600);
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}
function randomSalt() {
  const arr = new Uint8Array(8);
  crypto.getRandomValues(arr);
  return Array.from(arr).map(b => b.toString(16).padStart(2, "0")).join("");
}

function formatDate(ts) {
  if (!ts) return "just now";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

// ---------------- rendering ----------------
function render() {
  grid.innerHTML = "";
  emptyState.hidden = slots.length !== 0;

  slots.forEach((slot, index) => {
    const displayName = slot.name && slot.name.trim() ? slot.name.trim() : `Password Slot ${index + 1}`;
    const card = document.createElement("div");
    card.className = "slot-card";
    card.innerHTML = `
      <div class="slot-card__top">
        <span class="slot-card__name">${escapeHtml(displayName)}</span>
        ${slot.category ? `<span class="slot-card__category">${escapeHtml(slot.category)}</span>` : ""}
      </div>
      <div class="slot-card__password-row">
        <div class="slot-card__password" data-id="${slot.id}" data-revealed="false" title="Click to reveal">•••••••••••</div>
        <button class="copy-btn copy-btn--sm" data-copy="${slot.id}" title="Copy password">
          <svg viewBox="0 0 24 24"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11v14z"/></svg>
        </button>
      </div>
      <div class="slot-card__meta">
        <span>Created ${formatDate(slot.createdAt)}</span>
        <span>${slot.pinHash ? "🔒 PIN protected" : ""}</span>
      </div>
      <div class="slot-card__actions">
        <button class="icon-btn" data-delete="${slot.id}" title="Delete">
          <svg viewBox="0 0 24 24"><path d="M6 7h12l-1 14H7L6 7zm3-3h6l1 2H8l1-2zM9 10v8m3-8v8m3-8v8" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>
        </button>
      </div>
    `;
    grid.appendChild(card);
  });

  grid.querySelectorAll(".slot-card__password").forEach(el => {
    el.addEventListener("click", () => onPasswordClick(el));
  });
  grid.querySelectorAll("[data-delete]").forEach(btn => {
    btn.addEventListener("click", () => onDeleteClick(btn.dataset.delete));
  });
  grid.querySelectorAll("[data-copy]").forEach(btn => {
    btn.addEventListener("click", () => onCopyClick(btn.dataset.copy));
  });
}

// ---------------- copy password ----------------
async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const helper = document.createElement("textarea");
    helper.value = text;
    document.body.appendChild(helper);
    helper.select();
    document.execCommand("copy");
    helper.remove();
  }
  toast("Password copied to clipboard", "success");
}

function onCopyClick(id) {
  const slot = findSlot(id);
  if (!slot) return;

  if (slot.pinHash) {
    askForPin({
      title: "Enter PIN to copy",
      lead: "This password is protected. Enter the PIN to copy it.",
      onSuccess: () => copyToClipboard(slot.password)
    }, slot);
  } else {
    copyToClipboard(slot.password);
  }
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function findSlot(id) {
  return slots.find(s => s.id === id);
}

// ---------------- reveal password ----------------
function onPasswordClick(el) {
  const id = el.dataset.id;
  const slot = findSlot(id);
  if (!slot) return;

  const revealed = el.dataset.revealed === "true";
  if (revealed) {
    el.textContent = "•".repeat(11);
    el.dataset.revealed = "false";
    return;
  }

  if (slot.pinHash) {
    askForPin({
      title: "Enter PIN to view",
      lead: "This password is protected. Enter the PIN to reveal it.",
      onSuccess: () => {
        el.textContent = slot.password;
        el.dataset.revealed = "true";
      }
    }, slot);
  } else {
    el.textContent = slot.password;
    el.dataset.revealed = "true";
  }
}

// ---------------- delete ----------------
let pendingDeleteId = null;
function onDeleteClick(id) {
  const slot = findSlot(id);
  if (!slot) return;

  const proceedToConfirm = () => {
    pendingDeleteId = id;
    const idx = slots.findIndex(s => s.id === id);
    deleteSlotName.textContent = slot.name && slot.name.trim() ? slot.name.trim() : `Password Slot ${idx + 1}`;
    deleteOverlay.hidden = false;
  };

  if (slot.pinHash) {
    askForPin({
      title: "Enter PIN to delete",
      lead: "This password is protected. Enter the PIN to continue.",
      onSuccess: proceedToConfirm
    }, slot);
  } else {
    proceedToConfirm();
  }
}

deleteConfirmBtn.addEventListener("click", async () => {
  if (!pendingDeleteId) return;
  try {
    await deleteDoc(doc(db, "users", currentUid, "vaultItems", pendingDeleteId));
    toast("Password deleted", "success");
  } catch (err) {
    toast("Couldn't delete — please try again", "error");
  }
  deleteOverlay.hidden = true;
  pendingDeleteId = null;
});
deleteCancelBtn.addEventListener("click", () => {
  deleteOverlay.hidden = true;
  pendingDeleteId = null;
});

// ---------------- pin prompt (generic) ----------------
let pinContext = null;
function askForPin({ title, lead, onSuccess }, slot) {
  pinContext = { onSuccess, slot };
  pinModalTitle.textContent = title;
  pinModalLead.textContent = lead;
  pinInput.value = "";
  pinError.hidden = true;
  pinOverlay.hidden = false;
  pinInput.focus();
}

async function confirmPin() {
  if (!pinContext) return;
  const { onSuccess, slot } = pinContext;
  const hash = await sha256(pinInput.value + slot.pinSalt);
  if (hash === slot.pinHash) {
    pinOverlay.hidden = true;
    pinContext = null;
    onSuccess();
  } else {
    pinError.textContent = "Incorrect PIN.";
    pinError.hidden = false;
  }
}
pinConfirmBtn.addEventListener("click", confirmPin);
pinInput.addEventListener("keydown", (e) => { if (e.key === "Enter") confirmPin(); });
pinCancelBtn.addEventListener("click", () => {
  pinOverlay.hidden = true;
  pinContext = null;
});

// ---------------- create slot ----------------
addSlotBtn.addEventListener("click", () => {
  createForm.reset();
  slotError.hidden = true;
  createOverlay.hidden = false;
  slotNameInput.focus();
});
cancelSlotBtn.addEventListener("click", () => createOverlay.hidden = true);

createForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  slotError.hidden = true;

  if (!slotPasswordInput.value) {
    slotError.textContent = "Password is required.";
    slotError.hidden = false;
    return;
  }
  const pin = slotPinInput.value.trim();
  if (pin && !/^\d{4,6}$/.test(pin)) {
    slotError.textContent = "PIN must be 4–6 digits.";
    slotError.hidden = false;
    return;
  }

  let pinHash = null, pinSalt = null;
  if (pin) {
    pinSalt = randomSalt();
    pinHash = await sha256(pin + pinSalt);
  }

  try {
    await addDoc(collection(db, "users", currentUid, "vaultItems"), {
      name: slotNameInput.value.trim(),
      password: slotPasswordInput.value,
      category: slotCategoryInput.value.trim(),
      pinHash, pinSalt,
      createdAt: serverTimestamp()
    });
    createOverlay.hidden = true;
    toast("Password slot created", "success");
  } catch (err) {
    slotError.textContent = "Couldn't save — please try again.";
    slotError.hidden = false;
  }
});

// ---------------- lifecycle ----------------
export function initVault(uid) {
  currentUid = uid;
  const q = query(collection(db, "users", uid, "vaultItems"), orderBy("createdAt", "asc"));
  unsubscribe = onSnapshot(q, (snap) => {
    slots = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    render();
  }, (err) => {
    toast("Couldn't load your vault — check your connection", "error");
  });
}

export function teardownVault() {
  if (unsubscribe) unsubscribe();
  slots = [];
  currentUid = null;
  render();
}
