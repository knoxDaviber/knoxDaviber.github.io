// The page works without this file. It adds: the claw machine, the filter, clips on the screens, "2 days ago", and newer dates from GitHub.
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, thrifty = navigator.connection?.saveData;
const carts = $$(".cart"), strip = $(".strip");

/* walk buttons */
const row = $(".row"), walk = $(".walk");
walk.hidden = false;
for (const b of $$("button", walk)) b.onclick = () => row.scrollBy({ left: b.value * 640, behavior: calm ? "auto" : "smooth" });

/* filter: a cartridge stays if it has the word of every pressed button. A button that would leave nothing is off. */
const sift = $(".sift"), chips = $$("button", sift);
const fits = (words) => carts.filter((c) => words.every((w) => c.dataset.tags.split(" ").includes(w)));
const draw = () => {
  const on = chips.filter((c) => c.getAttribute("aria-pressed") === "true").map((c) => c.value), left = fits(on);
  for (const c of carts) c.hidden = !left.includes(c);
  for (const c of chips) c.disabled = !(c.dataset.n = fits([...new Set([...on, c.value])]).length);
};
for (const c of chips) c.onclick = () => { c.setAttribute("aria-pressed", c.getAttribute("aria-pressed") !== "true"); !calm && document.startViewTransition ? document.startViewTransition(draw) : draw(); };
sift.hidden = false; draw();

/* clips: on a computer the game pointed at plays. On a phone, the cabinet you stopped at does. */
if (!calm && !thrifty) {
  let playing;
  const stop = () => { if (playing) { playing.pause(); playing.classList.remove("on"); playing = null; } };
  const play = (a) => {
    let clip = $("video", a);
    if (clip && clip === playing) return;
    stop();
    if (!clip) {
      clip = document.createElement("video");
      clip.muted = clip.loop = clip.playsInline = true;
      clip.src = a.dataset.clip;
      clip.onplaying = () => clip.classList.add("on");
      $(".pic", a).append(clip);
    }
    playing = clip;
    clip.play().catch(() => {}); // refused or not loaded: the picture stays
  };
  let timer;
  for (const a of $$("[data-clip]")) {
    a.onpointerenter = (e) => { if (e.pointerType !== "touch") { clearTimeout(timer); timer = setTimeout(play, 120, a); } };
    a.onpointerleave = (e) => { if (e.pointerType !== "touch") { clearTimeout(timer); stop(); } };
  }
  if (matchMedia("(hover: none)").matches) {
    const seen = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { clearTimeout(timer); timer = setTimeout(play, 700, e.target); } else if (playing && e.target.contains(playing)) { clearTimeout(timer); stop(); } }, { threshold: .85 });
    for (const a of $$(".cab [data-clip]")) seen.observe(a);
  }
}

/* tickets: how long ago, counted in days */
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" });
const ago = () => {
  const words = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  for (const t of $$("time", strip)) {
    const n = Math.round((Date.parse(t.dateTime) - Date.parse(today())) / 864e5);
    let em = t.nextElementSibling;
    if (em.tagName !== "EM") t.after(em = document.createElement("em"));
    em.textContent = n > 0 ? "" : n > -14 ? words.format(n, "day") : n > -60 ? words.format(Math.round(n / 7), "week") : words.format(Math.round(n / 30), "month");
  }
};
ago();

/* newer dates: two questions to GitHub's public list, at most every six hours. If it doesn't answer, the written dates stay. */
const latest = async () => {
  const kept = JSON.parse(localStorage.getItem("arcade-dates") || "null");
  if (kept && Date.now() - kept.at < 216e5) return kept.dates;
  const ask = (p) => fetch("https://api.github.com/" + p).then((r) => r.ok ? r.json() : Promise.reject(r.status));
  const day = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" }), dates = {};
  const [repos, commits] = await Promise.all([ask("users/knoxDaviber/repos?per_page=100"), ask("repos/knoxDaviber/knoxDaviber.github.io/commits?per_page=60")]);
  for (const c of carts) {
    const r = repos.find((r) => r.name === c.dataset.repo), name = $("h3", c).textContent + ":"; // in the site's own repo, commits start with the game's name
    const last = r ? r.pushed_at : commits.find((k) => k.commit.message.startsWith(name))?.commit.committer.date;
    if (last) dates[c.dataset.id] = day(last);
  }
  localStorage.setItem("arcade-dates", JSON.stringify({ at: Date.now(), dates }));
  return dates;
};
const renew = (dates) => {
  let any = false;
  for (const c of carts) {
    const d = dates[c.dataset.id];
    if (!d || d <= c.dataset.date) continue;
    any = true;
    let t = $(`[data-id="${c.dataset.id}"]`, strip);
    if (!t) { t = strip.lastElementChild.cloneNode(true); t.className = c.className.replace("cart ", ""); t.dataset.id = c.dataset.id; $("a", t).href = $("a", c).href; $("strong", t).textContent = $("h3", c).textContent; strip.append(t); }
    $("time", t).dateTime = d;
    $("time", t).textContent = new Date(d + "T12:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    $("span", t).textContent = $("p", c).textContent; // the old news no longer fits
  }
  if (!any) return;
  const size = 6, all = [...strip.children].sort((a, b) => $("time", b).dateTime.localeCompare($("time", a).dateTime));
  strip.append(...all); for (const t of all.slice(size)) t.remove();
  ago();
};
if (!thrifty) (window.requestIdleCallback ?? setTimeout)(() => latest().then(renew).catch(() => {}));

/* the claw machine */
{
  const box = $(".claw"), glass = $(".glass"), arm = $(".arm"), cable = $(".cable"), hand = $(".hand"), grab = $(".grab"), prize = $(".prize");
  box.hidden = false; for (const a of $$('[href="#claw"]')) a.hidden = false;
  let W, H, D, x = 0, y = 0, going = false, shown = false, t0 = 0, balls = [];
  const top = 26, put = () => { arm.style.transform = `translateX(${x}px)`; cable.style.transform = `scaleY(${(y + top - 12) / 300})`; hand.style.transform = `translateY(${y + top}px)`; };
  const set = (b) => { b.el.style.transform = `translate(${b.x - D / 2}px, ${b.y - D / 2}px) rotate(${b.r}deg)`; };
  const pile = () => { // three rows, each ball sitting in the dip between two below
    W = glass.clientWidth; H = glass.clientHeight;
    const n = Math.ceil(carts.length / 3 + .34); D = Math.min(84, W / (n + .05)); glass.style.setProperty("--d", D + "px");
    const gap = (W - n * D) / (n + 1), step = D + gap; let i = 0, line = 0;
    while (i < balls.length) { const m = line % 2 ? n - 1 : n; for (let k = 0; k < m && i < balls.length; k++, i++) { const b = balls[i]; b.line = line; b.x = gap + D / 2 + k * step + (line % 2 ? step / 2 : 0); b.y = H - D / 2 - 2 - line * D * .85; b.r = (i * 47) % 50 - 25; if (!b.out) set(b); } line++; }
  };
  const fill = () => {
    for (const b of balls) b.el.remove();
    balls = carts.map((c) => ({ c, s: Math.random() })).sort((a, b) => a.s - b.s).map(({ c }) => {
      const el = document.createElement("div"), img = $("img", c).cloneNode();
      el.className = "ball " + c.className.replace("cart ", ""); img.sizes = "84px"; el.append(img); glass.append(el);
      return { c, el };
    });
    pile();
  };
  const run = (ms, f) => new Promise((ok) => { const s = performance.now(), go = (n) => { const p = Math.min(1, (n - s) / ms); f(p < .5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2); p < 1 ? requestAnimationFrame(go) : ok(); }; requestAnimationFrame(go); });
  const show = (c) => {
    const a = document.createElement("a"); a.className = "won " + c.className.replace("cart ", ""); a.href = $("a", c).href;
    const pic = $(".pic", c).cloneNode(true); $("video", pic)?.remove(); $("img", pic).sizes = "520px"; const d = document.createElement("div");
    const b = document.createElement("b"); b.textContent = "Play"; d.append($("h3", c).cloneNode(true), $("p", c).cloneNode(true), $("small", c).cloneNode(true), b); a.append(pic, d);
    const left = balls.filter((b) => !b.out).length, h = document.createElement("h2"); h.textContent = left ? "You got one!" : "That's all of them!";
    prize.replaceChildren(h, a);
    if (innerWidth <= 900) prize.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  };
  const free = (b) => !balls.some((o) => !o.out && o.line === b.line + 1 && Math.abs(o.x - b.x) < D); // nothing lying on it
  grab.onclick = async () => {
    if (going) return;
    if (balls.every((b) => b.out)) { fill(); grab.textContent = "Drop"; }
    going = true; grab.disabled = true;
    const open = balls.filter((b) => !b.out && free(b)), b = calm ? open[Math.random() * open.length | 0] : open.sort((p, q) => Math.abs(p.x - x) - Math.abs(q.x - x))[0];
    b.out = true;
    if (calm) b.el.remove();
    else {
      const from = x, down = b.y - D / 2 - 38 - top, home = W - D / 2 - 8;
      await run(200, (p) => { x = from + (b.x - from) * p; put(); });
      await run(620, (p) => { y = down * p; put(); });
      hand.classList.remove("open"); b.el.style.zIndex = 3; await new Promise((r) => setTimeout(r, 300));
      const hold = () => { put(); b.x = x; b.y = y + top + 38 + D / 2; set(b); };
      await run(620, (p) => { y = down * (1 - p); hold(); });
      const a = x; await run(120 + Math.abs(home - a) * 1.6, (p) => { x = a + (home - a) * p; hold(); });
      hand.classList.add("open"); const h = b.y;
      await run(420, (p) => { b.y = h + (H + D - h) * p * p; b.r += 4; set(b); });
      b.el.remove(); t0 = performance.now() - Math.acos(-1) * 1100; // carry on from the right-hand end
    }
    show(b.c); going = false; grab.disabled = false; grab.textContent = balls.every((b) => b.out) ? "Refill" : "Drop";
    if (!calm && shown) requestAnimationFrame(swing);
  };
  const swing = (n) => { if (going || !shown) return; x = W / 2 - Math.cos((n - t0) / 1100) * (W / 2 - D / 2 - 8); put(); requestAnimationFrame(swing); };
  new IntersectionObserver(([e]) => { const was = shown; shown = e.isIntersecting; if (shown && !balls.length) { fill(); x = W / 2; put(); } if (shown && !was && !calm && !going) requestAnimationFrame(swing); }, { rootMargin: "120px" }).observe(glass);
  let w = innerWidth; addEventListener("resize", () => { if (innerWidth !== w && balls.length && !going) { w = innerWidth; pile(); put(); } });
}
