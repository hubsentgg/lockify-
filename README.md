# Lockify

A password generator + vault with real cross-device accounts, powered by Firebase
(Authentication + Firestore) so it stays a static HTML/CSS/JS site with no server
for you to run.

## Project structure

```
lockify/
├── index.html          UI markup for the auth screen and the app screen
├── style.css            all styling, animations, transitions
├── firebase-config.js   ← YOU fill this in with your Firebase project keys
├── auth.js              sign up / log in / forgot password / email verification
├── generator.js         password generator + the rotating dial animation
├── vault.js             Firestore-backed password slots, PIN lock, delete
├── settings.js          password style/speed/theme prefs + danger zone (per account)
├── app.js               wires it all together (auth state, tab switching)
└── README.md            this file
```

## 1. Create a free Firebase project

1. Go to https://console.firebase.google.com → **Add project** (no credit card needed).
2. Once created, go to **Project settings → General → Your apps**, click the
   **`</>`** (web) icon, register an app (no hosting needed), and copy the
   `firebaseConfig` object it shows you.
3. Paste those values into `firebase-config.js`, replacing the `REPLACE_ME` placeholders.

## 2. Turn on Email/Password auth

In the Firebase console: **Authentication → Sign-in method → Email/Password → Enable → Save**.

This is what gives you *real* sign up / log in that works from any device, plus
Firebase's built-in verification and password-reset emails (no email server needed —
Firebase sends these for you, from `noreply@your-project.firebaseapp.com`).

## 3. Turn on Firestore (this is where vault data lives)

**Firestore Database → Create database → Start in production mode** → pick a region.

Then go to the **Rules** tab and replace the default rules with:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;

      match /vaultItems/{itemId} {
        allow read, write: if request.auth != null && request.auth.uid == userId;
      }
    }
  }
}
```

Click **Publish**. This is what keeps every user's vault — and their Settings
preferences — private to their own account.

> **Already had the old rules published?** Just replace the whole block with
> the one above and hit Publish again — it's additive, nothing breaks. The new
> top-level `match /users/{userId}` line is what lets the Settings tab save
> your password-style/speed/theme preferences (previously only the
> `vaultItems` subcollection had a rule).

## 4. Run it

Because the app uses ES module imports, opening `index.html` directly with
`file://` won't work in most browsers — serve it locally instead:

```bash
npx serve .
# or: python3 -m http.server 8080
```

Then open the printed `localhost` URL. To actually use it from your phone too,
deploy it (free) with `firebase deploy` via Firebase Hosting, or any static host
(Netlify, Vercel, GitHub Pages) — Firebase Auth/Firestore work the same either way.

## How the flows work

- **Sign up** → creates the account, sends a real verification email, signs the
  user out until they verify (prevents unverified accounts from entering the vault).
- **Log in** → real check against Firebase Auth. Wrong email/password always shows
  "Invalid email or password" (Firebase doesn't reveal which one is wrong, for
  security). If the email isn't verified yet, you'll see a resend-verification option.
- **Forgot password** → sends a real Firebase password-reset email.
- **Vault** → each slot is a Firestore document under `users/{uid}/vaultItems`,
  so it syncs instantly across every device you log in on.
- **PIN** → hashed (SHA-256 + random salt) before being stored — the raw PIN is
  never saved.
- **Settings** → password style (Complicated/Simple/Custom word), generation
  speed, and color theme are saved to `users/{uid}` in Firestore, so they load
  automatically when you log in and reset to defaults on logout — logging into
  a different account never carries over another account's preferences.
- **Delete account** (Settings → Danger Zone) asks you to re-enter your
  password (Firebase requires this "reauthentication" for account deletion as
  a safety measure), then deletes your vault items, your settings, and finally
  the account itself, in that order.

## Honest limitations (please read)

- **No per-login emailed code (2FA).** You asked for a code emailed on *every*
  login. Firebase Auth doesn't do that out of the box — it requires a backend
  (Firebase Cloud Functions or your own server) to trigger a custom email on
  each sign-in. What's implemented instead is Firebase's native **email
  verification** (once, at sign-up) and **password-reset emails** — both are
  real emails, sent by Firebase. If you want true per-login OTP-by-email later,
  that's a good next step and I'm happy to help add it with Cloud Functions.
- **Vault passwords are stored as plain fields in Firestore**, protected only by
  the security rules above (so only you can read your own documents via your
  account). For a real production password manager you'd want client-side
  end-to-end encryption on top of that. Doable, just out of scope for this pass.
- **PINs are for UI-level protection** (hide/show, confirm-delete), not a
  substitute for your account password.
