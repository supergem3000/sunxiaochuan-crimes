(() => {
  "use strict";

  const root = document.getElementById("crimes-root");
  const dateNav = document.getElementById("date-nav");
  const headerMeta = document.getElementById("header-meta");
  const themeBtn = document.getElementById("theme-toggle");

  let manifest = null;
  let selectedDate = "all";
  const cache = new Map();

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

  async function fetchJson(path) {
    const res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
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
    if (cache.has(date)) return cache.get(date);
    const info = manifest.days.find((d) => d.date === date);
    const fromRecent = manifest.recent_crimes.filter((c) => c.date === date);
    if (info && fromRecent.length === info.count) {
      cache.set(date, fromRecent);
      return fromRecent;
    }
    const raw = await fetchJson(`./data/crimes/${date}.json`);
    let newer = 0;
    for (const d of manifest.days) {
      if (d.date > date) newer += d.count;
    }
    const items = raw
      .map((item, i) => ({ ...item, date, no: manifest.total - newer - (raw.length - 1 - i) }))
      .reverse();
    cache.set(date, items);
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
    let items = [];
    try {
      items = selectedDate === "all" ? manifest.recent_crimes : await loadDay(selectedDate);
    } catch (err) {
      root.innerHTML = `<p class="state-msg">读取卷宗失败（${err.message}）</p>`;
      return;
    }

    root.innerHTML = "";
    if (!items.length) {
      root.innerHTML = `<p class="state-msg">暂时风平浪静，孙笑川还没惹出新事。</p>`;
      return;
    }

    const groups = new Map();
    for (const item of items) {
      if (!groups.has(item.date)) groups.set(item.date, []);
      groups.get(item.date).push(item);
    }

    for (const [day, list] of groups.entries()) {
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
  }

  async function init() {
    initTheme();
    try {
      manifest = await fetchJson("./data/manifest.json");
      headerMeta.textContent = `共收录 ${manifest.total} 条 · 更新于 ${(manifest.updated_at || "").slice(0, 16)}`;
      renderDateNav();
      await renderList();
    } catch (err) {
      root.innerHTML = `<p class="state-msg">加载失败：${err.message}</p>`;
    }
  }

  init();
})();
