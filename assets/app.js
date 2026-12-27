(() => {
  "use strict";

  const REPO = "supergem3000/sunxiaochuan-crimes";
  const BRANCH = "main";
  const IS_LOCAL =
    location.hostname === "localhost" ||
    location.hostname === "127.0.0.1" ||
    location.protocol === "file:";

  const DATA_BASES = IS_LOCAL
    ? ["./data"]
    : [
        `https://cdn.jsdelivr.net/gh/${REPO}@${BRANCH}/data`,
        `https://fastly.jsdelivr.net/gh/${REPO}@${BRANCH}/data`,
        `https://raw.githubusercontent.com/${REPO}/${BRANCH}/data`,
      ];

  const INITIAL_DAYS_BATCH = 7;

  const root = document.getElementById("crimes-root");
  const dateNav = document.getElementById("date-nav");
  const headerMeta = document.getElementById("header-meta");
  const themeBtn = document.getElementById("theme-toggle");

  let manifest = null;
  let activeBase = null;
  let selectedDate = "all";
  let visibleDayCount = INITIAL_DAYS_BATCH;
  const dayCache = new Map();

  function safeUrl(raw) {
    try {
      const u = new URL(raw);
      return u.protocol === "https:" || u.protocol === "http:" ? u.href : "#";
    } catch {
      return "#";
    }
  }

  function formatDateZh(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const wk = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][dt.getUTCDay()];
    return `${y} 年 ${String(m).padStart(2, "0")} 月 ${String(d).padStart(2, "0")} 日 · ${wk}`;
  }

  async function fetchWithTimeout(url, ms = 6000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchDataJson(relPath) {
    const bases = activeBase
      ? [activeBase, ...DATA_BASES.filter((b) => b !== activeBase)]
      : DATA_BASES;
    let lastErr = null;
    for (const base of bases) {
      try {
        const data = await fetchWithTimeout(`${base}/${relPath}`);
        activeBase = base;
        return data;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error("无法获取数据");
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    themeBtn.textContent = theme === "dark" ? "宣纸模式" : "夜审模式";
  }

  function initTheme() {
    const saved = localStorage.getItem("czl-theme");
    const initial =
      saved === "dark" || saved === "light"
        ? saved
        : window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    applyTheme(initial);
    themeBtn.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      localStorage.setItem("czl-theme", next);
      applyTheme(next);
    });
  }

  async function loadDay(date) {
    if (dayCache.has(date)) return dayCache.get(date);
    const raw = await fetchDataJson(`crimes/${date}.json`);
    let newerCount = 0;
    for (const d of manifest.days) {
      if (d.date > date) newerCount += d.count;
    }
    const items = raw
      .map((item, i) => ({
        ...item,
        date,
        no: manifest.total - newerCount - (raw.length - 1 - i),
      }))
      .reverse();
    dayCache.set(date, items);
    return items;
  }

  function renderDateNav() {
    if (!manifest || manifest.days.length <= 1) {
      dateNav.hidden = true;
      return;
    }
    dateNav.hidden = false;
    dateNav.innerHTML = "";

    const addChip = (value, label) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "date-chip" + (selectedDate === value ? " is-active" : "");
      btn.textContent = label;
      btn.addEventListener("click", () => {
        selectedDate = value;
        renderDateNav();
        renderList();
      });
      dateNav.appendChild(btn);
    };

    addChip("all", `全部 (${manifest.total})`);
    for (const d of manifest.days) {
      addChip(d.date, `${d.date.slice(5)} (${d.count})`);
    }
  }

  function buildCard(item) {
    const card = document.createElement("article");
    card.className = "crime-card";

    const meta = document.createElement("div");
    meta.className = "crime-meta";

    const no = document.createElement("span");
    no.className = "crime-no";
    no.textContent = `#${String(item.no).padStart(3, "0")}`;

    const time = document.createElement("time");
    time.className = "crime-time";
    time.textContent = (item.time || item.date).slice(0, 16);

    meta.append(no, time);
    card.appendChild(meta);

    const p = document.createElement("p");
    p.className = "crime-text";
    for (const part of (item.crime || "").split(/(孙笑川)/g)) {
      if (!part) continue;
      if (part === "孙笑川") {
        const s = document.createElement("span");
        s.className = "culprit";
        s.textContent = part;
        p.appendChild(s);
      } else {
        p.appendChild(document.createTextNode(part));
      }
    }
    card.appendChild(p);

    if (item.title) {
      const details = document.createElement("details");
      details.className = "source-details";

      const summary = document.createElement("summary");
      const label = document.createElement("span");
      label.className = "source-label";
      label.textContent = `原热搜：${item.title}`;

      const link = document.createElement("a");
      link.className = "source-link";
      link.href = safeUrl(item.url);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "查看 ↗";
      link.addEventListener("click", (e) => e.stopPropagation());

      summary.append(label, link);
      details.appendChild(summary);

      if (item.summary) {
        const sumP = document.createElement("p");
        sumP.className = "source-summary";
        sumP.textContent = item.summary;
        details.appendChild(sumP);
      }
      card.appendChild(details);
    }

    return card;
  }

  async function renderList() {
    if (!manifest.days.length) {
      root.innerHTML = `<p class="state-msg">暂时风平浪静，孙笑川还没惹出新事。</p>`;
      return;
    }

    const targetDays =
      selectedDate === "all"
        ? manifest.days.slice(0, visibleDayCount).map((d) => d.date)
        : [selectedDate];

    let dayEntries;
    try {
      dayEntries = await Promise.all(targetDays.map(async (d) => [d, await loadDay(d)]));
    } catch (err) {
      root.innerHTML = `<p class="state-msg">读取卷宗失败（${err.message}）</p>`;
      return;
    }

    root.innerHTML = "";
    for (const [day, list] of dayEntries) {
      if (!list.length) continue;
      const section = document.createElement("section");
      section.className = "day-group";

      const h2 = document.createElement("h2");
      h2.className = "day-heading";
      h2.textContent = formatDateZh(day);

      const listEl = document.createElement("div");
      listEl.className = "crime-list";
      for (const item of list) {
        listEl.appendChild(buildCard(item));
      }

      section.append(h2, listEl);
      root.appendChild(section);
    }

    if (selectedDate === "all" && visibleDayCount < manifest.days.length) {
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "load-more-btn";
      moreBtn.textContent = `加载更早记录（余 ${manifest.days.length - visibleDayCount} 天）`;
      moreBtn.addEventListener("click", () => {
        visibleDayCount += INITIAL_DAYS_BATCH;
        renderList();
      });
      root.appendChild(moreBtn);
    }
  }

  async function init() {
    initTheme();
    try {
      manifest = await fetchDataJson("manifest.json");
      headerMeta.textContent = `共收录 ${manifest.total} 条 · 更新于 ${(manifest.updated_at || "").slice(0, 16)}`;
      renderDateNav();
      await renderList();
    } catch (err) {
      root.innerHTML = `<p class="state-msg">加载失败：${err.message}</p>`;
    }
  }

  init();
})();
