const siteName = "橙果短剧";
const site = "https://11.mbghlkyl.cc";
const UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
const detailCacheKey = "cheng:detail";
const detailTtlMs = 20 * 60 * 1000;

const CATS = [
  { id: "new", name: "最近更新", path: "/", mode: "none" },
  { id: "zhenren", name: "真人短剧", path: "/zhenren", mode: "none" },
  { id: "aiduanju", name: "AI短剧", path: "/aiduanju", mode: "none" },
  { id: "manju", name: "AI漫剧", path: "/manju", mode: "none" },
  { id: "mogai", name: "AI魔改", path: "/mogai", mode: "none" },
  { id: "yuanchuang", name: "原创", path: "/yuanchuang", mode: "none" },
  { id: "browse", name: "全部作品", path: "/browse", mode: "pageN" }
];

function textOf(v) { return v === undefined || v === null ? "" : String(v); }

function truncate(t, n) {
  const a = Array.from(textOf(t));
  return a.length <= n ? textOf(t) : a.slice(0, n).join("") + "…";
}

function cleanText(t) {
  return textOf(t).replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

function fetchPage(path, options) {
  const opt = options || {};
  const res = host.fetch({
    method: "GET",
    url: site + path,
    headers: {
      "User-Agent": UA,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      "Accept-Language": "zh-CN,zh;q=0.9",
      "Referer": site + (opt.referer || "/")
    },
    timeoutMs: opt.timeoutMs || 22000,
    direct: true,
    followRedirects: true
  });
  if (!res || typeof res.body !== "string") {
    const e = new Error("橙果短剧 无响应");
    e.network = true;
    throw e;
  }
  if (res.status === 404) {
    const e = new Error("橙果短剧 没有这个页面");
    e.notFound = true;
    throw e;
  }
  if (res.status === 0 || res.status >= 500 || res.status === 403) {
    const e = new Error("橙果短剧 线路异常（HTTP " + res.status + "）");
    e.network = true;
    e.status = res.status;
    throw e;
  }
  return res.body;
}

// Nuxt 3 的 __NUXT_DATA__ 是 devalue 扁平数组：对象字段存的是数组下标
function nuxtArray(html) {
  const m = /id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(textOf(html));
  if (!m) return null;
  try {
    const arr = JSON.parse(m[1]);
    return Array.isArray(arr) ? arr : null;
  } catch (e) {
    return null;
  }
}

function resolver(arr) {
  const special = { ShallowReactive: 1, Reactive: 1, Ref: 1, ShallowRef: 1, ShallowReactiveRef: 1 };
  function walk(idx, depth) {
    if (typeof idx !== "number" || !isFinite(idx) || idx < 0 || idx >= arr.length || depth > 8) return null;
    const v = arr[idx];
    if (Array.isArray(v)) {
      if (v.length > 0 && typeof v[0] === "string" && special[v[0]]) return walk(v[1], depth + 1);
      return v.map((x) => (typeof x === "number" ? walk(x, depth + 1) : x));
    }
    if (v && typeof v === "object") {
      const o = {};
      for (const k in v) o[k] = typeof v[k] === "number" ? walk(v[k], depth + 1) : v[k];
      return o;
    }
    return v;
  }
  return (idx) => walk(idx, 0);
}

function isDramaNode(v) {
  return v && typeof v === "object" && !Array.isArray(v) && "slug" in v && "title" in v && "cover" in v;
}

function parseDramas(html) {
  const arr = nuxtArray(html);
  if (!arr) return [];
  const r = resolver(arr);
  const out = [];
  const seen = new Set();
  for (const node of arr) {
    if (!isDramaNode(node)) continue;
    const slug = r(node.slug);
    if (typeof slug !== "string" || slug === "" || seen.has(slug)) continue;
    seen.add(slug);
    const cov = r(node.cover) || {};
    const ch = r(node.channel) || {};
    out.push({
      slug: slug,
      title: cleanText(r(node.title)) || slug,
      cover: textOf(cov.url || cov.fallback_url || ""),
      channel: cleanText(ch.name),
      eps: Number(r(node.published_episode_count) || r(node.total_episode_count) || 0),
      total: Number(r(node.total_episode_count) || 0),
      heat: Number(r(node.display_heat_7d) || r(node.heat_7d) || 0)
    });
  }
  return out;
}

function parseDramaDetail(html, slug) {
  const arr = nuxtArray(html);
  if (!arr) return null;
  const r = resolver(arr);
  for (const node of arr) {
    if (!isDramaNode(node)) continue;
    if (r(node.slug) !== slug) continue;
    const cov = r(node.cover) || {};
    const ch = r(node.channel) || {};
    const tags = (r(node.tags) || []).map((t) => (t && t.name ? t.name : "")).filter((t) => t !== "");
    const eps = Number(r(node.total_episode_count) || r(node.published_episode_count) || 0);
    return {
      slug: slug,
      title: cleanText(r(node.title)) || slug,
      cover: textOf(cov.url || cov.fallback_url || ""),
      channel: cleanText(ch.name),
      intro: cleanText(r(node.intro)),
      tags: tags,
      eps: eps,
      status: textOf(r(node.serial_status)),
      heat: Number(r(node.heat_7d) || 0)
    };
  }
  return null;
}

function parsePlayUrl(html) {
  const arr = nuxtArray(html);
  if (arr) {
    const r = resolver(arr);
    for (const node of arr) {
      if (!node || typeof node !== "object" || Array.isArray(node) || !("source_url" in node)) continue;
      const u = r(node.source_url);
      if (typeof u === "string" && /^https?:\/\/[^\s"]+\.m3u8/i.test(u)) return u;
    }
  }
  const m = /https:\\u002F\\u002F[^"\\]*?\.m3u8[^"]*/.exec(textOf(html)) || /https:\/\/[^"'\s]+?\.m3u8[^"'\s]*/.exec(textOf(html));
  return m ? m[0].replace(/\\u002F/g, "/") : "";
}


// 站内 API 的响应是 AES-128-CBC/Pkcs7 + Base64，密钥是站点前端内置常量
const apiKey = "2acf7e91e9864673";
const apiIv = "1c29882d3ddfcfd6";

function decryptApiPayload(b64) {
  if (typeof b64 !== "string" || b64 === "") return null;
  const buf = host.aesCbcDecrypt(host.utf8Encode(apiKey), host.utf8Encode(apiIv), host.base64Decode(b64.replace(/ /g, "+")));
  const text = host.utf8Decode(buf).replace(/[\u0000-\u0010]+$/g, "");
  try {
    return JSON.parse(text);
  } catch (e) {
    const i = text.indexOf("{");
    const j = text.lastIndexOf("}");
    if (i >= 0 && j > i) {
      try { return JSON.parse(text.slice(i, j + 1)); } catch (e2) { return null; }
    }
    return null;
  }
}

function fetchApi(path, refererPath) {
  const res = host.fetch({
    method: "POST",
    url: site + path,
    headers: {
      "User-Agent": UA,
      "Accept": "application/json, text/plain, */*",
      "Content-Type": "application/json",
      "Origin": site,
      "Referer": site + (refererPath || "/search")
    },
    body: "{}",
    timeoutMs: 20000,
    direct: true
  });
  if (!res || res.status !== 200 || typeof res.body !== "string") {
    const e = new Error("橙果短剧 接口异常（HTTP " + (res ? res.status : 0) + "）");
    e.network = true;
    throw e;
  }
  let parsed;
  try {
    parsed = JSON.parse(res.body);
  } catch (e) {
    return null;
  }
  if (!parsed || parsed.errcode !== 0) return null;
  return typeof parsed.data === "string" ? decryptApiPayload(parsed.data) : parsed.data;
}

function apiDramaToItem(d) {
  if (!d || typeof d !== "object" || !d.slug) return null;
  return {
    slug: String(d.slug),
    title: cleanText(d.title) || String(d.slug),
    cover: textOf(d.cover || d.cover_fallback_url || ""),
    channel: textOf(d.channel),
    eps: Number(d.total_episodes || 0),
    total: Number(d.total_episodes || 0),
    heat: Number(d.heat || 0)
  };
}

function toDrama(d) {
  const sub = [d.channel, d.eps ? ("更新至 " + d.eps + " 集") : ""].filter((v) => v !== "").join(" · ");
  return {
    id: host.dramaId(d.slug),
    source: host.source,
    sourceId: d.slug,
    title: truncate(d.title, 200),
    name: truncate(d.title, 200),
    desc: sub,
    intro: sub,
    cover: d.cover,
    coverUrl: d.cover,
    channelName: siteName,
    episodeCount: d.eps || 1,
    totalEpisode: d.total || d.eps || 1
  };
}

function categoryFor(id) {
  const key = textOf(id).trim();
  if (key === "") return CATS[0];
  for (const c of CATS) if (c.id === key || c.name === key) return c;
  return null;
}

function listPath(cat, page) {
  if (cat.mode === "pageN") return cat.path + (page > 1 ? "/page-" + page : "");
  return cat.path;
}

function assertPage(page) {
  const n = Math.floor(Number(page));
  if (!isFinite(n) || n < 1 || n > 200) throw new Error("橙果短剧 页码无效");
  return n;
}

function assertSlug(slug) {
  const s = textOf(slug).trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,64}$/.test(s)) throw new Error("橙果短剧 内容 ID 无效");
  return s;
}


// 宿主传进来的选集信息各版本不一致，这里把所有可能来源都试一遍
function pickEpisode(task) {
  const ch = task && task.chapter;
  const cands = [];
  if (ch && typeof ch === "object") {
    cands.push(ch.currentEpisode, ch.episodeNumber, ch.number, ch.episode, ch.index, ch.ep, ch.sort, ch.id, ch.chapterId, ch.pageUrl, ch.name, ch.title);
  } else if (ch !== undefined && ch !== null) {
    cands.push(ch);
  }
  if (task && typeof task === "object") {
    cands.push(task.chapterId, task.episode, task.ep, task.episodeNumber, task.index, task.pageUrl);
  }
  for (let i = 0; i < cands.length; i++) {
    const v = cands[i];
    if (v === undefined || v === null || v === "") continue;
    if (typeof v === "object") continue;
    const str = String(v);
    let m = /#\s*(\d{1,4})\s*$/.exec(str);
    if (m) return Number(m[1]);
    m = /\/play\/[^/]+\/(\d{1,4})/.exec(str);
    if (m) return Number(m[1]);
    m = /第\s*(\d{1,4})\s*集/.exec(str);
    if (m) return Number(m[1]);
    m = /^(\d{1,4})$/.exec(str);
    if (m) return Number(m[1]);
  }
  return 1;
}

function assertEp(n) {
  const v = Math.floor(Number(n));
  if (!isFinite(v) || v < 1 || v > 999) throw new Error("橙果短剧 集数无效");
  return v;
}

// 封面是 AES-128-CBC/Pkcs7 加密图（cover.encrypted=true，pic.tukqxb.cn 返回 binary/octet-stream 非明文 JPEG/PNG），
// 站点前端用 media_key/media_iv 解密后显示；api1 无 coverDecrypt 故封面不加载，升 api2 并声明该能力。
const coverKeyHex = "66356439363564663735333336323730"; // f5d965df75336270
const coverIvHex = "39376236303339346162633266626531"; // 97b60394abc2fbe1

// 橙果网页端只放行靠前集数，后续集 media.source_url 为空、web_playable=false、action=download_app
// （实测《骚侄女沈佳佳》第3/4集及多部剧尾集均如此，换镜像域名/访客token都一样）。
// 锁定集依次切黄柚/柚子/绿果同名剧源。抽查54部471集发现：备用源片名常有标点差异
// （熟人局_… vs 熟人局：…）、完整片名搜索常返回0结果需截断关键词、个别剧黄柚没有但柚子/绿果有。
const fallbackSite = "https://mydju.cc";
const youziSite = "https://youzidj.com";
const lvguoSite = "https://www.lvguodj.com";

function fetchRaw(url, options) {
const opt = options || {};
try {
const res = host.fetch({
method: opt.method || "GET",
url: url,
headers: Object.assign({
"User-Agent": UA,
"Accept": opt.accept || "text/html,application/vnd.apple.mpegurl,application/json,*/*;q=0.8",
"Accept-Language": "zh-CN,zh;q=0.9",
"Referer": opt.referer || fallbackSite + "/"
}, opt.headers || {}),
body: opt.body,
timeoutMs: opt.timeoutMs || 22000,
direct: true,
followRedirects: true
});
return res && typeof res.body === "string"? res: null;
} catch (e) {
return null;
}
}

function fetchExternal(url, referer) {
const res = fetchRaw(url, { referer: referer});
if (!res || res.status!== 200) return "";
return res.body;
}

// 标题归一化：只用于比较/搜索，不改展示。去标点空格下划线，统一大小写。
function normalizeTitle(t) {
return cleanText(t).toLowerCase().replace(/[\s_·・:：,，.。!！?？\-—~～'"“”‘’()（）\[\]\/\\|]/g, "");
}

function editDistance(a, b) {
const m = a.length, n = b.length;
if (m === 0) return n;
if (n === 0) return m;
let prev = [];
for (let j = 0; j <= n; j++) prev[j] = j;
for (let i = 1; i <= m; i++) {
const cur = [i];
for (let j = 1; j <= n; j++) {
cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1]? 0: 1));
}
prev = cur;
}
return prev[n];
}

function titleScore(title, candTitle) {
const a = normalizeTitle(title), b = normalizeTitle(candTitle);
if (a === "" || b === "") return 0;
if (a === b) return 1;
const sim = 1 - editDistance(a, b) / Math.max(a.length, b.length);
// 一方包含另一方（如少了“个/的”）给高分，但长度差太大不算
const contain = (a.indexOf(b) >= 0 || b.indexOf(a) >= 0)? Math.min(a.length, b.length) / Math.max(a.length, b.length): 0;
return Math.max(sim, contain);
}

// 从候选里挑唯一最佳：归一化相等直接接受；否则按长度定阈值且与第二名拉开差距，防错剧。
function pickBest(title, cands) {
const scored = cands.map((c) => ({ c: c, score: titleScore(title, c.title)}))
.sort((x, y) => y.score - x.score);
if (scored.length === 0 || scored[0].score <= 0) return null;
if (scored[0].score >= 0.999) return scored[0].c;
const len = normalizeTitle(title).length;
const threshold = len >= 10? 0.85: (len >= 6? 0.88: 0.95);
const margin = scored.length > 1? scored[0].score - scored[1].score: 1;
if (scored[0].score >= threshold && margin >= 0.05) return scored[0].c;
return null;
}

// 搜索词渐进：全名 -> 归一化 -> 主标题 -> 前8/6/4字（最多5次，防限流）
function searchKeywords(title) {
const t = cleanText(title);
const norm = normalizeTitle(t);
const main = cleanText(t.split(/[:：·_]/)[0]);
const out = [];
const push = (k) => { if (k && out.indexOf(k) < 0 && out.length < 5) out.push(k);};
push(t);
push(main);
if (norm.length > 8) push(norm.slice(0, 8));
if (norm.length > 6) push(norm.slice(0, 6));
if (norm.length > 4) push(norm.slice(0, 4));
return out;
}

function fallbackHuangyou(title, ep) {
const seen = {};
const cands = [];
for (const kw of searchKeywords(title)) {
const html = fetchExternal(fallbackSite + "/videos.html?keyword=" + encodeURIComponent(kw));
if (html === "") continue;
const cardRe = /href="\/video\/([A-Za-z0-9-]+)\.html"[^>]*data-az-card="(\d+)"[\s\S]{0,600}?alt="([^"]*)"/g;
let m;
while ((m = cardRe.exec(html))!== null) {
if (seen[m[2]]) continue;
seen[m[2]] = 1;
cands.push({ slug: m[1], videoId: m[2], title: cleanText(m[3])});
}
if (pickBest(title, cands)) break;
}
const picked = pickBest(title, cands);
if (!picked) return null;
const pageUrl = fallbackSite + "/video/" + picked.slug + "/episode-" + ep + ".html";
const playlistUrl = fallbackSite + "/api/m3u8/playlist?video_id=" + picked.videoId + "&seq=" + ep;
const playlist = fetchExternal(playlistUrl, pageUrl);
if (playlist.indexOf("#EXTM3U") < 0 || playlist.indexOf("#EXTINF") < 0) return null;
return { url: playlistUrl, playlist: playlist, referer: pageUrl};
}

function cookieFromRes(res) {
const h = (res && res.headers) || {};
let raw = h["set-cookie"] || h["Set-Cookie"] || "";
if (Array.isArray(raw)) raw = raw.join("\n");
const parts = [];
const re = /(?:^|\n|,)\s*([A-Za-z0-9_-]+=[^;,\n]+)/g;
let m;
while ((m = re.exec(String(raw)))!== null) {
if (/^(expires|path|domain|max-age|samesite|secure|httponly)=/i.test(m[1])) continue;
parts.push(m[1].trim());
}
return parts.join("; ");
}

function fallbackYouzi(title, ep) {
const seen = {};
const cands = [];
for (const kw of searchKeywords(title)) {
const html = fetchExternal(youziSite + "/search/?q=" + encodeURIComponent(kw), youziSite + "/");
if (html === "") continue;
const chunks = html.split(/<article[^>]+class="[^"]*drama-card[^"]*"/);
for (let i = 1; i < chunks.length; i++) {
const link = chunks[i].match(/href="[^"]*\/(dramas|ai-adult|ai-face-swap)\/([a-z0-9][a-z0-9-]*)\/"/i);
if (!link || link[1]!== "dramas") continue;
if (seen[link[2]]) continue;
const aria = chunks[i].match(/aria-label="查看详情：([^"]+)"/);
const alt = chunks[i].match(/alt="([^"]+?)(?:海报)?"/);
seen[link[2]] = 1;
cands.push({ slug: link[2], title: cleanText(aria? aria[1]: (alt? alt[1]: ""))});
}
if (pickBest(title, cands)) break;
}
const picked = pickBest(title, cands);
if (!picked) return null;
// 详情页找第 ep 集链接（多季按出现顺序）
const detailHtml = fetchExternal(youziSite + "/dramas/" + picked.slug + "/", youziSite + "/");
if (detailHtml === "") return null;
const epLinks = [];
const seenEp = {};
const epRe = /href="([^"]*\/dramas\/[a-z0-9-]+\/season-(\d+)\/episode-(\d+)\/)"/g;
let m;
while ((m = epRe.exec(detailHtml))!== null) {
const key = m[2] + "-" + m[3];
if (seenEp[key]) continue;
seenEp[key] = 1;
epLinks.push({ path: m[1], season: Number(m[2]), ep: Number(m[3])});
}
epLinks.sort((a, b) => a.season - b.season || a.ep - b.ep);
let epPath = "";
if (epLinks.length >= ep) epPath = epLinks[ep - 1].path;
else if (epLinks.length === 0) epPath = "/dramas/" + picked.slug + "/season-1/episode-" + ep + "/";
else return null; // 柚子还没更到这一集
const pageUrl = epPath.indexOf("http") === 0? epPath: youziSite + epPath;
const pageHtml = fetchExternal(pageUrl, youziSite + "/dramas/" + picked.slug + "/");
const vid = (pageHtml.match(/data-video="([A-Za-z0-9-]{8,64})"/) || [])[1] || "";
if (!vid) return null;
const boot = fetchRaw(youziSite + "/api/account/bootstrap", {
method: "POST", body: "{}", referer: pageUrl,
headers: { "Content-Type": "application/json", "Origin": youziSite}
});
const cookie = cookieFromRes(boot);
const grantRes = fetchRaw(youziSite + "/api/playback/" + vid + "?mode=native&startup=1", {
method: "POST", body: "{}", referer: pageUrl,
headers: { "Content-Type": "application/json", "Origin": youziSite, "Cookie": cookie}
});
if (!grantRes || grantRes.status!== 200) return null;
let grant = null;
try { grant = JSON.parse(grantRes.body);} catch (e) { return null;}
if (!grant ||!grant.url) return null;
let url = grant.url.indexOf("http") === 0? grant.url: youziSite + grant.url;
let playlist = "";
if (Array.isArray(grant.startup)) {
for (const entry of grant.startup) {
if (entry && entry.text && entry.text.indexOf("#EXTINF") >= 0) {
playlist = entry.text;
if (entry.url) url = entry.url.indexOf("http") === 0? entry.url: youziSite + entry.url;
break;
}
}
}
return { url: url, playlist: playlist, referer: pageUrl, cookie: cookie, origin: youziSite};
}

function fallbackLvguo(title, ep) {
const seen = {};
const cands = [];
for (const kw of searchKeywords(title)) {
const res = fetchRaw(lvguoSite + "/api/v1/dramas?page=1&limit=24&q=" + encodeURIComponent(kw), {
referer: lvguoSite + "/", accept: "application/json"
});
if (!res || res.status!== 200) continue;
let data = null;
try { data = JSON.parse(res.body);} catch (e) { continue;}
const list = (data && data.data && (data.data.items || data.data.dramas)) || (data && data.data) || [];
if (!Array.isArray(list)) continue;
for (const d of list) {
if (!d || d.id === undefined || seen[d.id]) continue;
seen[d.id] = 1;
cands.push({ id: d.id, title: cleanText(d.title)});
}
if (pickBest(title, cands)) break;
}
const picked = pickBest(title, cands);
if (!picked) return null;
const detRes = fetchRaw(lvguoSite + "/api/v1/dramas/" + picked.id, {
referer: lvguoSite + "/", accept: "application/json"
});
if (!detRes || detRes.status!== 200) return null;
let det = null;
try { det = JSON.parse(detRes.body);} catch (e) { return null;}
const episodes = ((det && det.data && det.data.episodes) || []).slice()
.sort((a, b) => Number(a.episode_number || 0) - Number(b.episode_number || 0));
if (episodes.length < ep) return null;
const episodeId = episodes[ep - 1].id;
const tokenRes = fetchRaw(lvguoSite + "/api/v1/age/confirm", {
method: "POST", body: "{}", referer: lvguoSite + "/",
headers: { "Content-Type": "application/json"}, accept: "application/json"
});
let token = "";
try { token = JSON.parse(tokenRes.body).data.token || "";} catch (e) { token = "";}
if (!token) return null;
const playRes = fetchRaw(lvguoSite + "/api/v1/dramas/" + picked.id + "/episodes/" + episodeId + "/play-url", {
referer: lvguoSite + "/", accept: "application/json",
headers: { "X-Age-Token": token}
});
if (!playRes || playRes.status!== 200) return null;
let play = null;
try { play = JSON.parse(playRes.body);} catch (e) { return null;}
const url = play && play.data && play.data.url? String(play.data.url).replace(/&amp;/g, "&"): "";
if (!/^https?:\/\//.test(url)) return null;
return { url: url, playlist: "", referer: lvguoSite + "/"};
}

function fallbackPlayUrl(title, ep) {
const t = cleanText(title);
if (t === "") return null;
return fallbackHuangyou(t, ep) || fallbackYouzi(t, ep) || fallbackLvguo(t, ep);
}

// 原源 m3u8 探活：抽查发现个别集地址返回但节点连接失败，探活不过就切备用源
function m3u8Alive(url) {
const res = fetchRaw(url, { referer: site + "/", timeoutMs: 12000});
return!!res && res.status === 200 && res.body.indexOf("#EXTM3U") >= 0;
}

module.exports = {
  coverDecrypt(address) {
    const u = textOf(address);
    if (!/tukqxb\.cn\//i.test(u) && !/\/upload_01\//.test(u)) return null;
    return { type: "aes-cbc", key: coverKeyHex, iv: coverIvHex, padding: "pkcs7" };
  },

  categories() {
    return CATS.map((c) => ({ id: c.id, name: c.name }));
  },

  validCategory(id) {
    return !!categoryFor(textOf(id).trim());
  },

  catalogPage(page, category) {
    const current = assertPage(page);
    const cat = categoryFor(category);
    if (!cat) throw new Error("橙果短剧 分类无效");
    const html = fetchPage(listPath(cat, current), { referer: cat.path });
    const list = parseDramas(html);
    if (list.length === 0) throw new Error("橙果短剧 这一页没有内容");
    return { items: list.map(toDrama), hasMore: cat.mode === "pageN" && list.length >= 20 };
  },

  search(page, query) {
    const current = assertPage(page);
    const q = textOf(query).trim();
    if (q === "" || Array.from(q).length > 60) throw new Error("橙果短剧 搜索词无效");
    const data = fetchApi("/api/v1/search?q=" + encodeURIComponent(q) + "&page=" + current);
    if (!data) throw new Error("橙果短剧 搜索接口返回异常");
    const raw = (data.data && Array.isArray(data.data.dramas)) ? data.data.dramas : (Array.isArray(data.dramas) ? data.dramas : []);
    const list = raw.map(apiDramaToItem).filter((v) => v !== null);
    if (list.length === 0) throw new Error("橙果短剧 没有搜到内容");
    return { items: list.map(toDrama), hasMore: list.length >= 20 };
  },

  detail(sourceId) {
    const slug = assertSlug(sourceId);
    const html = fetchPage("/drama/" + slug, { referer: "/drama/" + slug });
    const info = parseDramaDetail(html, slug) || (parseDramas(html)[0] || null);
    if (!info) throw new Error("橙果短剧 详情解析失败");
    const total = info.eps || 1;
    const desc = [info.channel, info.status === "completed" ? "已完结" : "连载中", info.heat ? info.heat + " 热度" : ""].filter((v) => v !== "").join(" · ");
    const chapters = [];
    for (let n = 1; n <= Math.min(total, 999); n++) {
      chapters.push({
        id: host.chapterId(slug, n),
        source: host.source,
        title: "第 " + n + " 集",
        name: "第 " + n + " 集",
        currentEpisode: n,
        episodeNumber: n,
        index: n,
        pageUrl: site + "/play/" + slug + "/" + n
      });
    }
    return {
      drama: {
        id: host.dramaId(slug),
        source: host.source,
        sourceId: slug,
        title: truncate(info.title, 200),
        name: truncate(info.title, 200),
        desc: desc,
        intro: info.intro || desc,
        cover: info.cover,
        coverUrl: info.cover,
        channelName: siteName,
        episodeCount: chapters.length,
        totalEpisode: chapters.length,
        tags: info.tags
      },
      chapters: chapters
    };
  },

  resolveMedia(task) {
    const dramaId = textOf(task && task.dramaId).trim();
    const sep = dramaId.indexOf(":");
    const slug = assertSlug(sep < 0 ? "" : dramaId.slice(sep + 1));
    const ep = Math.max(1, Math.min(pickEpisode(task), 999));
    // 优先走站点官方播放接口（与前端一致），拿不到再解析播放页
    let url = "";
    let title = "";
    try {
      const data = fetchApi("/api/v1/dramas/" + slug + "/episodes/" + ep, "/play/" + slug + "/" + ep);
      const d = data && data.data ? data.data : data;
      if (d && d.drama) title = cleanText(d.drama.title);
      if (d && d.media && typeof d.media.source_url === "string" && /^https?:\/\//.test(d.media.source_url)) {
        url = d.media.source_url;
      }
    } catch (e) { /* 接口异常时继续走页面解析 */ }
    if (url === "") {
      try {
        const html = fetchPage("/play/" + slug + "/" + ep, { referer: "/drama/" + slug });
        url = parsePlayUrl(html);
        if (title === "") {
          const info = parseDramaDetail(html, slug);
          if (info) title = info.title;
        }
      } catch (e) { /* 页面也拿不到时走备用源 */ }
    }
    if (url !== "" && m3u8Alive(url)) {
      return host.prepareWebMedia({
        id: host.chapterId(slug, ep),
        episode: ep,
        url: url,
        referer: site + "/",
        kind: "hls",
        headers: { "Referer": site + "/", "User-Agent": UA },
        variants: [{ id: host.chapterId(slug, ep), url: url, referer: site + "/", kind: "hls", quality: 0 }]
      }, siteName);
    }
    // 这一集被站点锁成 APP 专属（web_playable=false），切黄柚同名源
    if (title === "") {
      try {
        const data = fetchApi("/api/v1/dramas/" + slug, "/drama/" + slug);
        const d = data && data.data ? data.data : data;
        if (d) title = cleanText(d.title);
      } catch (e) { /* 忽略，下面统一报错 */ }
    }
    const fb = fallbackPlayUrl(title, ep);
    if (fb) {
      const media = {
        id: host.chapterId(slug, ep),
        episode: ep,
        url: fb.url,
        playlist: fb.playlist,
        referer: fb.referer,
        kind: "hls",
        headers: fb.cookie
          ? { "Referer": fb.referer, "User-Agent": UA, "Cookie": fb.cookie }
          : { "Referer": fb.referer, "User-Agent": UA },
        credentials: fb.cookie
          ? { cookie: fb.cookie, referer: fb.referer, origin: fb.origin || "", userAgent: UA }
          : undefined,
        variants: [{ id: host.chapterId(slug, ep), url: fb.url, referer: fb.referer, kind: "hls", quality: 0 }]
      };
      const prepared = host.prepareWebMedia(media, siteName);
      // prepareWebMedia 可能重拉并覆盖 playlist，拉不到时把内嵌列表补回去
      if (prepared && !prepared.playlist) {
        prepared.playlist = fb.playlist;
        prepared.url = fb.url;
      }
      return prepared || media;
    }
    if (url !== "") {
      return host.prepareWebMedia({
        id: host.chapterId(slug, ep),
        episode: ep,
        url: url,
        referer: site + "/",
        kind: "hls",
        headers: { "Referer": site + "/", "User-Agent": UA },
        variants: [{ id: host.chapterId(slug, ep), url: url, referer: site + "/", kind: "hls", quality: 0 }]
      }, siteName);
    }
    throw new Error("橙果短剧 这一集站点锁为 APP 专属，备用源也没有这一集");
  }
};
