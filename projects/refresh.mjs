// Keeps /projects/ current. Needs Node 18 or newer and nothing else.
//   node projects/refresh.mjs           ask GitHub when each game last changed, then rebuild the page's lists from games.json
//   node projects/refresh.mjs offline   only rebuild the lists (after editing games.json by hand)
// To add a game: add it to games.json, its colours to index.html (".g-<id>"), its pictures to /shelf, then run this.
// "news" is the line on its ticket. Games without "repo" or "path" live elsewhere: write their date by hand.
import { readFileSync, writeFileSync } from "node:fs";
const at = (f) => new URL(f, import.meta.url), me = "knoxDaviber", home = `${me}.github.io`;
const games = JSON.parse(readFileSync(at("games.json"), "utf8"));
const day = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" });

if (process.argv[2] !== "offline") {
  for (const g of games) {
    if (!g.repo && !g.path) continue;
    const url = `https://api.github.com/repos/${me}/${g.repo ?? home}/commits?per_page=1${g.path ? "&path=" + g.path : ""}`;
    const res = await fetch(url, { headers: { "user-agent": "refresh" } });
    if (!res.ok) { console.warn(`${g.name}: GitHub said ${res.status}, date kept`); continue; }
    const [last] = await res.json(), d = last && day(last.commit.committer.date);
    if (d > g.date) { console.log(`${g.name}: ${g.date} -> ${d}. Its news line is gone, write a new one in games.json`); g.date = d; delete g.news; }
  }
  writeFileSync(at("games.json"), "[\n" + games.map((g) => "  " + JSON.stringify(g)).join(",\n") + "\n]\n");
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const img = (g, sizes) => /\.(svg|avif)$/.test(g.pic)
  ? `<img src="/shelf/${g.pic}" alt="" width="640" height="360" loading="lazy" decoding="async">`
  : `<img src="/shelf/${g.pic}-480.avif" srcset="/shelf/${g.pic}-480.avif 480w, /shelf/${g.pic}-960.avif 960w" sizes="${sizes}" alt="" width="960" height="540" loading="lazy" decoding="async">`;
const name = (g) => { const [f, w, h] = (g.title ?? "").split(" "); return f ? `<img src="/shelf/${f}" alt="${esc(g.name)}" width="${w}" height="${h}" loading="lazy">` : esc(g.name); };
const short = (d) => new Date(d + "T12:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

const lists = {
  cabinets: games.filter((g) => g.pick).map((g) => `
        <li class="cab g-${g.id}"><a href="${g.href}" aria-label="Play ${esc(g.name)}" aria-describedby="why-${g.id}"${g.clip ? ` data-clip="/shelf/${g.clip}"` : ""}>
          <div class="box">
            <h3 class="top name">${name(g)}</h3>
            <div class="tube"><div class="pic">${img(g, "300px")}</div></div>
            <div class="deck"><i class="stick"></i><i class="dot"></i><i class="dot"></i><b>Play</b></div>
            <div class="low"><p id="why-${g.id}">${esc(g.pick)}</p><small>${esc(g.on)}</small></div>
          </div>
        </a></li>`).join(""),
  tickets: [...games].filter((g) => g.news).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map((g) => `
        <li class="g-${g.id}" data-id="${g.id}"><a href="${g.href}"><time datetime="${g.date}">${short(g.date)}</time><strong>${esc(g.name)}</strong><span>${esc(g.news)}</span></a></li>`).join(""),
  carts: games.map((g) => `
        <li class="cart g-${g.id}" data-id="${g.id}" data-tags="${g.tags}" data-date="${g.date}"${g.repo ? ` data-repo="${g.repo}"` : ""}${g.path ? ` data-path="${g.path}"` : ""}><a href="${g.href}"${g.clip ? ` data-clip="/shelf/${g.clip}"` : ""}>
          <div class="pic">${img(g, "(max-width: 700px) 46vw, 260px")}</div>
          <h3>${esc(g.name)}</h3>
          <p>${esc(g.what)}</p>
          <small>${esc(g.on)}</small>
        </a></li>`).join(""),
};
let page = readFileSync(at("index.html"), "utf8");
for (const [k, html] of Object.entries(lists)) page = page.replace(new RegExp(`(<!-- ${k} -->)[\\s\\S]*?(\\n *<!-- /${k} -->)`), (_, a, b) => a + html + b);
page = page.replace(/(<b class="count">)\d+/g, `$1${games.length}`);
writeFileSync(at("index.html"), page);
console.log(`${games.length} games, page rebuilt`);
