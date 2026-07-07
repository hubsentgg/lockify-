import { auth } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { initGenerator } from "./generator.js";
import { initVault, teardownVault } from "./vault.js";
import { initSettings, teardownSettings } from "./settings.js";
import { initStrengthChecker } from "./strength.js";
import { logOut, resetAuthForms, showVerifyNoticeForCurrentSession } from "./auth.js";

const authScreen = document.getElementById("auth-screen");
const appScreen = document.getElementById("app-screen");
const userEmailEl = document.getElementById("user-email");
const logoutBtn = document.getElementById("logout-btn");

initGenerator();
initStrengthChecker();

// ---------------- app-level tab switching (Generator / Vault / Settings) ----------------
const appTabs = document.querySelectorAll(".app-tab");
const appTabIndicator = document.querySelector(".app-tab-indicator");
const appTabsNav = document.querySelector(".app-tabs");

function positionIndicator(tab) {
  appTabIndicator.style.width = `${tab.offsetWidth}px`;
  appTabIndicator.style.transform = `translateX(${tab.offsetLeft}px)`;
}

appTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    appTabs.forEach(t => t.classList.remove("is-active"));
    document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("is-active"));
    tab.classList.add("is-active");
    document.getElementById(tab.dataset.target).classList.add("is-active");
    positionIndicator(tab);
  });
});

// position the indicator correctly once layout is ready (fonts/icons can shift widths)
window.addEventListener("load", () => {
  const active = document.querySelector(".app-tab.is-active");
  if (active) positionIndicator(active);
});
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    const active = document.querySelector(".app-tab.is-active");
    if (active) positionIndicator(active);
  });
}
window.addEventListener("resize", () => {
  const active = document.querySelector(".app-tab.is-active");
  if (active) positionIndicator(active);
});

logoutBtn.addEventListener("click", async () => {
  await logOut();
});

// ---------------- auth state ----------------
let userDataInitialized = false;

onAuthStateChanged(auth, (user) => {
  if (user && user.emailVerified) {
    // → enter the vault
    authScreen.hidden = true;
    appScreen.hidden = false;
    appScreen.classList.add("entering");
    userEmailEl.textContent = user.email;
    if (!userDataInitialized) {
      initVault(user.uid);
      initSettings(user.uid);
      userDataInitialized = true;
    }
    const active = document.querySelector(".app-tab.is-active");
    if (active) setTimeout(() => positionIndicator(active), 50);
  } else if (user && !user.emailVerified) {
    // signed in but not verified yet — keep them on the auth screen
    appScreen.hidden = true;
    authScreen.hidden = false;
    showVerifyNoticeForCurrentSession();
    if (userDataInitialized) { teardownVault(); teardownSettings(); userDataInitialized = false; }
  } else {
    // signed out
    appScreen.hidden = true;
    authScreen.hidden = false;
    resetAuthForms();
    if (userDataInitialized) { teardownVault(); teardownSettings(); userDataInitialized = false; }
  }
});
