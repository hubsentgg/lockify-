// ============================================================
// FIREBASE CONFIG — fill this in with YOUR project's values.
//
// 1. Go to https://console.firebase.google.com and create a
//    free project (no credit card required).
// 2. In Project settings > General, scroll to "Your apps",
//    click the "</>" (web) icon, register an app, and copy
//    the firebaseConfig object it gives you into REPLACE_ME below.
// 3. In the left sidebar enable:
//      - Authentication > Sign-in method > Email/Password (enable it)
//      - Firestore Database > Create database (start in production mode)
// 4. Paste the Firestore security rules from README.md into
//    Firestore > Rules, then Publish.
//
// See README.md for full step-by-step setup instructions.
// ============================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyB1rv8ZoRO9X6VbpZiPJqFKJmDGm-Y6Jr0",
  authDomain: "lockify-823e9.firebaseapp.com",
  projectId: "lockify-823e9",
  storageBucket: "lockify-823e9.firebasestorage.app",
  messagingSenderId: "686404683084",
  appId: "1:686404683084:web:175ed98d164a6501273be9"
};

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
