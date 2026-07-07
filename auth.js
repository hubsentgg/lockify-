import { auth } from "./firebase-config.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const els = {
  tabLogin: document.getElementById("tab-login"),
  tabSignup: document.getElementById("tab-signup"),
  tabSwitch: document.querySelector(".tab-switch"),
  tabIndicator: document.querySelector(".tab-indicator"),

  panelLogin: document.getElementById("panel-login"),
  panelSignup: document.getElementById("panel-signup"),
  panelForgot: document.getElementById("panel-forgot"),
  panelCheckEmail: document.getElementById("panel-check-email"),

  loginForm: document.getElementById("panel-login"),
  loginEmail: document.getElementById("login-email"),
  loginPassword: document.getElementById("login-password"),
  loginError: document.getElementById("login-error"),
  loginSubmit: document.getElementById("login-submit"),
  verifyNotice: document.getElementById("verify-notice"),
  resendVerify: document.getElementById("resend-verify"),
  forgotLink: document.getElementById("forgot-link"),

  signupForm: document.getElementById("panel-signup"),
  signupEmail: document.getElementById("signup-email"),
  signupPassword: document.getElementById("signup-password"),
  signupConfirm: document.getElementById("signup-confirm"),
  signupError: document.getElementById("signup-error"),
  signupSubmit: document.getElementById("signup-submit"),

  forgotForm: document.getElementById("panel-forgot"),
  forgotEmail: document.getElementById("forgot-email"),
  forgotError: document.getElementById("forgot-error"),
  forgotSubmit: document.getElementById("forgot-submit"),
  backToLogin: document.getElementById("back-to-login"),

  checkEmailAddress: document.getElementById("check-email-address"),
  checkEmailOk: document.getElementById("check-email-ok"),
};

let pendingUnverifiedUser = null;

function setLoading(btn, loading) {
  btn.disabled = loading;
  btn.classList.toggle("is-loading", loading);
  btn.querySelector(".btn-spinner").hidden = !loading;
}

function showError(el, message) {
  el.textContent = message;
  el.hidden = false;
}
function clearError(el) {
  el.hidden = true;
  el.textContent = "";
}

function showAuthPanel(target) {
  document.querySelectorAll(".form-panel").forEach(p => p.classList.remove("is-active"));
  const isTabbed = target === "panel-login" || target === "panel-signup";
  els.tabSwitch.style.display = isTabbed ? "flex" : "none";
  document.getElementById(target).classList.add("is-active");
}

function moveTabIndicator(target) {
  const isLogin = target === "tab-login";
  els.tabIndicator.style.transform = isLogin ? "translateX(0)" : "translateX(100px)";
  els.tabLogin.classList.toggle("is-active", isLogin);
  els.tabSignup.classList.toggle("is-active", !isLogin);
}

els.tabLogin.addEventListener("click", () => {
  moveTabIndicator("tab-login");
  showAuthPanel("panel-login");
});
els.tabSignup.addEventListener("click", () => {
  moveTabIndicator("tab-signup");
  showAuthPanel("panel-signup");
});
els.forgotLink.addEventListener("click", () => showAuthPanel("panel-forgot"));
els.backToLogin.addEventListener("click", () => {
  moveTabIndicator("tab-login");
  showAuthPanel("panel-login");
});
els.checkEmailOk.addEventListener("click", () => {
  moveTabIndicator("tab-login");
  showAuthPanel("panel-login");
});

function friendlyAuthError(code) {
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Invalid email or password.";
    case "auth/email-already-in-use":
      return "An account with this email already exists.";
    case "auth/weak-password":
      return "Password should be at least 6 characters.";
    case "auth/invalid-email":
      return "That email address doesn't look right.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}

// ---------- LOGIN ----------
els.loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearError(els.loginError);
  els.verifyNotice.hidden = true;
  setLoading(els.loginSubmit, true);
  try {
    const cred = await signInWithEmailAndPassword(auth, els.loginEmail.value.trim(), els.loginPassword.value);
    if (!cred.user.emailVerified) {
      pendingUnverifiedUser = cred.user;
      els.verifyNotice.hidden = false;
      setLoading(els.loginSubmit, false);
      return; // app.js's onAuthStateChanged will see an unverified user and keep them on this screen
    }
    // verified — app.js listens for onAuthStateChanged and takes over the transition
  } catch (err) {
    showError(els.loginError, friendlyAuthError(err.code));
    setLoading(els.loginSubmit, false);
  }
});

els.resendVerify.addEventListener("click", async () => {
  const user = auth.currentUser || pendingUnverifiedUser;
  if (!user) return;
  try {
    await sendEmailVerification(user);
    els.verifyNotice.textContent = "";
    const p = document.createElement("span");
    p.textContent = "Verification email resent — check your inbox.";
    els.verifyNotice.appendChild(p);
  } catch {
    showError(els.loginError, "Couldn't resend verification email. Try again shortly.");
  }
});

// ---------- SIGN UP ----------
els.signupForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearError(els.signupError);

  if (els.signupPassword.value !== els.signupConfirm.value) {
    showError(els.signupError, "Passwords don't match.");
    return;
  }
  if (els.signupPassword.value.length < 6) {
    showError(els.signupError, "Password should be at least 6 characters.");
    return;
  }

  setLoading(els.signupSubmit, true);
  try {
    const cred = await createUserWithEmailAndPassword(auth, els.signupEmail.value.trim(), els.signupPassword.value);
    await sendEmailVerification(cred.user);
    await signOut(auth); // don't let them into the vault until verified
    els.checkEmailAddress.textContent = els.signupEmail.value.trim();
    showAuthPanel("panel-check-email");
    els.signupForm.reset();
  } catch (err) {
    showError(els.signupError, friendlyAuthError(err.code));
  } finally {
    setLoading(els.signupSubmit, false);
  }
});

// ---------- FORGOT PASSWORD ----------
els.forgotForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearError(els.forgotError);
  setLoading(els.forgotSubmit, true);
  try {
    await sendPasswordResetEmail(auth, els.forgotEmail.value.trim());
    els.forgotForm.innerHTML = `<p class="form-lead">If an account exists for that email, a reset link is on its way. Check your inbox.</p>`;
  } catch (err) {
    showError(els.forgotError, friendlyAuthError(err.code));
  } finally {
    setLoading(els.forgotSubmit, false);
  }
});

export function getPendingUnverifiedUser() {
  return pendingUnverifiedUser;
}

export function showVerifyNoticeForCurrentSession() {
  els.verifyNotice.hidden = false;
}

export function resetAuthForms() {
  els.loginForm.reset();
  clearError(els.loginError);
  els.verifyNotice.hidden = true;
  pendingUnverifiedUser = null;
}

export async function logOut() {
  await signOut(auth);
}
