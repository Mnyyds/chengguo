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

function fetchApi(path) {
  const res = host.fetch({
    method: "POST",
    url: site + path,
    headers: {
      "User-Agent": UA,
      "Accept": "application/json, text/plain, */*",
      "Content-Type": "application/json",
      "Origin": site,
      "Referer": site + "/search"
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

module.exports = {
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
    const html = fetchPage("/play/" + slug + "/" + ep, { referer: "/drama/" + slug });
    const url = parsePlayUrl(html);
    if (url === "") throw new Error("橙果短剧 这一集还没有播放资源");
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
};
