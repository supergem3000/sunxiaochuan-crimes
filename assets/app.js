(() => {
  "use strict";

  const DAYS_PER_BATCH = 5;
  const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
  const CALENDAR_ICON =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">' +
    '<rect x="2" y="3" width="12" height="11" rx="1.5"/>' +
    '<path d="M2 6.5h12M5.2 1.8v2.4M10.8 1.8v2.4"/>' +
    "</svg>";

  const root = document.getElementById("crimes-root");
  const dateNav = document.getElementById("date-nav");
  const headerMeta = document.getElementById("header-meta");
  const themeBtn = document.getElementById("theme-toggle");

  let manifest = null;
  let dayCountMap = new Map();
  let selectedDate = "all";
  let loadedDayCount = 0;
  let isLoadingMore = false;
  let renderToken = 0;
  let scrollObserver = null;
  let sentinelEl = null;
  let calOpen = false;
  let calYear = 0;
  let calMonth = 0; // 1-12
  let minYM = 0;
  let maxYM = 0;
  const dayCache = new Map();

  function safeUrl(raw) {
    try {
      const u = new URL(raw);
      return u.protocol === "https:" || u.protocol === "http:" ? u.href : "#";
    } catch {
      return "#";
    }
  }

  function parseIso(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return { y, m, d };
  }

  function formatDateZh(iso) {
    const { y, m, d } = parseIso(iso);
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
    if (dayCache.has(date)) return dayCache.get(date);
    const raw = await fetchJson(`./data/crimes/${date}.json`);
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

  function selectDate(value) {
    selectedDate = value;
    calOpen = false;
    if (value !== "all") {
      const { y, m } = parseIso(value);
      calYear = y;
      calMonth = m;
    }
    renderDateBar();
    renderList();
  }

  function shiftMonth(delta) {
    let m = calMonth + delta;
    let y = calYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    const ym = y * 12 + m;
    if (ym < minYM || ym > maxYM) return;
    calYear = y;
    calMonth = m;
    renderDateBar();
  }

  function buildCalendarPopover() {
    const pop = document.createElement("div");
    pop.className = "calendar-popover";
    pop.hidden = !calOpen;
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "选择日期");

    const curYM = calYear * 12 + calMonth;

    const header = document.createElement("div");
    header.className = "cal-header";

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "cal-nav-btn";
    prevBtn.textContent = "‹";
    prevBtn.setAttribute("aria-label", "上个月");
    prevBtn.disabled = curYM <= minYM;
    prevBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      shiftMonth(-1);
    });

    const label = document.createElement("span");
    label.className = "cal-month-label";
    label.textContent = `${calYear} 年 ${String(calMonth).padStart(2, "0")} 月`;

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "cal-nav-btn";
    nextBtn.textContent = "›";
    nextBtn.setAttribute("aria-label", "下个月");
    nextBtn.disabled = curYM >= maxYM;
    nextBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      shiftMonth(1);
    });

    header.append(prevBtn, label, nextBtn);
    pop.appendChild(header);

    const wkRow = document.createElement("div");
    wkRow.className = "cal-weekdays";
    for (const w of WEEKDAYS) {
      const s = document.createElement("span");
      s.textContent = w;
      wkRow.appendChild(s);
    }
    pop.appendChild(wkRow);

    const grid = document.createElement("div");
    grid.className = "cal-grid";

    const firstWeekday = new Date(Date.UTC(calYear, calMonth - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(calYear, calMonth, 0)).getUTCDate();

    for (let i = 0; i < firstWeekday; i++) {
      const empty = document.createElement("span");
      empty.className = "cal-cell is-empty";
      grid.appendChild(empty);
    }

    let monthDaysWithData = 0;
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${calYear}-${String(calMonth).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const count = dayCountMap.get(iso) || 0;

      if (count > 0) {
        monthDaysWithData += 1;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cal-cell has-data" + (selectedDate === iso ? " is-selected" : "");
        btn.title = `${iso}（${count} 条）`;

        const num = document.createElement("span");
        num.textContent = String(day);
        const cnt = document.createElement("span");
        cnt.className = "cal-count";
        cnt.textContent = `${count}条`;

        btn.append(num, cnt);
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          selectDate(iso);
        });
        grid.appendChild(btn);
      } else {
        const span = document.createElement("span");
        span.className = "cal-cell is-disabled";
        span.textContent = String(day);
        grid.appendChild(span);
      }
    }
    pop.appendChild(grid);

    const footer = document.createElement("div");
    footer.className = "cal-footer";

    const hint = document.createElement("span");
    hint.textContent = `本月 ${monthDaysWithData} 天有记录`;

    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "cal-all-btn";
    allBtn.textContent = `查看全部 (${manifest.total})`;
    allBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      selectDate("all");
    });

    footer.append(hint, allBtn);
    pop.appendChild(footer);

    return pop;
  }

  function renderDateBar() {
    if (!manifest || manifest.days.length <= 1) {
      dateNav.hidden = true;
      return;
    }
    dateNav.hidden = false;
    dateNav.innerHTML = "";

    const left = document.createElement("div");
    left.className = "date-bar-left";

    const allChip = document.createElement("button");
    allChip.type = "button";
    allChip.className = "date-chip" + (selectedDate === "all" ? " is-active" : "");
    allChip.textContent = `全部 (${manifest.total})`;
    allChip.addEventListener("click", () => selectDate("all"));
    left.appendChild(allChip);

    const wrap = document.createElement("div");
    wrap.className = "calendar-wrap";

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className =
      "cal-trigger" + (selectedDate !== "all" ? " is-active" : "") + (calOpen ? " is-open" : "");
    trigger.setAttribute("aria-expanded", String(calOpen));
    const triggerText =
      selectedDate === "all"
        ? "按日历选择"
        : `${selectedDate} (${dayCountMap.get(selectedDate) || 0})`;
    trigger.innerHTML = `${CALENDAR_ICON}<span>${triggerText}</span><span class="cal-caret">▾</span>`;
    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      calOpen = !calOpen;
      renderDateBar();
    });

    wrap.append(trigger, buildCalendarPopover());
    left.appendChild(wrap);
    dateNav.appendChild(left);

    if (selectedDate !== "all") {
      const idx = manifest.days.findIndex((d) => d.date === selectedDate);
      const right = document.createElement("div");
      right.className = "date-bar-right";

      const prevDayBtn = document.createElement("button");
      prevDayBtn.type = "button";
      prevDayBtn.className = "day-step-btn";
      prevDayBtn.textContent = "‹ 前一天";
      prevDayBtn.disabled = idx < 0 || idx >= manifest.days.length - 1;
      prevDayBtn.addEventListener("click", () => {
        if (idx >= 0 && idx < manifest.days.length - 1) {
          selectDate(manifest.days[idx + 1].date);
        }
      });

      const nextDayBtn = document.createElement("button");
      nextDayBtn.type = "button";
      nextDayBtn.className = "day-step-btn";
      nextDayBtn.textContent = "后一天 ›";
      nextDayBtn.disabled = idx <= 0;
      nextDayBtn.addEventListener("click", () => {
        if (idx > 0) {
          selectDate(manifest.days[idx - 1].date);
        }
      });

      right.append(prevDayBtn, nextDayBtn);
      dateNav.appendChild(right);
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

  function disconnectObserver() {
    if (scrollObserver) {
      scrollObserver.disconnect();
      scrollObserver = null;
    }
    if (sentinelEl) {
      sentinelEl.remove();
      sentinelEl = null;
    }
  }

  function appendDaySection(day, list) {
    if (!list.length) return;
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
    if (sentinelEl && sentinelEl.parentNode === root) {
      root.insertBefore(section, sentinelEl);
    } else {
      root.appendChild(section);
    }
  }

  async function loadNextBatch(token) {
    if (isLoadingMore || token !== renderToken || selectedDate !== "all") return;
    const slice = manifest.days.slice(loadedDayCount, loadedDayCount + DAYS_PER_BATCH);
    if (!slice.length) {
      disconnectObserver();
      return;
    }

    isLoadingMore = true;
    if (sentinelEl) sentinelEl.textContent = "正在翻阅更早卷宗…";

    try {
      const entries = await Promise.all(slice.map(async (d) => [d.date, await loadDay(d.date)]));
      if (token !== renderToken) return;

      for (const [day, list] of entries) {
        appendDaySection(day, list);
      }
      loadedDayCount += slice.length;

      if (loadedDayCount >= manifest.days.length) {
        disconnectObserver();
      } else if (sentinelEl) {
        sentinelEl.textContent = "";
      }
    } catch (err) {
      if (token === renderToken && sentinelEl) {
        sentinelEl.textContent = `加载更早记录失败（${err.message}）`;
      }
    } finally {
      if (token === renderToken) {
        isLoadingMore = false;
        if (sentinelEl && loadedDayCount < manifest.days.length) {
          const rect = sentinelEl.getBoundingClientRect();
          if (rect.top <= window.innerHeight + 240) {
            loadNextBatch(token);
          }
        }
      }
    }
  }

  function setupInfiniteScroll(token) {
    disconnectObserver();
    if (selectedDate !== "all" || loadedDayCount >= manifest.days.length) return;

    sentinelEl = document.createElement("div");
    sentinelEl.className = "scroll-sentinel";
    sentinelEl.setAttribute("aria-live", "polite");
    root.appendChild(sentinelEl);

    if ("IntersectionObserver" in window) {
      scrollObserver = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            loadNextBatch(token);
          }
        },
        { rootMargin: "240px 0px" }
      );
      scrollObserver.observe(sentinelEl);
    }
  }

  async function renderList() {
    const token = ++renderToken;
    disconnectObserver();
    isLoadingMore = false;
    loadedDayCount = 0;

    if (!manifest.days.length) {
      root.innerHTML = `<p class="state-msg">暂时风平浪静，孙笑川还没惹出新事。</p>`;
      return;
    }

    if (selectedDate !== "all") {
      try {
        const list = await loadDay(selectedDate);
        if (token !== renderToken) return;
        root.innerHTML = "";
        appendDaySection(selectedDate, list);
      } catch (err) {
        if (token === renderToken) {
          root.innerHTML = `<p class="state-msg">读取卷宗失败（${err.message}）</p>`;
        }
      }
      return;
    }

    root.innerHTML = "";
    setupInfiniteScroll(token);
    await loadNextBatch(token);
    if (token === renderToken && sentinelEl && loadedDayCount < manifest.days.length) {
      const rect = sentinelEl.getBoundingClientRect();
      if (rect.top <= window.innerHeight + 240) {
        loadNextBatch(token);
      }
    }
  }

  document.addEventListener("click", (e) => {
    if (calOpen && !e.target.closest(".calendar-wrap")) {
      calOpen = false;
      renderDateBar();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (calOpen && e.key === "Escape") {
      calOpen = false;
      renderDateBar();
    }
  });

  async function init() {
    initTheme();
    try {
      manifest = await fetchJson("./data/manifest.json");
      dayCountMap = new Map(manifest.days.map((d) => [d.date, d.count]));
      if (manifest.days.length) {
        const newest = parseIso(manifest.days[0].date);
        const oldest = parseIso(manifest.days[manifest.days.length - 1].date);
        calYear = newest.y;
        calMonth = newest.m;
        maxYM = newest.y * 12 + newest.m;
        minYM = oldest.y * 12 + oldest.m;
      }
      headerMeta.textContent = `共收录 ${manifest.total} 条 · 更新于 ${(manifest.updated_at || "").slice(0, 16)}`;
      renderDateBar();
      await renderList();
    } catch (err) {
      root.innerHTML = `<p class="state-msg">加载失败：${err.message}</p>`;
    }
  }

  init();
})();
