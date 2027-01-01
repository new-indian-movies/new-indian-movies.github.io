// Optional sign-in: watched marks, the watch list, likes, dislikes and hidden languages follow a person across devices. Nothing here runs until CONFIG is set,
// and the page works the same for anyone who doesn't sign in.
// CONFIG is the web app config from the Firebase console. It is meant to be public; firestore.rules protects the data.
const CONFIG = {
  apiKey: "AIzaSyAd5WCljTJ-eWwj5M5UO4KXFYsGv6XiJdY",
  authDomain: "new-indian-movies-835ed.firebaseapp.com",
  projectId: "new-indian-movies-835ed",
  appId: "1:824404455802:web:f11e34d48253fc134ba6c3",
};
// App Check: Google's reCAPTCHA confirms that requests come from this page. The site key is public too.
const SITE_KEY = "6LevEFIuAAAAAPxspP4fjLFPtfpP2eZlL8kli6QW";
const SDK = "https://www.gstatic.com/firebasejs/13.5.1/";

const page = window.watchedPage;
const box = document.getElementById("account");
const note = document.createElement("span");
note.setAttribute("role", "status");

function button(text, onclick) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  b.onclick = onclick;
  return b;
}
function show(...parts) {
  box.hidden = document.getElementById("privacy").hidden = false;
  box.replaceChildren(...parts, note);
}

// Lets a signed-in person untick languages they don't want to see. Each change is saved at once.
function languageDialog(save) {
  const dialog = document.createElement("dialog"), set = document.createElement("fieldset"), title = document.createElement("legend"), hint = document.createElement("p");
  title.textContent = "Languages to show";
  hint.textContent = "Untick any you're not interested in. Your choice is saved to your account.";
  const boxes = page.languages.map(name => {
    const input = document.createElement("input");
    // disabled until tick() brings the saved choices
    Object.assign(input, {type: "checkbox", value: name, disabled: true});
    input.onchange = () => { refresh(); save(boxes.filter(b => !b.checked).map(b => b.value)); };
    return input;
  });
  const all = button("Show all languages", () => { for (const b of boxes) b.checked = true; refresh(); save([]); });
  const refresh = () => {
    const on = boxes.filter(b => b.checked);
    for (const b of boxes) b.disabled = on.length === 1 && b.checked;  // at least one language has to stay
    all.setAttribute("aria-disabled", on.length === boxes.length);  // stays focusable for keyboard users
  };
  set.append(title, hint, ...boxes.map(b => { const l = document.createElement("label"); l.append(b, b.value); return l; }));
  const foot = document.createElement("div");
  foot.append(all, button("Done", () => dialog.close()));
  dialog.append(set, foot);
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };  // a click outside
  document.body.append(dialog);
  return {
    open: () => dialog.showModal(),
    tick(hidden) { for (const b of boxes) b.checked = !hidden.includes(b.value); refresh(); },
    remove: () => dialog.remove(),
  };
}

async function start() {
  const [{initializeApp}, A, F, C] = await Promise.all(["app", "auth", "firestore", "app-check"].map(m => import(`${SDK}firebase-${m}.js`)));
  const app = initializeApp(CONFIG), auth = A.getAuth(app);
  let db;
  // Started only once someone is signed in, so other visitors never load reCAPTCHA.
  const database = () => {
    if (!db) {
      C.initializeAppCheck(app, {provider: new C.ReCaptchaEnterpriseProvider(SITE_KEY), isTokenAutoRefreshEnabled: true});
      db = F.getFirestore(app);
    }
    return db;
  };
  const google = new A.GoogleAuthProvider();
  google.setCustomParameters({prompt: "select_account"});
  let stop = () => {}, picker;

  const explain = e => {
    if (["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(e.code)) note.textContent = "";
    else if (e.code === "auth/popup-blocked") note.textContent = "Your browser blocked the sign-in window. Allow pop-ups for this page and try again.";
    else note.textContent = "That didn't work. Check your connection and try again.";
  };
  const signIn = () => { note.textContent = ""; A.signInWithPopup(auth, google).catch(explain); };

  function signedIn(user, ref) {
    const name = document.createElement("span");
    name.textContent = `Signed in as ${user.displayName || user.email}`;
    show(name, button("Choose languages", () => picker.open()), button("Sign out", () => A.signOut(auth).catch(explain)), button("Delete account", () => {
      note.textContent = "This erases your synced marks, watch list, likes and language choices for good.";
      show(button("Yes, delete my account", async () => {
        try {
          await A.reauthenticateWithPopup(user, google);  // Google asks for a fresh sign-in before deleting
          stop();
          await F.deleteDoc(ref);
          await A.deleteUser(user);
          note.textContent = "Your account and everything saved in it were deleted.";
        } catch (e) { explain(e); }
      }), button("Cancel", () => { note.textContent = ""; signedIn(user, ref); }));
    }));
  }

  A.onAuthStateChanged(auth, user => {
    stop();
    stop = () => {};
    picker?.remove();
    note.textContent = "";
    if (!user) {
      page.useAccount(null);  // back to the marks kept in this browser
      page.hideLanguages([]);
      show(button("Sign in to sync your lists", signIn));
      return;
    }
    const ref = F.doc(database(), "users", user.uid);
    // changes look like {liked: {123: true}, disliked: {123: false}}
    const save = changes => F.setDoc(ref, Object.fromEntries(Object.entries(changes).map(([field, ids]) =>
      [field, Object.fromEntries(Object.entries(ids).map(([id, on]) => [id, on ? true : F.deleteField()]))])), {merge: true});
    picker = languageDialog(hidden => F.setDoc(ref, {hidden}, {merge: true}).catch(explain));  // a refused change is undone by onSnapshot
    // Marks made before signing in move into the account. They are then removed from the browser,
    // so the next person to sign in on a shared computer doesn't get them.
    const local = page.localMarks();
    page.useAccount(changes => save(changes).catch(e => { explain(e); throw e; }));
    const moving = Object.fromEntries(Object.entries(local).filter(([, ids]) => ids.length).map(([field, ids]) => [field, Object.fromEntries(ids.map(id => [id, true]))]));
    // a movie can't be both liked and disliked, so the newer choice replaces the one in the account
    for (const [field, other] of [["liked", "disliked"], ["disliked", "liked"]])
      for (const id of local[field]) (moving[other] ??= {})[id] ??= false;
    if (Object.keys(moving).length) save(moving).then(() => page.forgetLocal(local)).catch(explain);
    stop = F.onSnapshot(ref, s => {
      const hidden = s.data()?.hidden || [];
      page.showMarks(Object.fromEntries(Object.keys(local).map(field => [field, Object.keys(s.data()?.[field] || {}).map(Number)])));
      page.hideLanguages(hidden);
      picker.tick(hidden);
    }, explain);
    signedIn(user, ref);
  });
}

// Google doesn't allow its sign-in window inside a TV app, so the app keeps marks on the TV.
if (CONFIG && !new URLSearchParams(location.search).has("tv")) start().catch(() => { show(); note.textContent = "Sign-in isn't available right now."; });
