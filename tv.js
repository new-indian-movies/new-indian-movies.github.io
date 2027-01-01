// Remote-control mode, loaded by page.js only when the address ends in ?tv (the Samsung TV app in tv-app/).
// Arrows move between controls, OK selects, Back closes, returns to the top, then leaves the app.
(() => {
  const OPENS = new URLSearchParams(location.search).get("tv") === "2";  // version 1.1 of the TV app can open other apps
  const BACK = [10009, 27], DONE = 65376, CANCEL = 65385;  // 27 is Esc, for trying this on a computer
  document.head.append(el("style", {textContent: `
    html{font-size:22px}body{font-size:1.05rem;overflow-x:hidden}.wrap{max-width:none;padding:0 72px}
    #list{grid-template-columns:repeat(3,minmax(0,1fr));gap:34px}
    .cast li{flex-basis:118px}.cast .face{width:118px;height:148px;border-radius:59px 59px 8px 8px}
    .lead .poster,.lead .wrap{--w:330px}.lead .poster{width:330px}.lead .wrap{grid-template-columns:minmax(0,1fr) 330px}
    .spotify,#more,#whatsnew,.ways{display:none!important}a{pointer-events:none;text-decoration:none!important}${OPENS ? "a.service{pointer-events:auto}" : ""}
    #tvnote{position:fixed;left:50%;bottom:60px;transform:translateX(-50%);z-index:10;padding:18px 32px;background:var(--card);border:2px solid var(--gold);border-radius:12px;font-size:1.3rem;max-width:80vw;text-align:center}
    :focus,:focus-visible{outline:5px solid var(--gold);outline-offset:5px}
    .cast:focus,.cast:focus-visible{outline-offset:-5px}
    #tvmenu{position:fixed;inset:0;z-index:9;display:grid;place-items:center;background:#000b}
    #tvmenu div{display:grid;gap:14px;min-width:520px;max-height:90vh;overflow:auto;padding:28px;background:var(--card);border-radius:16px}
    #tvmenu button{font-size:1.2rem;text-align:left;padding:10px 24px;border-color:var(--line)}
    #tvmenu button[aria-checked=true]{color:var(--gold)}`}));
  const search = $("q");
  search.readOnly = true;  // otherwise the TV keyboard opens whenever the highlight passes over it
  search.placeholder = "Search: press OK to type";
  let menu = null, opening = 0;

  const visible = e => e.getClientRects().length > 0;
  const controls = () => [...(menu || document).querySelectorAll(`#q,select,button,summary,.cast${OPENS ? ",a.service" : ""}`)].filter(e => visible(e) && !e.disabled);
  function go(e) {
    e.focus({preventScroll: true});
    e.scrollIntoView({block: "center", inline: "nearest"});
    if (!$("more").hidden && document.documentElement.scrollHeight - scrollY - innerHeight < 1600) more();
  }
  function firstOnScreen() {
    return controls().find(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }) || controls()[0];
  }
  function next(from, way) {
    const a = from.getBoundingClientRect(), sideways = way === "ArrowLeft" || way === "ArrowRight";
    let best = null, least = Infinity;
    for (const e of controls()) {
      if (e === from) continue;
      const b = e.getBoundingClientRect();
      const ahead = {ArrowUp: a.top - b.bottom, ArrowDown: b.top - a.bottom, ArrowLeft: a.left - b.right, ArrowRight: b.left - a.right}[way];
      const aside = sideways ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
      if (ahead < -4 || (sideways && aside > 300)) continue;
      const score = ahead + 3 * aside;
      if (score < least) { least = score; best = e; }
    }
    return best;
  }

  function openMenu(select) {
    menu = el("div", {id: "tvmenu"});
    const box = el("div");
    box.setAttribute("role", "menu");
    box.setAttribute("aria-label", select.getAttribute("aria-label"));
    for (const o of select.options) {
      const b = el("button", {type: "button", textContent: o.textContent});
      b.setAttribute("role", "menuitemradio");
      b.setAttribute("aria-checked", o.selected);
      b.onclick = () => { select.value = o.value; closeMenu(select); select.dispatchEvent(new Event("input")); };
      box.append(b);
    }
    menu.append(box);
    menu.back = () => closeMenu(select);
    document.body.append(menu);
    go(box.children[Math.max(0, select.selectedIndex)]);
  }
  function closeMenu(select) { menu.remove(); menu = null; go(select); }
  function type(on) { search.readOnly = !on; search.blur(); search.focus({preventScroll: true}); }

  function back() {
    if (menu) menu.back();
    else if (!search.readOnly) type(false);
    else if (scrollY > 300) { scrollTo(0, 0); document.activeElement.blur(); }
    else parent.postMessage("exit", "*");
  }
  addEventListener("keydown", e => {
    const at = document.activeElement, typing = at === search && !search.readOnly;
    if (BACK.includes(e.keyCode) || (typing && e.keyCode === CANCEL)) { e.preventDefault(); back(); return; }
    if (typing) {
      if (e.key === "Enter" || e.keyCode === DONE || e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); type(false); }
      return;
    }
    if (e.key === "Enter") {
      if (at.matches("select")) { e.preventDefault(); openMenu(at); }
      else if (at === search) { e.preventDefault(); type(true); }
      return;  // buttons and Story react to Enter by themselves
    }
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    if (!controls().includes(at)) { const f = firstOnScreen(); if (f) go(f); return; }
    if (at.matches(".cast") && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {  // look through the actors first
      const was = at.scrollLeft;
      at.scrollLeft += e.key === "ArrowRight" ? 260 : -260;
      if (at.scrollLeft !== was) return;
    }
    const to = next(at, e.key);
    if (to) go(to);
    else if (!menu) scrollBy(0, e.key === "ArrowDown" ? 400 : e.key === "ArrowUp" ? -scrollY : 0);
  });
  function say(text) {
    $("tvnote")?.remove();
    const note = el("div", {id: "tvnote", textContent: text});
    note.setAttribute("role", "status");
    document.body.append(note);
    setTimeout(() => note.remove(), 6000);
  }
  // Links can't open inside the app. Service buttons ask it to open that service's own app, with the movie's id if there is one.
  addEventListener("click", e => {
    const a = e.target.closest("a");
    if (!a) return;
    e.preventDefault();
    if (!OPENS || !a.matches(".service")) return;
    const id = a.href.match(/\/detail\/(amzn1\.dv\.gti\.[\w-]+)/) || a.href.match(/netflix\.com\/title\/(\d+)/);
    const open = () => { opening = 0; parent.postMessage({open: a.textContent, id: id ? id[1] : ""}, "*"); };
    if (opening) return;  // OK pressed twice
    // Only Prime Video goes straight to the movie, so for the rest leave time to read what to search for
    if (id && a.matches(".prime")) { say(`Opening ${a.textContent}…`); open(); return; }
    say(`Opening ${a.textContent}. Search for “${a.closest(".movie, .lead").querySelector("h2").textContent}”.`);
    opening = setTimeout(open, 3000);
  }, true);
  addEventListener("message", e => {
    if (e.source === parent && e.data?.failed) say("That app couldn't be opened. Check that it is installed on this TV.");
  });
  parent.postMessage("ready", "*");
})();
