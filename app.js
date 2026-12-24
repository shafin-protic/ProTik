(function () {
  "use strict";

  const STORAGE_KEY = "daymark_web_v1";
  const NOTIFIED_KEY = "daymark_web_notified_v1";
  const CUSTOM_FONT_KEY = "daymark_web_custom_font_v1";
  const SCHEMA_VERSION = 1;
  const MAX_BACKUP_CHARS = 10_000_000;
  const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

  const ACCENT_THEMES = [
    { id: "teal", label: "Teal", dark: "#2dd4bf", light: "#0d9488", lightCheck: false },
    { id: "sky", label: "Sky", dark: "#38bdf8", light: "#0284c7", lightCheck: false },
    { id: "indigo", label: "Indigo", dark: "#818cf8", light: "#4f46e5", lightCheck: false },
    { id: "violet", label: "Violet", dark: "#a78bfa", light: "#7c3aed", lightCheck: false },
    { id: "pink", label: "Pink", dark: "#f472b6", light: "#db2777", lightCheck: false },
    { id: "rose", label: "Coral", dark: "#fb7185", light: "#e11d48", lightCheck: false },
    { id: "amber", label: "Amber", dark: "#fbbf24", light: "#d97706", lightCheck: false },
    { id: "emerald", label: "Green", dark: "#4ade80", light: "#16a34a", lightCheck: false }
  ];

  const SWATCH_COLORS = [
    "#2DD4BF", "#38BDF8", "#818CF8", "#A78BFA",
    "#F472B6", "#FB7185", "#F59E0B", "#4ADE80"
  ];

  const FONT_STACKS = {
    kalpurush: '"Kalpurush", "Hind Siliguri", "Noto Sans Bengali", "Plus Jakarta Sans", system-ui, sans-serif',
    hind_siliguri: '"Hind Siliguri", "Noto Sans Bengali", system-ui, sans-serif',
    noto_sans_bengali: '"Noto Sans Bengali", system-ui, sans-serif',
    plus_jakarta_sans: '"Plus Jakarta Sans", system-ui, sans-serif',
    jetbrains_mono: '"JetBrains Mono", ui-monospace, monospace',
    playfair_display: '"Playfair Display", Georgia, serif',
    system: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
  };

  const FOLDER_EMOJIS = [
    "📁", "💼", "🏠", "🛒", "📚", "💡", "🎯", "🔥",
    "❤️", "💰", "✈️", "🛠️", "📌", "🧠", "🎨", "🏃"
  ];

  const HABIT_EMOJIS = [
    "🎯", "💧", "🏃", "📚", "🧘", "✍️", "💪", "🥗",
    "😴", "🧠", "🎸", "🚶", "🧹", "💊", "☀️", "📵",
    "💻", "🗣️", "🌱", "💰"
  ];

  const DAY_MS = 86_400_000;
  const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  // ---------------------------------------------------------------------------
  // Safe DOM helpers (zero raw innerHTML with user data)
  // ---------------------------------------------------------------------------
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === "className") {
          node.className = v;
        } else if (k === "textContent") {
          node.textContent = String(v);
        } else if (k === "style" && typeof v === "object") {
          Object.assign(node.style, v);
        } else if (k.startsWith("on") && typeof v === "function") {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (k === "dataset" && typeof v === "object") {
          for (const [dk, dv] of Object.entries(v)) {
            if (dv !== null && dv !== undefined) node.dataset[dk] = String(dv);
          }
        } else if (v === true) {
          node.setAttribute(k, "");
        } else {
          node.setAttribute(k, String(v));
        }
      }
    }
    if (children !== undefined && children !== null) {
      const list = Array.isArray(children) ? children : [children];
      for (const c of list) {
        if (c === null || c === undefined || c === false) continue;
        node.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
      }
    }
    return node;
  }

  function svgEl(tag, attrs, children) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== null && v !== undefined) node.setAttribute(k, String(v));
      }
    }
    if (children) {
      for (const c of children) {
        if (c) node.appendChild(c);
      }
    }
    return node;
  }

  function clearChildren(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function iconSvg(paths, size) {
    const s = size || 16;
    return svgEl("svg", {
      viewBox: "0 0 24 24",
      width: s,
      height: s,
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true"
    }, paths.map((p) => svgEl(p.tag || "path", p.attrs || { d: p })));
  }

  // ---------------------------------------------------------------------------
  // Utility helpers
  // ---------------------------------------------------------------------------
  function uid() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  function safeHex(raw, fallback) {
    const c = String(raw || "").trim();
    return HEX_RE.test(c) ? c : (fallback || "#2DD4BF");
  }

  function hexAlpha(hex, alpha) {
    const clean = safeHex(hex, "#2DD4BF").slice(1);
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function startOfDay(ms) {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function toDayKey(ms) {
    const d = new Date(ms);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function fromDayKey(key) {
    const parts = String(key || "").split("-");
    if (parts.length !== 3) return startOfDay(Date.now());
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function dayDiff(fromMs, toMs) {
    return Math.round((startOfDay(toMs) - startOfDay(fromMs)) / DAY_MS);
  }

  function combineDateAndTime(dayKey, timeStr) {
    const d = new Date(fromDayKey(dayKey));
    if (timeStr && /^\d{2}:\d{2}$/.test(timeStr)) {
      const [hh, mm] = timeStr.split(":").map(Number);
      d.setHours(hh, mm, 0, 0);
      return { millis: d.getTime(), hasDueTime: true };
    }
    d.setHours(12, 0, 0, 0);
    return { millis: d.getTime(), hasDueTime: false };
  }

  function formatTimeInput(ms) {
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function formatShortDate(ms) {
    const d = new Date(ms);
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: d.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined });
  }

  function formatFullDate(ms) {
    return new Date(ms).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  }

  function formatDueLabel(task) {
    if (task.dueDateMillis === null || task.dueDateMillis === undefined) return "No date";
    const diff = dayDiff(Date.now(), task.dueDateMillis);
    let label = formatShortDate(task.dueDateMillis);
    if (diff === 0) label = "Today";
    else if (diff === 1) label = "Tomorrow";
    else if (diff === -1) label = "Yesterday";
    if (task.hasDueTime) {
      label += " · " + new Date(task.dueDateMillis).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    }
    return label;
  }

  function isOverdue(task) {
    if (task.status !== "ACTIVE" || task.dueDateMillis === null || task.dueDateMillis === undefined) return false;
    if (task.hasDueTime) return task.dueDateMillis < Date.now();
    return startOfDay(task.dueDateMillis) < startOfDay(Date.now());
  }

  function getWeekStart(ms) {
    const d = new Date(startOfDay(ms));
    d.setDate(d.getDate() - d.getDay());
    return d.getTime();
  }

  function normalizePriority(raw) {
    const p = String(raw || "").toUpperCase();
    if (p === "HIGH" || p === "MEDIUM" || p === "LOW") return p;
    return "NONE";
  }

  function normalizeStatus(raw) {
    const s = String(raw || "").toUpperCase();
    if (s === "COMPLETED" || s === "SKIPPED" || s === "ARCHIVED") return s;
    return "ACTIVE";
  }

  function normalizeRecurrenceType(raw) {
    const s = String(raw || "").trim().toUpperCase();
    if (s === "WEEKLY" || s === "MONTHLY" || s === "YEARLY" || s === "CUSTOM_DAYS") return s;
    return "NONE";
  }

  function normalizeRecurrenceDays(raw) {
    const n = Math.round(Number(raw));
    if (!Number.isFinite(n)) return 1;
    return Math.min(3650, Math.max(1, n));
  }

  function recurrenceBadge(type, days) {
    const t = normalizeRecurrenceType(type);
    const d = normalizeRecurrenceDays(days);
    if (t === "WEEKLY") return "Weekly";
    if (t === "MONTHLY") return "Monthly";
    if (t === "YEARLY") return "Yearly";
    if (t === "CUSTOM_DAYS") return `Every ${d}d`;
    return "";
  }

  function nextOccurrenceMillis(baseMs, type, days) {
    const t = normalizeRecurrenceType(type);
    if (t === "NONE") return baseMs;
    const d = new Date(baseMs);
    const safeDays = normalizeRecurrenceDays(days);
    if (t === "WEEKLY") d.setDate(d.getDate() + 7);
    else if (t === "MONTHLY") d.setMonth(d.getMonth() + 1);
    else if (t === "YEARLY") d.setFullYear(d.getFullYear() + 1);
    else if (t === "CUSTOM_DAYS") d.setDate(d.getDate() + safeDays);
    return d.getTime();
  }

  function prevOccurrenceMillis(baseMs, type, days) {
    const t = normalizeRecurrenceType(type);
    if (t === "NONE") return baseMs;
    const d = new Date(baseMs);
    const safeDays = normalizeRecurrenceDays(days);
    if (t === "WEEKLY") d.setDate(d.getDate() - 7);
    else if (t === "MONTHLY") d.setMonth(d.getMonth() - 1);
    else if (t === "YEARLY") d.setFullYear(d.getFullYear() - 1);
    else if (t === "CUSTOM_DAYS") d.setDate(d.getDate() - safeDays);
    return d.getTime();
  }

  function advanceTaskOccurrenceMillis(baseMs, type, days) {
    const todayStart = startOfDay(Date.now());
    const anchor = (baseMs !== null && baseMs !== undefined && Number.isFinite(Number(baseMs)))
      ? Number(baseMs)
      : (todayStart + 12 * 3600 * 1000);
    let next = nextOccurrenceMillis(anchor, type, days);
    let guard = 0;
    while (startOfDay(next) < todayStart && guard < 5000) {
      next = nextOccurrenceMillis(next, type, days);
      guard++;
    }
    return next;
  }

  function effectiveCountdownTargetMillis(ev, todayStartMs) {
    const t = normalizeRecurrenceType(ev.recurrenceType);
    if (t === "NONE" || !ev.targetDateMillis) return ev.targetDateMillis;
    const refToday = todayStartMs !== undefined ? todayStartMs : startOfDay(Date.now());
    let cur = Number(ev.targetDateMillis);
    let guard = 0;
    while (startOfDay(cur) < refToday && guard < 5000) {
      cur = nextOccurrenceMillis(cur, t, ev.recurrenceIntervalDays);
      guard++;
    }
    return cur;
  }

  function normalizeHabitStatus(raw) {
    const s = String(raw || "").toUpperCase();
    if (s === "DONE" || s === "MISSED" || s === "SKIPPED") return s;
    return "NONE";
  }

  const TAG_EMOJIS = ["🏷️", ...FOLDER_EMOJIS.filter((e) => e !== "📁")];
  const MIGRATION_KEY = "protik_folders_migrated_to_tags_v1";

  function normalizeStarRating(raw, fallbackPriority) {
    if (raw !== undefined && raw !== null && raw !== "" && Number.isFinite(Number(raw))) {
      return Math.min(5, Math.max(0, Math.round(Number(raw))));
    }
    const p = String(fallbackPriority || "").toUpperCase();
    if (p === "HIGH") return 5;
    if (p === "MEDIUM") return 3;
    if (p === "LOW") return 1;
    return 0;
  }

  function starsToPriority(stars) {
    const n = Math.min(5, Math.max(0, Math.round(Number(stars) || 0)));
    if (n >= 4) return "HIGH";
    if (n === 3) return "MEDIUM";
    if (n >= 1) return "LOW";
    return "NONE";
  }

  function effectiveStars(task) {
    if (!task) return 0;
    return normalizeStarRating(task.starRating, task.priority);
  }

  function starRatingLabel(stars) {
    const n = Math.min(5, Math.max(0, Math.round(Number(stars) || 0)));
    if (n === 5) return "5★ Urgent";
    if (n === 4) return "4★ High";
    if (n === 3) return "3★ Medium";
    if (n === 2) return "2★ Low";
    if (n === 1) return "1★ Minimal";
    return "No priority";
  }

  function createStarRatingBar(initialStars, onChange, opts) {
    const compact = Boolean(opts && opts.compact);
    const showLabel = !(opts && opts.showLabel === false) && !compact;
    let current = Math.min(5, Math.max(0, Math.round(Number(initialStars) || 0)));
    const wrap = el("div", { className: compact ? "star-rating-bar compact" : "star-rating-bar", role: "radiogroup", "aria-label": "Priority stars" });
    const btns = [];
    let labelEl = null;

    function syncVisual() {
      btns.forEach((btn, idx) => {
        const starVal = idx + 1;
        const filled = starVal <= current;
        btn.className = "star-btn" + (filled ? " filled" : "") + (filled && current === 5 ? " high" : "");
        btn.textContent = filled ? "★" : "☆";
        btn.setAttribute("aria-checked", starVal === current ? "true" : "false");
        btn.title = `${starVal} star${starVal > 1 ? "s" : ""}${starVal === current ? " (click to clear)" : ""}`;
      });
      if (labelEl) {
        labelEl.textContent = starRatingLabel(current);
        labelEl.className = "star-rating-label" + (current === 5 ? " high" : (current > 0 ? " active" : ""));
      }
    }

    for (let s = 1; s <= 5; s++) {
      const btn = el("button", {
        type: "button",
        className: "star-btn",
        role: "radio",
        "aria-label": `${s} star${s > 1 ? "s" : ""}`,
        onClick: (e) => {
          e.preventDefault();
          current = current === s ? 0 : s;
          syncVisual();
          if (typeof onChange === "function") onChange(current);
        }
      }, "☆");
      btns.push(btn);
      wrap.appendChild(btn);
    }

    if (showLabel) {
      labelEl = el("span", { className: "star-rating-label" });
      wrap.appendChild(labelEl);
    }
    syncVisual();

    return {
      el: wrap,
      getValue: () => current,
      setValue: (next) => {
        current = Math.min(5, Math.max(0, Math.round(Number(next) || 0)));
        syncVisual();
      }
    };
  }

  function sortTagsList(list) {
    return [...(Array.isArray(list) ? list : [])].sort((a, b) => {
      const sa = Number.isFinite(Number(a.sortOrder)) ? Number(a.sortOrder) : 0;
      const sb = Number.isFinite(Number(b.sortOrder)) ? Number(b.sortOrder) : 0;
      if (sa !== sb) return sa - sb;
      return String(a.name || "").toLowerCase().localeCompare(String(b.name || "").toLowerCase());
    });
  }

  function priorityRank(p) {
    if (p === "HIGH") return 0;
    if (p === "MEDIUM") return 1;
    if (p === "LOW") return 2;
    return 3;
  }

  function priorityLabel(p) {
    if (p === "HIGH") return "High";
    if (p === "MEDIUM") return "Medium";
    if (p === "LOW") return "Low";
    return "None";
  }

  // ---------------------------------------------------------------------------
  // State & Persistence
  // ---------------------------------------------------------------------------
  function defaultPreferences() {
    return {
      themeMode: "oled_dark",
      colorTheme: "teal",
      customAccentHex: null,
      fontOption: "kalpurush",
      fontScale: 1.0,
      notificationsEnabled: true,
      defaultReminderOffsetMinutes: 0,
      groupBy: "date",
      showGoogleCalendarEvents: true,
      hiddenGoogleCalendarIds: []
    };
  }

  function seedStarterTags() {
    const now = Date.now();
    return [
      { id: "tag_office", name: "Office", colorHex: "#38BDF8", iconKey: "💼", sortOrder: 0, createdAtMs: now, updatedAtMs: now },
      { id: "tag_personal", name: "Personal", colorHex: "#2DD4BF", iconKey: "👤", sortOrder: 1, createdAtMs: now, updatedAtMs: now },
      { id: "tag_errands", name: "Errands", colorHex: "#F59E0B", iconKey: "🛒", sortOrder: 2, createdAtMs: now, updatedAtMs: now }
    ];
  }

  function createEmptyState() {
    return {
      preferences: defaultPreferences(),
      folders: [],
      tags: seedStarterTags(),
      tasks: [],
      countdownCategories: [],
      countdowns: [],
      habitCategories: [],
      habits: [],
      habitLogs: []
    };
  }

  function migrateFoldersToTagsIfNeeded(st) {
    if (!st || typeof st !== "object") return st;
    if (st.preferences && st.preferences.groupBy === "folder") {
      st.preferences.groupBy = "tag";
    }
    const alreadyMigrated = (() => {
      try { return localStorage.getItem(MIGRATION_KEY) === "1"; } catch (_e) { return false; }
    })();
    const hasFolders = Array.isArray(st.folders) && st.folders.length > 0;
    let changed = false;

    if (hasFolders && !alreadyMigrated) {
      const folderById = new Map();
      const tagByLow = new Map();
      st.tags = Array.isArray(st.tags) ? st.tags : [];
      st.tags.forEach((t) => tagByLow.set(String(t.name || "").toLowerCase(), t));
      let nextOrder = st.tags.reduce((mx, t) => Math.max(mx, Number(t.sortOrder) || 0), -1) + 1;

      st.folders.forEach((f) => {
        const cleanName = String(f.name || "").trim().replace(/^#+/, "").slice(0, 32);
        if (!cleanName) return;
        folderById.set(f.id, cleanName);
        const low = cleanName.toLowerCase();
        const existingTag = tagByLow.get(low);
        if (existingTag) {
          if (!existingTag.iconKey || existingTag.iconKey === "🏷️") {
            existingTag.iconKey = String(f.iconKey || "🏷️").trim().slice(0, 32) || "🏷️";
          }
          if (!existingTag.colorHex && f.colorHex) existingTag.colorHex = safeHex(f.colorHex, "#818CF8");
        } else {
          const now = Date.now();
          const newTag = {
            id: uid(),
            name: cleanName,
            colorHex: safeHex(f.colorHex, "#818CF8"),
            iconKey: String(f.iconKey || "🏷️").trim().slice(0, 32) || "🏷️",
            sortOrder: nextOrder++,
            createdAtMs: Number(f.createdAtMs) > 0 ? Number(f.createdAtMs) : now,
            updatedAtMs: now
          };
          st.tags.push(newTag);
          tagByLow.set(low, newTag);
        }
        changed = true;
      });

      (st.tasks || []).forEach((task) => {
        if (task.folderId && folderById.has(task.folderId)) {
          const fn = folderById.get(task.folderId);
          task.tags = Array.isArray(task.tags) ? task.tags : [];
          if (!task.tags.some((tn) => tn.toLowerCase() === fn.toLowerCase())) {
            task.tags.push(fn);
          }
          task.folderId = "";
          changed = true;
        }
      });

      st.folders = [];
      try { localStorage.setItem(MIGRATION_KEY, "1"); } catch (_e) { /* ignore */ }
    } else if (!alreadyMigrated) {
      try { localStorage.setItem(MIGRATION_KEY, "1"); } catch (_e) { /* ignore */ }
    }

    if (st.tags.length === 0 && (st.tasks || []).length === 0) {
      st.tags = seedStarterTags();
      changed = true;
    }

    if (changed) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          app: "DayMark",
          schemaVersion: SCHEMA_VERSION,
          exportedAtMillis: Date.now(),
          ...st
        }));
      } catch (_e) { /* ignore */ }
    }
    return st;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        try { localStorage.setItem(MIGRATION_KEY, "1"); } catch (_e) { /* ignore */ }
        return createEmptyState();
      }
      const parsed = JSON.parse(raw);
      return migrateFoldersToTagsIfNeeded(sanitizeBackupObject(parsed, { allowEmptyFolders: true }));
    } catch (_err) {
      return createEmptyState();
    }
  }

  let state = loadState();
  let customFontName = null;

  // UI view state
  const ui = {
    tab: "tasks",
    lastTab: "tasks",
    statusFilter: "ACTIVE",
    statFilter: null,
    selectedFolderId: null,
    selectedTagName: null,
    searchQuery: "",
    collapsedSections: new Set(),
    collapsedSubtasks: loadCollapsedSubtasks(),
    addingSubtaskForTaskId: null,
    calMonthDate: startOfDay(Date.now()),
    calSelectedDayKey: toDayKey(Date.now()),
    countdownCategory: null,
    habitsSubTab: "week",
    habitCategory: null,
    hcalMonthDate: startOfDay(Date.now()),
    hcalSelectedDayKey: toDayKey(Date.now()),
    gcalCalendars: [],
    gcalEvents: [],
    gcalSyncing: false,
    gcalError: null
  };

  let toastTimer = null;
  let toastActionCb = null;
  let quickSuggestState = null;

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        app: "DayMark",
        schemaVersion: SCHEMA_VERSION,
        exportedAtMillis: Date.now(),
        ...state
      }));
    } catch (_err) {
      showToast("Storage is full — consider exporting a JSON backup.");
    }
  }

  function syncSettingsToCloud() {
    if (window.DayMarkCloud && typeof window.DayMarkCloud.saveSettings === "function") {
      window.DayMarkCloud.saveSettings({
        countdownCategories: state.countdownCategories,
        habitCategories: state.habitCategories,
        preferences: state.preferences
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Backup Validation & Serialization (100% Android BackupManager v1 compatible)
  // ---------------------------------------------------------------------------
  function loadCollapsedSubtasks() {
    try {
      const raw = localStorage.getItem("daymark_collapsed_subtasks_v1");
      if (!raw) return new Set();
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
    } catch (_err) {
      return new Set();
    }
  }

  function saveCollapsedSubtasks() {
    try {
      localStorage.setItem("daymark_collapsed_subtasks_v1", JSON.stringify(Array.from(ui.collapsedSubtasks)));
    } catch (_err) { /* ignore */ }
  }

  function sanitizeSubtasks(arr) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (const item of arr) {
      if (!item || typeof item !== "object") continue;
      const title = String(item.title || "").trim().slice(0, 160);
      if (!title) continue;
      out.push({
        id: String(item.id || "").trim().slice(0, 128) || uid(),
        title,
        completed: Boolean(item.completed)
      });
      if (out.length >= 50) break;
    }
    return out;
  }

  function sanitizeStringList(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (const item of arr) {
      const s = String(item || "").trim().slice(0, 32);
      const low = s.toLowerCase();
      if (s && !seen.has(low)) {
        seen.add(low);
        out.push(s);
      }
    }
    return out;
  }

  function sanitizeBackupObject(root, opts) {
    const now = Date.now();
    const p = root && typeof root.preferences === "object" && root.preferences ? root.preferences : {};
    const themeMode = ["oled_dark", "light", "system"].includes(p.themeMode) ? p.themeMode : "oled_dark";
    const colorTheme = ACCENT_THEMES.some((t) => t.id === p.colorTheme) ? p.colorTheme : "teal";
    const fontOption = Object.prototype.hasOwnProperty.call(FONT_STACKS, p.fontOption) ? p.fontOption : "kalpurush";
    const scaleNum = Number(p.fontScale);
    const fontScale = Number.isFinite(scaleNum) ? Math.min(1.3, Math.max(0.85, scaleNum)) : 1.0;
    const remOff = Number(p.defaultReminderOffsetMinutes);
    const defaultReminderOffsetMinutes = Number.isFinite(remOff) ? Math.min(10080, Math.max(0, Math.round(remOff))) : 0;
    const groupByRaw = ["date", "folder", "tag"].includes(p.groupBy) ? p.groupBy : "date";
    const groupBy = groupByRaw === "folder" ? "tag" : groupByRaw;

    const customHexRaw = typeof p.customAccentHex === "string" ? p.customAccentHex.trim() : "";
    const customAccentHex = /^#[0-9A-Fa-f]{6}$/.test(customHexRaw) ? customHexRaw.toUpperCase() : null;

    const hiddenCalRaw = Array.isArray(p.hiddenGoogleCalendarIds) ? p.hiddenGoogleCalendarIds : [];
    const hiddenGoogleCalendarIds = [...new Set(
      hiddenCalRaw.map((id) => String(id || "").trim()).filter((id) => id.length > 0 && id.length <= 256)
    )].slice(0, 200);

    const preferences = {
      themeMode,
      colorTheme,
      customAccentHex,
      fontOption,
      fontScale,
      notificationsEnabled: typeof p.notificationsEnabled === "boolean" ? p.notificationsEnabled : true,
      defaultReminderOffsetMinutes,
      groupBy,
      showGoogleCalendarEvents: typeof p.showGoogleCalendarEvents === "boolean" ? p.showGoogleCalendarEvents : true,
      hiddenGoogleCalendarIds
    };

    const folders = [];
    if (Array.isArray(root && root.folders)) {
      root.folders.forEach((f, idx) => {
        if (!f || typeof f !== "object") return;
        const name = String(f.name || "").trim().slice(0, 50);
        if (!name) return;
        const created = Number(f.createdAtMs) > 0 ? Number(f.createdAtMs) : now;
        const updated = Number(f.updatedAtMs) > 0 ? Number(f.updatedAtMs) : created;
        folders.push({
          id: String(f.id || "").trim().slice(0, 128) || uid(),
          name,
          colorHex: safeHex(f.colorHex, "#2DD4BF"),
          iconKey: String(f.iconKey || "📁").trim().slice(0, 32) || "📁",
          sortOrder: Number.isFinite(Number(f.sortOrder)) ? Math.min(10000, Math.max(0, Number(f.sortOrder))) : idx,
          createdAtMs: created,
          updatedAtMs: updated
        });
      });
    } else if (!(opts && opts.allowEmptyFolders)) {
      // Leave empty on strict import
    }

    const tags = [];
    if (Array.isArray(root && root.tags)) {
      root.tags.forEach((t, idx) => {
        if (!t || typeof t !== "object") return;
        const name = String(t.name || "").trim().replace(/^#+/, "").slice(0, 32);
        if (!name) return;
        const created = Number(t.createdAtMs) > 0 ? Number(t.createdAtMs) : now;
        const updated = Number(t.updatedAtMs) > 0 ? Number(t.updatedAtMs) : created;
        tags.push({
          id: String(t.id || "").trim().slice(0, 128) || uid(),
          name,
          colorHex: safeHex(t.colorHex, "#818CF8"),
          iconKey: String(t.iconKey || "🏷️").trim().slice(0, 32) || "🏷️",
          sortOrder: Number.isFinite(Number(t.sortOrder)) ? Math.min(10000, Math.max(0, Math.round(Number(t.sortOrder)))) : idx,
          createdAtMs: created,
          updatedAtMs: updated
        });
      });
    }

    const tasks = [];
    if (Array.isArray(root && root.tasks)) {
      for (const t of root.tasks) {
        if (!t || typeof t !== "object") continue;
        const title = String(t.title || "").trim().slice(0, 200);
        if (!title) continue;
        const dueRaw = t.dueDateMillis;
        const dueDateMillis = dueRaw === null || dueRaw === undefined ? null : (Number.isFinite(Number(dueRaw)) && Number(dueRaw) >= 0 ? Number(dueRaw) : null);
        const taskTags = [];
        const seenT = new Set();
        if (Array.isArray(t.tags)) {
          for (const tv of t.tags) {
            const clean = String(tv || "").trim().replace(/^#+/, "").slice(0, 32);
            const low = clean.toLowerCase();
            if (clean && !seenT.has(low) && taskTags.length < 15) {
              seenT.add(low);
              taskTags.push(clean);
            }
          }
        }
        const created = Number(t.createdAtMs) > 0 ? Number(t.createdAtMs) : now;
        const updated = Number(t.updatedAtMs) > 0 ? Number(t.updatedAtMs) : created;
        const taskRem = Number(t.reminderOffsetMinutes);
        const starRating = normalizeStarRating(t.starRating, t.priority);
        tasks.push({
          id: String(t.id || "").trim().slice(0, 128) || uid(),
          title,
          notes: String(t.notes || "").trim().slice(0, 2000),
          folderId: String(t.folderId || "").trim().slice(0, 128),
          tags: taskTags,
          dueDateMillis,
          hasDueTime: dueDateMillis !== null && Boolean(t.hasDueTime),
          priority: starsToPriority(starRating),
          starRating,
          status: normalizeStatus(t.status),
          reminderEnabled: dueDateMillis !== null && Boolean(t.reminderEnabled),
          reminderOffsetMinutes: Number.isFinite(taskRem) ? Math.min(10080, Math.max(0, Math.round(taskRem))) : 0,
          subtasks: sanitizeSubtasks(t.subtasks),
          recurrenceType: normalizeRecurrenceType(t.recurrenceType),
          recurrenceIntervalDays: normalizeRecurrenceDays(t.recurrenceIntervalDays),
          createdAtMs: created,
          updatedAtMs: updated
        });
      }
    }

    const countdownCategories = sanitizeStringList(root && root.countdownCategories);
    const countdowns = [];
    if (Array.isArray(root && root.countdowns)) {
      for (const c of root.countdowns) {
        if (!c || typeof c !== "object") continue;
        const title = String(c.title || "").trim().slice(0, 80);
        const target = Number(c.targetDateMillis);
        if (!title || !Number.isFinite(target) || target <= 0) continue;
        const created = Number(c.createdDateMillis) > 0 ? Number(c.createdDateMillis) : now;
        countdowns.push({
          id: String(c.id || "").trim().slice(0, 128) || uid(),
          title,
          category: String(c.category || "").trim().slice(0, 32),
          targetDateMillis: target,
          createdDateMillis: created,
          colorHex: safeHex(c.colorHex, "#2DD4BF"),
          recurrenceType: normalizeRecurrenceType(c.recurrenceType),
          recurrenceIntervalDays: normalizeRecurrenceDays(c.recurrenceIntervalDays)
        });
      }
    }

    const habitCategories = sanitizeStringList(root && root.habitCategories);
    const habits = [];
    if (Array.isArray(root && root.habits)) {
      for (const h of root.habits) {
        if (!h || typeof h !== "object") continue;
        const name = String(h.name || "").trim().slice(0, 60);
        if (!name) continue;
        const created = Number(h.createdAtMillis) > 0 ? Number(h.createdAtMillis) : now;
        habits.push({
          id: String(h.id || "").trim().slice(0, 128) || uid(),
          name,
          category: String(h.category || "").trim().slice(0, 32),
          emoji: String(h.emoji || "🎯").trim().slice(0, 16) || "🎯",
          colorHex: safeHex(h.colorHex, "#2DD4BF"),
          createdAtMillis: created
        });
      }
    }

    const habitLogs = [];
    const seenLogs = new Set();
    if (Array.isArray(root && root.habitLogs)) {
      for (const l of root.habitLogs) {
        if (!l || typeof l !== "object") continue;
        const habitId = String(l.habitId || "").trim();
        const dayKey = String(l.dayKey || "").trim();
        const status = normalizeHabitStatus(l.status);
        if (habitId && dayKey && status !== "NONE") {
          const k = `${habitId}::${dayKey}`;
          if (!seenLogs.has(k)) {
            seenLogs.add(k);
            habitLogs.push({ habitId, dayKey, status });
          }
        }
      }
    }

    return {
      preferences,
      folders,
      tags,
      tasks,
      countdownCategories,
      countdowns,
      habitCategories,
      habits,
      habitLogs
    };
  }

  function serializeBackupJson() {
    const cleanLogs = state.habitLogs.filter((l) => l.status !== "NONE");
    const payload = {
      app: "DayMark",
      schemaVersion: SCHEMA_VERSION,
      exportedAtMillis: Date.now(),
      preferences: { ...state.preferences },
      folders: state.folders.map((f) => ({ ...f })),
      tags: state.tags.map((t) => ({ ...t })),
      tasks: state.tasks.map((t) => ({
        ...t,
        tags: [...t.tags],
        subtasks: sanitizeSubtasks(t.subtasks),
        dueDateMillis: t.dueDateMillis === undefined ? null : t.dueDateMillis
      })),
      countdownCategories: [...state.countdownCategories],
      countdowns: state.countdowns.map((c) => ({ ...c })),
      habitCategories: [...state.habitCategories],
      habits: state.habits.map((h) => ({ ...h })),
      habitLogs: cleanLogs.map((l) => ({ ...l }))
    };
    return JSON.stringify(payload, null, 2);
  }

  function backupSummary(b) {
    const parts = [
      `${b.tasks.length} ${b.tasks.length === 1 ? "task" : "tasks"}`,
      `${b.tags.length} ${b.tags.length === 1 ? "tag" : "tags"}`,
      `${b.countdowns.length} ${b.countdowns.length === 1 ? "countdown" : "countdowns"}`,
      `${b.habits.length} ${b.habits.length === 1 ? "habit" : "habits"}`
    ];
    if (b.habitLogs.length > 0) {
      parts.push(`${b.habitLogs.length} ${b.habitLogs.length === 1 ? "habit log" : "habit logs"}`);
    }
    return parts.join(" · ");
  }

  function mergeById(existing, incoming) {
    const map = new Map();
    for (const item of existing) map.set(item.id, item);
    for (const item of incoming) map.set(item.id, item);
    return Array.from(map.values());
  }

  function mergeStringsCI(existing, incoming) {
    const seen = new Set();
    const out = [];
    for (const s of [...existing, ...incoming]) {
      const low = s.toLowerCase();
      if (s && !seen.has(low)) {
        seen.add(low);
        out.push(s);
      }
    }
    return out;
  }

  function applyImportedBackup(backup, replaceAll) {
    if (replaceAll) {
      state = {
        preferences: { ...state.preferences, ...backup.preferences },
        folders: backup.folders,
        tags: backup.tags,
        tasks: backup.tasks,
        countdownCategories: backup.countdownCategories,
        countdowns: backup.countdowns,
        habitCategories: backup.habitCategories,
        habits: backup.habits,
        habitLogs: backup.habitLogs
      };
      ui.selectedFolderId = null;
      ui.selectedTagName = null;
      ui.countdownCategory = null;
      ui.habitCategory = null;
    } else {
      const logMap = new Map();
      for (const l of state.habitLogs) logMap.set(`${l.habitId}::${l.dayKey}`, l);
      for (const l of backup.habitLogs) logMap.set(`${l.habitId}::${l.dayKey}`, l);

      state = {
        preferences: { ...state.preferences, ...backup.preferences },
        folders: mergeById(state.folders, backup.folders),
        tags: mergeById(state.tags, backup.tags),
        tasks: mergeById(state.tasks, backup.tasks),
        countdownCategories: mergeStringsCI(state.countdownCategories, backup.countdownCategories),
        countdowns: mergeById(state.countdowns, backup.countdowns),
        habitCategories: mergeStringsCI(state.habitCategories, backup.habitCategories),
        habits: mergeById(state.habits, backup.habits),
        habitLogs: Array.from(logMap.values())
      };
    }
    saveState();
    applyThemeAndTypography();
    renderAll();
    if (window.DayMarkCloud) {
      window.DayMarkCloud.pushAllState(state, replaceAll);
    }
  }

  // ---------------------------------------------------------------------------
  // Theme, Accent, Typography
  // ---------------------------------------------------------------------------
  const systemLightMq = window.matchMedia("(prefers-color-scheme: light)");

  function resolvedTheme() {
    const mode = state.preferences.themeMode;
    if (mode === "system") return systemLightMq.matches ? "light" : "oled_dark";
    return mode === "light" ? "light" : "oled_dark";
  }

  function isLightHex(hex) {
    const clean = hex.replace("#", "");
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 0;
    const b = parseInt(clean.slice(4, 6), 16) || 0;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 152;
  }

  function mixHex(hexA, hexB, t) {
    const a = hexA.replace("#", "");
    const b = hexB.replace("#", "");
    const r = Math.round((parseInt(a.slice(0, 2), 16) || 0) * (1 - t) + (parseInt(b.slice(0, 2), 16) || 0) * t);
    const g = Math.round((parseInt(a.slice(2, 4), 16) || 0) * (1 - t) + (parseInt(b.slice(2, 4), 16) || 0) * t);
    const bl = Math.round((parseInt(a.slice(4, 6), 16) || 0) * (1 - t) + (parseInt(b.slice(4, 6), 16) || 0) * t);
    return `#${[r, g, bl].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("")}`;
  }

  function applyThemeAndTypography() {
    const root = document.documentElement;
    const isLight = resolvedTheme() === "light";
    root.dataset.theme = isLight ? "light" : "oled_dark";
    root.dataset.accent = state.preferences.colorTheme;
    const custom = state.preferences.customAccentHex;
    if (custom && /^#[0-9A-Fa-f]{6}$/.test(custom)) {
      const primary = isLight && isLightHex(custom) ? mixHex(custom, "#000000", 0.30) : custom;
      const onPrimary = isLightHex(primary) ? "#0b0e11" : "#ffffff";
      const container = isLight ? mixHex("#ffffff", primary, 0.16) : mixHex("#000000", primary, 0.22);
      const onContainer = isLight ? mixHex(primary, "#000000", 0.50) : mixHex(primary, "#ffffff", 0.55);
      root.style.setProperty("--primary", primary);
      root.style.setProperty("--on-primary", onPrimary);
      root.style.setProperty("--primary-container", container);
      root.style.setProperty("--on-primary-container", onContainer);
    } else {
      root.style.removeProperty("--primary");
      root.style.removeProperty("--on-primary");
      root.style.removeProperty("--primary-container");
      root.style.removeProperty("--on-primary-container");
    }
    const fontKey = state.preferences.fontOption;
    const stack = (fontKey === "custom" && customFontName)
      ? `"${customFontName}", system-ui, sans-serif`
      : (FONT_STACKS[fontKey] || FONT_STACKS.kalpurush);
    root.style.setProperty("--font-family", stack);
    root.style.setProperty("--font-scale", String(state.preferences.fontScale));
  }

  systemLightMq.addEventListener("change", () => {
    if (state.preferences.themeMode === "system") {
      applyThemeAndTypography();
      if (ui.tab === "settings") renderSettings();
    }
  });

  async function loadSavedCustomFont() {
    try {
      const saved = localStorage.getItem(CUSTOM_FONT_KEY);
      if (!saved) return;
      const meta = JSON.parse(saved);
      if (!meta || !meta.name || !meta.dataUrl) return;
      const face = new FontFace(meta.name, `url(${meta.dataUrl})`);
      await face.load();
      document.fonts.add(face);
      customFontName = meta.name;
      applyThemeAndTypography();
    } catch (_err) {
      // Ignore corrupt cached font
    }
  }

  // ---------------------------------------------------------------------------
  // Toast / Snackbar
  // ---------------------------------------------------------------------------
  const toastEl = document.getElementById("toast");
  const toastMsgEl = document.getElementById("toast-message");
  const toastActionEl = document.getElementById("toast-action");

  toastActionEl.addEventListener("click", () => {
    if (toastActionCb) {
      const cb = toastActionCb;
      toastActionCb = null;
      cb();
    }
    hideToast();
  });

  function hideToast() {
    toastEl.classList.add("hidden");
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
  }

  function showToast(message, actionLabel, onAction) {
    toastMsgEl.textContent = message;
    if (actionLabel && typeof onAction === "function") {
      toastActionEl.textContent = actionLabel;
      toastActionEl.classList.remove("hidden");
      toastActionCb = onAction;
    } else {
      toastActionEl.classList.add("hidden");
      toastActionCb = null;
    }
    toastEl.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, actionLabel ? 5000 : 3000);
  }

  // Minimal synthesized chime via Web Audio API (zero external audio files)
  let sharedAudioCtx = null;
  function playCompleteChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
      if (sharedAudioCtx.state === "suspended") sharedAudioCtx.resume();
      const now = sharedAudioCtx.currentTime;
      const playTone = (freq, startOffset, duration, peakGain) => {
        const osc = sharedAudioCtx.createOscillator();
        const gain = sharedAudioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(sharedAudioCtx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.02);
      };
      playTone(587.33, 0, 0.16, 0.09);     // D5
      playTone(880.0, 0.055, 0.22, 0.085); // A5
    } catch (_err) {
      // Ignore audio errors if blocked or unsupported
    }
  }

  // ---------------------------------------------------------------------------
  // Modal & Context Menu
  // ---------------------------------------------------------------------------
  const modalBackdrop = document.getElementById("modal-backdrop");
  const modalCard = document.getElementById("modal-card");
  const contextMenu = document.getElementById("context-menu");

  function openModal(contentNodes) {
    clearChildren(modalCard);
    const list = Array.isArray(contentNodes) ? contentNodes : [contentNodes];
    list.forEach((n) => n && modalCard.appendChild(n));
    modalBackdrop.classList.remove("hidden");
  }

  function closeModal() {
    closeDatePicker();
    modalBackdrop.classList.add("hidden");
    clearChildren(modalCard);
  }

  modalBackdrop.addEventListener("mousedown", (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  // ---------------------------------------------------------------------------
  // Custom Sunday-First Calendar Date Picker Popover
  // ---------------------------------------------------------------------------
  const datePickerEl = document.getElementById("datepicker-popover");
  let dpState = null;

  function formatFriendlyDayKey(dayKey) {
    if (!dayKey) return "No deadline";
    const ms = fromDayKey(dayKey);
    const diff = dayDiff(Date.now(), ms);
    if (diff === 0) return "Today";
    if (diff === 1) return "Tomorrow";
    if (diff === -1) return "Yesterday";
    return formatShortDate(ms);
  }

  function closeDatePicker() {
    datePickerEl.classList.add("hidden");
    clearChildren(datePickerEl);
    dpState = null;
  }

  function positionDatePicker(anchorEl) {
    if (!anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const popRect = datePickerEl.getBoundingClientRect();
    const margin = 8;
    let top = rect.bottom + 6;
    if (top + popRect.height > window.innerHeight - margin) {
      const above = rect.top - popRect.height - 6;
      top = above >= margin ? above : Math.max(margin, window.innerHeight - popRect.height - margin);
    }
    let left = rect.left;
    if (left + popRect.width > window.innerWidth - margin) {
      left = Math.max(margin, rect.right - popRect.width);
    }
    if (left < margin) left = margin;
    datePickerEl.style.top = `${top}px`;
    datePickerEl.style.left = `${left}px`;
  }

  function renderDatePicker() {
    if (!dpState) return;
    clearChildren(datePickerEl);
    const { year, month, selectedKey, allowClear, onSelect, anchorEl } = dpState;
    const monthDate = new Date(year, month, 1);
    const todayKey = toDayKey(Date.now());
    const firstWeekday = monthDate.getDay(); // 0 = Sunday
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    const header = el("div", { className: "dp-header" }, [
      el("button", {
        type: "button",
        className: "icon-btn sm",
        "aria-label": "Previous month",
        onClick: () => {
          dpState.month -= 1;
          if (dpState.month < 0) { dpState.month = 11; dpState.year -= 1; }
          renderDatePicker();
        }
      }, iconSvg(["m15 18-6-6 6-6"], 16)),
      el("div", {
        className: "dp-title",
        textContent: monthDate.toLocaleDateString(undefined, { month: "long", year: "numeric" })
      }),
      el("button", {
        type: "button",
        className: "icon-btn sm",
        "aria-label": "Next month",
        onClick: () => {
          dpState.month += 1;
          if (dpState.month > 11) { dpState.month = 0; dpState.year += 1; }
          renderDatePicker();
        }
      }, iconSvg(["m9 18 6-6-6-6"], 16))
    ]);

    const weekdays = el("div", { className: "dp-weekdays" },
      WEEKDAYS_SHORT.map((label, idx) =>
        el("span", {
          className: idx === 0 ? "dp-sun" : ((idx === 5 || idx === 6) ? "dp-holiday" : ""),
          textContent: label
        })
      )
    );

    const grid = el("div", { className: "dp-grid" });
    const cells = [];
    // Leading days from previous month (Sunday-first)
    for (let i = firstWeekday - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const py = month === 0 ? year - 1 : year;
      const pm = month === 0 ? 11 : month - 1;
      cells.push({ day: d, key: toDayKey(new Date(py, pm, d).getTime()), outside: true });
    }
    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, key: toDayKey(new Date(year, month, d).getTime()), outside: false });
    }
    // Trailing days to complete 7-col rows (up to 42 for consistent height)
    let nextDay = 1;
    while (cells.length % 7 !== 0) {
      const ny = month === 11 ? year + 1 : year;
      const nm = month === 11 ? 0 : month + 1;
      cells.push({ day: nextDay, key: toDayKey(new Date(ny, nm, nextDay).getTime()), outside: true });
      nextDay++;
    }

    cells.forEach((cell) => {
      const isSelected = Boolean(selectedKey) && cell.key === selectedKey;
      const isToday = cell.key === todayKey;
      const dow = new Date(fromDayKey(cell.key)).getDay();
      const isHoliday = dow === 5 || dow === 6;
      grid.appendChild(
        el("button", {
          type: "button",
          className: "dp-day" + (cell.outside ? " outside" : "") + (isHoliday && !isSelected && !isToday ? " holiday" : "") + (isToday ? " today" : "") + (isSelected ? " selected" : ""),
          onClick: () => {
            closeDatePicker();
            onSelect(cell.key);
          }
        }, String(cell.day))
      );
    });

    const footer = el("div", { className: "dp-footer" }, [
      allowClear
        ? el("button", {
            type: "button",
            className: "dp-foot-btn muted",
            onClick: () => { closeDatePicker(); onSelect(""); }
          }, "Clear")
        : el("span"),
      el("button", {
        type: "button",
        className: "dp-foot-btn",
        onClick: () => { closeDatePicker(); onSelect(todayKey); }
      }, "Today")
    ]);

    datePickerEl.appendChild(header);
    datePickerEl.appendChild(weekdays);
    datePickerEl.appendChild(grid);
    datePickerEl.appendChild(footer);
    datePickerEl.classList.remove("hidden");
    positionDatePicker(anchorEl);
  }

  function openDatePicker(anchorEl, currentDayKey, opts) {
    if (dpState && dpState.anchorEl === anchorEl && !datePickerEl.classList.contains("hidden")) {
      closeDatePicker();
      return;
    }
    const baseMs = currentDayKey ? fromDayKey(currentDayKey) : startOfDay(Date.now());
    const base = new Date(baseMs);
    dpState = {
      anchorEl,
      year: base.getFullYear(),
      month: base.getMonth(),
      selectedKey: currentDayKey || "",
      allowClear: Boolean(opts && opts.allowClear),
      onSelect: (opts && typeof opts.onSelect === "function") ? opts.onSelect : () => {}
    };
    renderDatePicker();
  }

  function parseEditableDateInput(raw) {
    const s = String(raw || "").trim().toLowerCase();
    if (!s) return "";
    if (s === "today") return toDayKey(Date.now());
    if (s === "tomorrow") return toDayKey(Date.now() + DAY_MS);
    if (s === "yesterday") return toDayKey(Date.now() - DAY_MS);
    const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (iso) {
      const y = Number(iso[1]);
      const m = Number(iso[2]);
      const d = Number(iso[3]);
      if (y >= 1970 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        const dt = new Date(y, m - 1, d);
        if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) {
          return toDayKey(dt.getTime());
        }
      }
    }
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed)) {
      const dt = new Date(parsed);
      if (dt.getFullYear() >= 1970 && dt.getFullYear() <= 2100) {
        return toDayKey(dt.getTime());
      }
    }
    return null;
  }

  function createDatePickerField(initialDayKey, opts) {
    let value = initialDayKey || "";
    const allowClear = Boolean(opts && opts.allowClear);
    const notify = () => {
      if (opts && typeof opts.onChange === "function") opts.onChange(value);
    };

    const textInput = el("input", {
      type: "text",
      className: "date-field-input",
      placeholder: "YYYY-MM-DD or pick date",
      value: value,
      title: "Type YYYY-MM-DD, 'today', 'tomorrow', or press ~ / click calendar",
      "aria-label": (opts && opts.ariaLabel) || "Date"
    });
    textInput.value = value;

    const clearBtn = allowClear
      ? el("button", {
          type: "button",
          className: "date-field-clear-btn" + (value ? "" : " hidden"),
          title: "Clear date",
          "aria-label": "Clear date",
          onClick: () => {
            setFieldValue("");
            notify();
          }
        }, "×")
      : null;

    const calBtn = el("button", {
      type: "button",
      className: "date-field-cal-btn",
      title: "Open calendar",
      "aria-label": "Open calendar",
      onClick: () => {
        openDatePicker(wrap, value, {
          allowClear,
          onSelect: (nextKey) => {
            setFieldValue(nextKey || "");
            notify();
            textInput.focus();
          }
        });
      }
    }, iconSvg([
      { tag: "rect", attrs: { x: "3", y: "4", width: "18", height: "17", rx: "3" } },
      "M16 2v4M8 2v4M3 10h18"
    ], 16));

    const wrap = el("div", { className: "date-field-wrap" }, [textInput, clearBtn, calBtn]);

    function setFieldValue(nextKey) {
      value = nextKey || "";
      textInput.value = value;
      if (clearBtn) clearBtn.classList.toggle("hidden", !value);
    }

    textInput.addEventListener("input", () => {
      if (textInput.value.includes("~")) {
        textInput.value = textInput.value.replace(/~/g, "");
        openDatePicker(wrap, value, {
          allowClear,
          onSelect: (nextKey) => {
            setFieldValue(nextKey || "");
            notify();
            textInput.focus();
          }
        });
        return;
      }
      const parsed = parseEditableDateInput(textInput.value);
      if (parsed !== null) {
        value = parsed;
        if (clearBtn) clearBtn.classList.toggle("hidden", !value);
        notify();
      }
    });

    textInput.addEventListener("blur", () => {
      const trimmed = textInput.value.trim();
      if (!trimmed) {
        if (allowClear) {
          setFieldValue("");
          notify();
        } else {
          textInput.value = value;
        }
        return;
      }
      const parsed = parseEditableDateInput(trimmed);
      if (parsed !== null) {
        setFieldValue(parsed);
        notify();
      } else {
        textInput.value = value;
      }
    });

    textInput.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" && e.altKey) {
        e.preventDefault();
        openDatePicker(wrap, value, {
          allowClear,
          onSelect: (nextKey) => {
            setFieldValue(nextKey || "");
            notify();
            textInput.focus();
          }
        });
      }
    });

    return {
      el: wrap,
      focusEl: textInput,
      getValue: () => {
        const parsed = parseEditableDateInput(textInput.value);
        if (parsed !== null) return parsed;
        return value;
      },
      setValue: (nextKey) => setFieldValue(nextKey),
      openCalendar: () => {
        openDatePicker(wrap, value, {
          allowClear,
          onSelect: (nextKey) => {
            setFieldValue(nextKey || "");
            notify();
            if (opts && typeof opts.onCalendarDone === "function") opts.onCalendarDone();
          }
        });
      }
    };
  }

  document.addEventListener("mousedown", (e) => {
    if (!datePickerEl.classList.contains("hidden") && !datePickerEl.contains(e.target) && !(dpState && dpState.anchorEl && dpState.anchorEl.contains(e.target))) {
      closeDatePicker();
    }
  });
  window.addEventListener("resize", closeDatePicker);

  function openContextMenu(clientX, clientY, items) {
    clearChildren(contextMenu);
    for (const item of items) {
      contextMenu.appendChild(
        el("button", {
          type: "button",
          className: "ctx-item" + (item.danger ? " danger" : ""),
          role: "menuitem",
          onClick: () => {
            closeContextMenu();
            item.onClick();
          }
        }, [
          item.icon ? el("span", { textContent: item.icon, "aria-hidden": "true" }) : null,
          el("span", { textContent: item.label })
        ])
      );
    }
    contextMenu.classList.remove("hidden");
    const rect = contextMenu.getBoundingClientRect();
    const x = Math.min(window.innerWidth - rect.width - 8, Math.max(8, clientX));
    const y = Math.min(window.innerHeight - rect.height - 8, Math.max(8, clientY));
    contextMenu.style.left = `${x}px`;
    contextMenu.style.top = `${y}px`;
  }

  function closeContextMenu() {
    contextMenu.classList.add("hidden");
    clearChildren(contextMenu);
  }

  document.addEventListener("mousedown", (e) => {
    if (!contextMenu.classList.contains("hidden") && !contextMenu.contains(e.target)) {
      closeContextMenu();
    }
  });
  window.addEventListener("resize", closeContextMenu);

  // ---------------------------------------------------------------------------
  // Helper lookups
  // ---------------------------------------------------------------------------
  function getFolder(id) {
    return state.folders.find((f) => f.id === id) || null;
  }

  function getTagObj(name) {
    const low = String(name || "").toLowerCase();
    return state.tags.find((t) => t.name.toLowerCase() === low) || null;
  }

  function getTagColor(name) {
    const found = getTagObj(name);
    return found ? safeHex(found.colorHex, "#818CF8") : "#818CF8";
  }

  function getTagIcon(name) {
    const found = getTagObj(name);
    return (found && found.iconKey) ? found.iconKey : "🏷️";
  }

  function ensureTagExists(name) {
    const clean = String(name || "").trim().replace(/^#+/, "").slice(0, 32);
    if (!clean) return;
    const exists = state.tags.some((t) => t.name.toLowerCase() === clean.toLowerCase());
    if (!exists) {
      const now = Date.now();
      const nextSort = state.tags.reduce((mx, t) => Math.max(mx, Number(t.sortOrder) || 0), -1) + 1;
      const newTag = {
        id: uid(),
        name: clean,
        colorHex: SWATCH_COLORS[state.tags.length % SWATCH_COLORS.length],
        iconKey: "🏷️",
        sortOrder: nextSort,
        createdAtMs: now,
        updatedAtMs: now
      };
      state.tags.push(newTag);
      if (window.DayMarkCloud) window.DayMarkCloud.upsertTag(newTag);
    }
  }

  function getHabitLogStatus(habitId, dayKey) {
    const found = state.habitLogs.find((l) => l.habitId === habitId && l.dayKey === dayKey);
    return found ? found.status : "NONE";
  }

  function setHabitLogStatus(habitId, dayKey, nextStatus) {
    const idx = state.habitLogs.findIndex((l) => l.habitId === habitId && l.dayKey === dayKey);
    if (nextStatus === "NONE") {
      if (idx !== -1) state.habitLogs.splice(idx, 1);
    } else if (idx !== -1) {
      state.habitLogs[idx].status = nextStatus;
    } else {
      state.habitLogs.push({ habitId, dayKey, status: nextStatus });
    }
    saveState();
    if (window.DayMarkCloud && typeof window.DayMarkCloud.setHabitLog === "function") {
      window.DayMarkCloud.setHabitLog(habitId, dayKey, nextStatus);
    }
  }

  function nextHabitStatus(cur) {
    if (cur === "NONE") return "DONE";
    if (cur === "DONE") return "MISSED";
    if (cur === "MISSED") return "SKIPPED";
    return "NONE";
  }

  function computeHabitStreak(habitId) {
    const logMap = new Map();
    for (const l of state.habitLogs) {
      if (l.habitId === habitId) logMap.set(l.dayKey, l.status);
    }
    let streak = 0;
    const today = startOfDay(Date.now());
    let cursor = today;
    if (logMap.get(toDayKey(cursor)) !== "DONE") {
      cursor -= DAY_MS;
    }
    for (let i = 0; i < 3650; i++) {
      const st = logMap.get(toDayKey(cursor));
      if (st === "DONE") {
        streak++;
        cursor -= DAY_MS;
      } else if (st === "SKIPPED") {
        cursor -= DAY_MS;
      } else {
        break;
      }
    }
    return streak;
  }

  function computeBestStreak(habitId) {
    const days = state.habitLogs
      .filter((l) => l.habitId === habitId && (l.status === "DONE" || l.status === "SKIPPED"))
      .sort((a, b) => a.dayKey.localeCompare(b.dayKey));
    let best = 0;
    let cur = 0;
    let prevDayMs = null;
    for (const l of days) {
      const dMs = fromDayKey(l.dayKey);
      const consecutive = prevDayMs !== null && Math.round((dMs - prevDayMs) / DAY_MS) === 1;
      if (!consecutive) cur = 0;
      if (l.status === "DONE") {
        cur++;
        if (cur > best) best = cur;
      }
      prevDayMs = dMs;
    }
    return best;
  }

  // ---------------------------------------------------------------------------
  // Smart Quick-Add Parser (#tag, !1-5 stars, ~date)
  // ---------------------------------------------------------------------------
  function parseQuickAdd(raw) {
    let text = String(raw || "");
    const tags = [];
    if (ui.selectedTagName && !text.includes("#")) {
      tags.push(ui.selectedTagName);
    }
    let starRating = null;

    // Star priority tokens: !5, !4, !3, !2, !1, !0, !high, !urgent, !med, !low, !none
    text = text.replace(/(^|\s)!([a-zA-Z0-9!]+)/g, (match, pre, tok) => {
      const low = tok.toLowerCase();
      if (low === "5" || low === "urgent" || low === "high" || low === "h" || low === "p1" || low === "!") { starRating = 5; return pre; }
      if (low === "4") { starRating = 4; return pre; }
      if (low === "3" || low === "med" || low === "medium" || low === "normal" || low === "m" || low === "p2") { starRating = 3; return pre; }
      if (low === "2") { starRating = 2; return pre; }
      if (low === "1" || low === "low" || low === "l" || low === "p3") { starRating = 1; return pre; }
      if (low === "0" || low === "none" || low === "clear") { starRating = 0; return pre; }
      return match;
    });

    // Tag tokens: #tag (and @tag accepted as alias)
    text = text.replace(/(^|\s)[#@]([^\s#@]+)/g, (_match, pre, tok) => {
      const clean = tok.trim().slice(0, 32);
      if (clean && !tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
        tags.push(clean);
      }
      return pre;
    });

    const title = text.replace(/\s+/g, " ").trim();
    return { title, tags, starRating };
  }

  const quickInput = document.getElementById("quick-add-input");
  const quickDateInput = document.getElementById("quick-add-date");
  const quickDateBtn = document.getElementById("quick-add-date-btn");
  const quickDateLabel = document.getElementById("quick-add-date-label");
  const quickSuggestions = document.getElementById("quick-suggestions");
  const quickStarsHost = document.getElementById("quick-add-stars");
  const quickStarsBar = createStarRatingBar(0, null, { compact: true, showLabel: false });
  if (quickStarsHost) quickStarsHost.appendChild(quickStarsBar.el);

  function setQuickDate(dayKey, isExplicit) {
    quickDateInput.value = dayKey || toDayKey(Date.now());
    if (isExplicit && dayKey) {
      quickDateLabel.textContent = formatFriendlyDayKey(quickDateInput.value);
    } else {
      quickDateLabel.textContent = "Pick date";
    }
  }
  function resetQuickDate() {
    setQuickDate(toDayKey(Date.now()), false);
  }
  resetQuickDate();
  function openQuickDateCalendar() {
    openDatePicker(quickDateBtn, quickDateInput.value, {
      allowClear: true,
      onSelect: (nextKey) => {
        if (nextKey) {
          setQuickDate(nextKey, true);
        } else {
          setQuickDate("", false);
        }
        quickInput.focus();
      }
    });
  }
  quickDateBtn.addEventListener("click", openQuickDateCalendar);

  function closeQuickSuggestions() {
    quickSuggestions.classList.add("hidden");
    quickSuggestState = null;
    quickInput.removeAttribute("aria-activedescendant");
  }

  function applyQuickSuggestion(idx) {
    if (!quickSuggestState || !quickSuggestState.items.length) return;
    const clamped = ((idx % quickSuggestState.items.length) + quickSuggestState.items.length) % quickSuggestState.items.length;
    const item = quickSuggestState.items[clamped];
    const { startIdx, endIdx } = quickSuggestState;
    const v = quickInput.value;
    quickInput.value = v.slice(0, startIdx) + item.insert + v.slice(endIdx);
    const nextPos = startIdx + item.insert.length;
    quickInput.focus();
    quickInput.setSelectionRange(nextPos, nextPos);
    updateQuickSuggestions();
  }

  function renderQuickSuggestionsHighlight() {
    if (!quickSuggestState) return;
    const buttons = quickSuggestions.querySelectorAll(".suggestion-pill");
    buttons.forEach((btn, idx) => {
      const isActive = idx === quickSuggestState.activeIndex;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
      if (isActive) {
        quickInput.setAttribute("aria-activedescendant", btn.id);
        if (typeof btn.scrollIntoView === "function") btn.scrollIntoView({ block: "nearest" });
      }
    });
  }

  function updateQuickSuggestions() {
    const val = quickInput.value;
    const caret = quickInput.selectionStart !== null ? quickInput.selectionStart : val.length;
    const before = val.slice(0, caret);
    const match = before.match(/(?:^|\s)([@#!])([^\s@#!]*)$/);
    if (!match) {
      closeQuickSuggestions();
      return;
    }
    const trigger = match[1];
    const query = match[2].toLowerCase();
    const startIdx = before.length - query.length - 1;
    let items = [];

    if (trigger === "#" || trigger === "@") {
      const tagMap = new Map();
      sortTagsList(state.tags).forEach((t) => tagMap.set(t.name.toLowerCase(), { name: t.name, icon: t.iconKey || "🏷️" }));
      state.tasks.forEach((t) => t.tags.forEach((tn) => {
        if (!tagMap.has(tn.toLowerCase())) tagMap.set(tn.toLowerCase(), { name: tn, icon: "🏷️" });
      }));
      items = Array.from(tagMap.values())
        .filter((t) => !query || t.name.toLowerCase().includes(query))
        .slice(0, 8)
        .map((t) => ({ label: `${t.icon} #${t.name}`, hint: "Tag", insert: `#${t.name} ` }));
      if (query && !items.some((i) => i.insert.trim().toLowerCase() === "#" + query)) {
        items.unshift({ label: `🏷️ Create #${match[2]}`, hint: "New tag", insert: `#${match[2]} ` });
      }
    } else if (trigger === "!") {
      items = [
        { label: "★★★★★ Urgent", hint: "!5", insert: "!5 " },
        { label: "★★★★☆ High", hint: "!4", insert: "!4 " },
        { label: "★★★☆☆ Medium", hint: "!3", insert: "!3 " },
        { label: "★★☆☆☆ Low", hint: "!2", insert: "!2 " },
        { label: "★☆☆☆☆ Minimal", hint: "!1", insert: "!1 " }
      ].filter((x) => !query || x.label.toLowerCase().includes(query) || x.hint.includes(query));
    }

    if (items.length === 0) {
      closeQuickSuggestions();
      return;
    }

    const prevKey = quickSuggestState && quickSuggestState.items[quickSuggestState.activeIndex]
      ? quickSuggestState.items[quickSuggestState.activeIndex].insert
      : null;
    let activeIndex = prevKey ? items.findIndex((i) => i.insert === prevKey) : 0;
    if (activeIndex < 0) activeIndex = 0;

    quickSuggestState = { startIdx, endIdx: caret, items, activeIndex };
    clearChildren(quickSuggestions);
    items.forEach((item, idx) => {
      const optBtn = el("button", {
        type: "button",
        id: `quick-suggest-opt-${idx}`,
        className: "suggestion-pill" + (idx === activeIndex ? " active" : ""),
        role: "option",
        "aria-selected": idx === activeIndex ? "true" : "false",
        onMouseEnter: () => {
          if (quickSuggestState) {
            quickSuggestState.activeIndex = idx;
            renderQuickSuggestionsHighlight();
          }
        },
        onMouseDown: (e) => {
          e.preventDefault();
          applyQuickSuggestion(idx);
        }
      }, [
        el("span", { textContent: item.label }),
        item.hint ? el("span", { className: "suggestion-hint", textContent: item.hint }) : null
      ]);
      quickSuggestions.appendChild(optBtn);
    });
    quickSuggestions.classList.remove("hidden");
    renderQuickSuggestionsHighlight();
  }

  function submitQuickAdd() {
    const raw = quickInput.value.trim();
    if (!raw) {
      quickInput.focus();
      return;
    }
    const parsed = parseQuickAdd(raw);
    const title = parsed.title || raw;
    const dueKey = quickDateInput.value || toDayKey(Date.now());
    const { millis, hasDueTime } = combineDateAndTime(dueKey, "");
    const now = Date.now();
    const starRating = parsed.starRating !== null ? parsed.starRating : quickStarsBar.getValue();
    parsed.tags.forEach(ensureTagExists);
    const newTask = {
      id: uid(),
      title,
      notes: "",
      folderId: "",
      tags: parsed.tags,
      dueDateMillis: millis,
      hasDueTime,
      priority: starsToPriority(starRating),
      starRating,
      status: "ACTIVE",
      reminderEnabled: false,
      reminderOffsetMinutes: state.preferences.defaultReminderOffsetMinutes,
      createdAtMs: now,
      updatedAtMs: now
    };
    state.tasks.unshift(newTask);
    saveState();
    if (window.DayMarkCloud) window.DayMarkCloud.upsertTask(newTask);
    quickInput.value = "";
    quickStarsBar.setValue(0);
    closeQuickSuggestions();
    resetQuickDate();
    showToast("Task added");
    renderAll();
    quickInput.focus();
  }

  quickInput.addEventListener("input", () => {
    const val = quickInput.value;
    const caret = quickInput.selectionStart !== null ? quickInput.selectionStart : val.length;
    if (caret > 0 && val[caret - 1] === "~" && (caret === 1 || /\s/.test(val[caret - 2]))) {
      quickInput.value = val.slice(0, caret - 1) + val.slice(caret);
      const nextPos = caret - 1;
      quickInput.setSelectionRange(nextPos, nextPos);
      closeQuickSuggestions();
      openQuickDateCalendar();
      return;
    }
    updateQuickSuggestions();
  });
  quickInput.addEventListener("click", updateQuickSuggestions);
  quickInput.addEventListener("blur", () => {
    setTimeout(() => closeQuickSuggestions(), 160);
  });
  quickInput.addEventListener("keydown", (e) => {
    const dropdownOpen = quickSuggestState && quickSuggestState.items.length > 0 && !quickSuggestions.classList.contains("hidden");
    if (dropdownOpen) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        quickSuggestState.activeIndex = (quickSuggestState.activeIndex + 1) % quickSuggestState.items.length;
        renderQuickSuggestionsHighlight();
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        quickSuggestState.activeIndex = (quickSuggestState.activeIndex - 1 + quickSuggestState.items.length) % quickSuggestState.items.length;
        renderQuickSuggestionsHighlight();
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        applyQuickSuggestion(quickSuggestState.activeIndex);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        closeQuickSuggestions();
        return;
      }
    }
    if (e.key === "Enter") {
      e.preventDefault();
      submitQuickAdd();
    } else if (e.key === "Escape") {
      closeQuickSuggestions();
    }
  });
  document.getElementById("btn-quick-save").addEventListener("click", submitQuickAdd);
  document.getElementById("btn-quick-expand").addEventListener("click", () => {
    const parsed = parseQuickAdd(quickInput.value);
    const dueKey = quickDateInput.value || toDayKey(Date.now());
    openTaskEditorModal(null, {
      title: parsed.title,
      tags: parsed.tags,
      starRating: parsed.starRating !== null ? parsed.starRating : quickStarsBar.getValue(),
      dueDayKey: dueKey,
      onSaved: () => {
        quickInput.value = "";
        quickStarsBar.setValue(0);
        resetQuickDate();
      }
    });
  });

  // ---------------------------------------------------------------------------
  // Navigation & Topbar
  // ---------------------------------------------------------------------------
  const tabMeta = {
    tasks: { title: "Tasks", addLabel: "New Task" },
    calendar: { title: "Calendar", addLabel: "New Task" },
    countdown: { title: "Countdown", addLabel: "New Event" },
    habits: { title: "Habits", addLabel: "New Habit" },
    settings: { title: "Settings", addLabel: null }
  };

  function setTab(nextTab) {
    if (nextTab === "settings" && ui.tab !== "settings") {
      ui.lastTab = ui.tab;
    }
    ui.tab = nextTab;
    closeContextMenu();
    closeQuickSuggestions();
    renderAll();
  }

  document.querySelectorAll(".nav-item[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => setTab(btn.dataset.tab));
  });
  document.getElementById("nav-settings-sidebar").addEventListener("click", () => setTab("settings"));
  document.getElementById("btn-top-settings").addEventListener("click", () => {
    setTab(ui.tab === "settings" ? ui.lastTab : "settings");
  });
  document.getElementById("btn-back-from-settings").addEventListener("click", () => setTab(ui.lastTab || "tasks"));

  document.getElementById("btn-primary-add").addEventListener("click", () => {
    if (ui.tab === "calendar") {
      openTaskEditorModal(null, { dueDayKey: ui.calSelectedDayKey });
    } else if (ui.tab === "countdown") {
      openCountdownEditorModal(null);
    } else if (ui.tab === "habits") {
      openHabitEditorModal(null);
    } else {
      openTaskEditorModal(null, {
        dueDayKey: toDayKey(Date.now()),
        tags: ui.selectedTagName ? [ui.selectedTagName] : []
      });
    }
  });

  const globalSearch = document.getElementById("global-search");
  globalSearch.addEventListener("input", () => {
    ui.searchQuery = globalSearch.value;
    if (ui.tab !== "tasks" && ui.searchQuery.trim()) {
      ui.tab = "tasks";
    }
    renderAll();
  });

  // ---------------------------------------------------------------------------
  // Render: Chrome / Sidebar / Topbar
  // ---------------------------------------------------------------------------
  function renderChrome() {
    const activeTasksCount = state.tasks.filter((t) => t.status === "ACTIVE").length;
    document.getElementById("sidebar-status").textContent = `${activeTasksCount} active`;
    document.getElementById("badge-tasks").textContent = String(activeTasksCount);
    document.getElementById("badge-countdown").textContent = String(state.countdowns.length);
    document.getElementById("badge-habits").textContent = String(state.habits.length);

    document.querySelectorAll(".nav-item[data-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === ui.tab);
    });
    document.getElementById("nav-settings-sidebar").classList.toggle("active", ui.tab === "settings");
    document.getElementById("btn-back-from-settings").classList.toggle("hidden", ui.tab !== "settings");
    document.getElementById("btn-top-settings").classList.toggle("hidden", ui.tab === "settings");

    const meta = tabMeta[ui.tab] || tabMeta.tasks;
    document.getElementById("page-title").textContent = meta.title;

    let sub = `${activeTasksCount} active`;
    if (ui.tab === "calendar") sub = formatFullDate(fromDayKey(ui.calSelectedDayKey));
    else if (ui.tab === "countdown") sub = `${state.countdowns.length} upcoming ${state.countdowns.length === 1 ? "event" : "events"}`;
    else if (ui.tab === "habits") sub = `${state.habits.length} tracked ${state.habits.length === 1 ? "habit" : "habits"}`;
    else if (ui.tab === "settings") sub = "Preferences, TAGS & JSON backup";
    document.getElementById("page-subtitle").textContent = sub;

    const addBtn = document.getElementById("btn-primary-add");
    const addLabel = document.getElementById("btn-primary-add-label");
    if (meta.addLabel) {
      addBtn.classList.remove("hidden");
      addLabel.textContent = meta.addLabel;
    } else {
      addBtn.classList.add("hidden");
    }

    document.getElementById("topbar-search-wrap").classList.toggle("hidden", ui.tab === "settings");

    document.querySelectorAll(".view").forEach((v) => {
      v.classList.toggle("active", v.id === `view-${ui.tab}`);
    });

    // Sidebar TAGS (folder-style customizable list)
    const st = document.getElementById("sidebar-tags");
    clearChildren(st);
    const allTags = sortTagsList(state.tags);
    if (allTags.length === 0) {
      st.appendChild(el("span", { className: "subtitle", textContent: "No tags yet", style: { fontSize: "0.74rem", padding: "2px 4px" } }));
    } else {
      allTags.forEach((t) => {
        const cnt = state.tasks.filter((task) => task.status === "ACTIVE" && task.tags.some((tn) => tn.toLowerCase() === t.name.toLowerCase())).length;
        const tc = safeHex(t.colorHex, "#818CF8");
        const isSel = Boolean(ui.selectedTagName && ui.selectedTagName.toLowerCase() === t.name.toLowerCase());
        st.appendChild(
          el("button", {
            type: "button",
            className: "sidebar-tag-row-btn" + (isSel ? " active" : ""),
            style: isSel ? { color: tc, background: hexAlpha(tc, 0.2) } : null,
            onClick: () => {
              ui.selectedTagName = isSel ? null : t.name;
              ui.tab = "tasks";
              renderAll();
            },
            onContextMenu: (e) => {
              e.preventDefault();
              openContextMenu(e.clientX, e.clientY, [
                { label: "Edit tag", icon: "✏️", onClick: () => openTagEditorModal(t) },
                { label: "Delete tag", icon: "🗑️", danger: true, onClick: () => deleteTag(t) }
              ]);
            }
          }, [
            el("span", { textContent: t.iconKey || "🏷️" }),
            el("span", { textContent: `#${t.name}`, style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }),
            el("span", { className: "count", textContent: String(cnt) })
          ])
        );
      });
    }
  }

  const sidebarAddTagBtn = document.getElementById("btn-sidebar-add-tag");
  if (sidebarAddTagBtn) sidebarAddTagBtn.addEventListener("click", () => openTagEditorModal(null));

  // ---------------------------------------------------------------------------
  // Render: Tasks View
  // ---------------------------------------------------------------------------
  function taskMatchesFilters(task) {
    if (ui.statusFilter !== "ALL" && task.status !== ui.statusFilter) return false;
    if (ui.selectedTagName) {
      const target = ui.selectedTagName.toLowerCase();
      if (!task.tags.some((t) => t.toLowerCase() === target)) return false;
    }
    if (ui.statFilter && task.status === "ACTIVE") {
      const due = task.dueDateMillis;
      if (ui.statFilter === "DUE") {
        if (!isOverdue(task)) return false;
      } else if (ui.statFilter === "TODAY") {
        if (due === null || due === undefined || dayDiff(Date.now(), due) !== 0) return false;
      } else if (ui.statFilter === "UPCOMING") {
        if (due === null || due === undefined || dayDiff(Date.now(), due) <= 0) return false;
      }
    }
    const q = ui.searchQuery.trim().toLowerCase();
    if (q) {
      const hay = [
        task.title,
        task.notes,
        task.tags.map((t) => "#" + t).join(" "),
        Array.isArray(task.subtasks) ? task.subtasks.map((st) => st.title).join(" ") : ""
      ].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function sortTasks(list) {
    return [...list].sort((a, b) => {
      const aNoDate = a.dueDateMillis === null || a.dueDateMillis === undefined;
      const bNoDate = b.dueDateMillis === null || b.dueDateMillis === undefined;
      if (aNoDate !== bNoDate) return aNoDate ? 1 : -1;
      if (!aNoDate && !bNoDate && a.dueDateMillis !== b.dueDateMillis) {
        return b.dueDateMillis - a.dueDateMillis; // New date → Old date
      }
      const sa = effectiveStars(a);
      const sb = effectiveStars(b);
      if (sa !== sb) return sb - sa; // High stars → Low stars
      return (b.createdAtMs || 0) - (a.createdAtMs || 0);
    });
  }

  function buildTaskCard(task) {
    const isDone = task.status === "COMPLETED";
    const isMuted = task.status !== "ACTIVE";
    const overdue = isOverdue(task);
    const today = task.dueDateMillis !== null && task.dueDateMillis !== undefined && dayDiff(Date.now(), task.dueDateMillis) === 0;
    const stars = effectiveStars(task);
    const subtasks = sanitizeSubtasks(task.subtasks);
    const hasSubtasks = subtasks.length > 0;
    const completedSubCount = subtasks.filter((st) => st.completed).length;
    const isSubtasksCollapsed = ui.collapsedSubtasks.has(task.id);
    const isAddingSub = ui.addingSubtaskForTaskId === task.id;

    const metaChildren = [];
    if (hasSubtasks) {
      const allSubsDone = completedSubCount === subtasks.length;
      metaChildren.push(
        el("button", {
          type: "button",
          className: "meta-pill subtask-pill" + (allSubsDone ? " all-done" : ""),
          title: isSubtasksCollapsed ? "Show subtasks" : "Hide subtasks",
          "aria-label": isSubtasksCollapsed ? "Show subtasks" : "Hide subtasks",
          onClick: (e) => {
            e.stopPropagation();
            if (ui.collapsedSubtasks.has(task.id)) ui.collapsedSubtasks.delete(task.id);
            else ui.collapsedSubtasks.add(task.id);
            saveCollapsedSubtasks();
            renderAll();
          }
        }, `${isSubtasksCollapsed ? "▸" : "▾"} ${completedSubCount}/${subtasks.length}`)
      );
    }
    if (task.dueDateMillis !== null && task.dueDateMillis !== undefined) {
      metaChildren.push(
        el("span", {
          className: "meta-pill" + (overdue ? " overdue" : (today ? " today" : "")),
          textContent: formatDueLabel(task)
        })
      );
    }
    const recBadge = recurrenceBadge(task.recurrenceType, task.recurrenceIntervalDays);
    if (recBadge) {
      metaChildren.push(
        el("span", {
          className: "meta-pill today",
          textContent: `↻ ${recBadge}`
        })
      );
    }
    if (stars > 0) {
      metaChildren.push(
        el("span", {
          className: "meta-pill star-badge" + (stars === 5 ? " high" : ""),
          title: starRatingLabel(stars),
          textContent: "★".repeat(stars)
        })
      );
    }
    task.tags.forEach((tn) => {
      const c = getTagColor(tn);
      const em = getTagIcon(tn);
      metaChildren.push(
        el("span", {
          className: "meta-pill tag-pill",
          style: { color: c, background: hexAlpha(c, 0.18) },
          textContent: `${em} #${tn}`
        })
      );
    });
    if (task.reminderEnabled && task.status === "ACTIVE") {
      metaChildren.push(el("span", { className: "meta-pill", textContent: "🔔" }));
    }
    if (task.notes) {
      metaChildren.push(el("span", { className: "meta-pill", textContent: "📝" }));
    }
    if (task.status === "SKIPPED") {
      metaChildren.push(el("span", { className: "meta-pill skipped-text", textContent: "Skipped" }));
    } else if (task.status === "ARCHIVED") {
      metaChildren.push(el("span", { className: "meta-pill overdue", textContent: "Archived" }));
    }

    let completingNow = false;
    let cardEl = null;
    let tickBtnEl = null;
    let titleEl = null;

    const commitToggleComplete = () => {
      const recType = normalizeRecurrenceType(task.recurrenceType);
      if (task.status === "ACTIVE" && recType !== "NONE") {
        const snapshot = {
          dueDateMillis: task.dueDateMillis,
          hasDueTime: task.hasDueTime,
          status: task.status,
          subtasks: sanitizeSubtasks(task.subtasks).map((s) => ({ ...s }))
        };
        const nextDue = advanceTaskOccurrenceMillis(task.dueDateMillis, recType, task.recurrenceIntervalDays);
        const resetSubs = sanitizeSubtasks(task.subtasks).map((s) => ({ ...s, completed: false }));
        task.dueDateMillis = nextDue;
        task.subtasks = resetSubs;
        task.status = "ACTIVE";
        task.updatedAtMs = Date.now();
        saveState();
        if (window.DayMarkCloud) {
          if (typeof window.DayMarkCloud.advanceRecurringTask === "function") {
            window.DayMarkCloud.advanceRecurringTask(task.id, nextDue, resetSubs, "ACTIVE");
          } else {
            window.DayMarkCloud.upsertTask(task);
          }
        }
        renderAll();
        showToast(`Moved to ${formatDueLabel(task)}`, "Undo", () => {
          task.dueDateMillis = snapshot.dueDateMillis;
          task.hasDueTime = snapshot.hasDueTime;
          task.status = snapshot.status;
          task.subtasks = snapshot.subtasks;
          task.updatedAtMs = Date.now();
          saveState();
          if (window.DayMarkCloud) window.DayMarkCloud.upsertTask(task);
          renderAll();
        });
        return;
      }
      task.status = task.status === "ACTIVE" ? "COMPLETED" : "ACTIVE";
      task.updatedAtMs = Date.now();
      saveState();
      if (window.DayMarkCloud) window.DayMarkCloud.updateTaskStatus(task.id, task.status);
      renderAll();
    };

    const toggleComplete = () => {
      if (completingNow) return;
      if (task.status === "ACTIVE") {
        completingNow = true;
        playCompleteChime();
        if (tickBtnEl) {
          tickBtnEl.classList.add("tick-pop");
          tickBtnEl.textContent = "✓";
        }
        if (cardEl) cardEl.classList.add("completing");
        if (titleEl) titleEl.classList.add("muted");
        setTimeout(() => {
          commitToggleComplete();
        }, 260);
      } else {
        commitToggleComplete();
      }
    };

    const toggleSubtaskItem = (subId) => {
      const list = sanitizeSubtasks(task.subtasks);
      const nextList = list.map((st) => st.id === subId ? { ...st, completed: !st.completed } : st);
      const allDone = nextList.length > 0 && nextList.every((st) => st.completed);
      let nextStatus = null;
      if (allDone && task.status === "ACTIVE") nextStatus = "COMPLETED";
      else if (!allDone && task.status === "COMPLETED") nextStatus = "ACTIVE";
      const recType = normalizeRecurrenceType(task.recurrenceType);

      const commit = () => {
        if (nextStatus === "COMPLETED" && recType !== "NONE") {
          const snapshot = {
            dueDateMillis: task.dueDateMillis,
            hasDueTime: task.hasDueTime,
            status: task.status,
            subtasks: list.map((s) => ({ ...s }))
          };
          const nextDue = advanceTaskOccurrenceMillis(task.dueDateMillis, recType, task.recurrenceIntervalDays);
          const resetSubs = nextList.map((s) => ({ ...s, completed: false }));
          task.dueDateMillis = nextDue;
          task.subtasks = resetSubs;
          task.status = "ACTIVE";
          task.updatedAtMs = Date.now();
          saveState();
          if (window.DayMarkCloud) {
            if (typeof window.DayMarkCloud.advanceRecurringTask === "function") {
              window.DayMarkCloud.advanceRecurringTask(task.id, nextDue, resetSubs, "ACTIVE");
            } else {
              window.DayMarkCloud.upsertTask(task);
            }
          }
          renderAll();
          showToast(`All subtasks done — moved to ${formatDueLabel(task)}`, "Undo", () => {
            task.dueDateMillis = snapshot.dueDateMillis;
            task.hasDueTime = snapshot.hasDueTime;
            task.status = snapshot.status;
            task.subtasks = snapshot.subtasks;
            task.updatedAtMs = Date.now();
            saveState();
            if (window.DayMarkCloud) window.DayMarkCloud.upsertTask(task);
            renderAll();
          });
          return;
        }
        task.subtasks = nextList;
        if (nextStatus) task.status = nextStatus;
        task.updatedAtMs = Date.now();
        saveState();
        if (window.DayMarkCloud) window.DayMarkCloud.updateTaskSubtasks(task.id, nextList, nextStatus);
        renderAll();
        if (nextStatus === "COMPLETED") showToast("All subtasks done — task completed");
        else if (nextStatus === "ACTIVE") showToast("Task moved back to active");
      };

      if (nextStatus === "COMPLETED") {
        playCompleteChime();
        if (cardEl) cardEl.classList.add("completing");
        setTimeout(commit, 220);
      } else {
        commit();
      }
    };

    const addInlineSubtask = (rawTitle) => {
      const clean = String(rawTitle || "").trim().slice(0, 160);
      if (!clean) return;
      const list = sanitizeSubtasks(task.subtasks);
      if (list.length >= 50) return;
      list.push({ id: uid(), title: clean, completed: false });
      task.subtasks = list;
      const nextStatus = task.status === "COMPLETED" ? "ACTIVE" : null;
      if (nextStatus) task.status = nextStatus;
      task.updatedAtMs = Date.now();
      ui.collapsedSubtasks.delete(task.id);
      saveCollapsedSubtasks();
      ui.addingSubtaskForTaskId = null;
      saveState();
      if (window.DayMarkCloud) window.DayMarkCloud.updateTaskSubtasks(task.id, list, nextStatus);
      renderAll();
    };

    const openInlineSubtaskInput = () => {
      ui.collapsedSubtasks.delete(task.id);
      saveCollapsedSubtasks();
      ui.addingSubtaskForTaskId = task.id;
      renderAll();
    };

    const actions = [
      el("button", {
        type: "button",
        className: "icon-btn sm",
        title: "Add subtask",
        "aria-label": "Add subtask",
        onClick: openInlineSubtaskInput
      }, iconSvg(["M12 5v14", "M5 12h14"], 14)),
      el("button", {
        type: "button",
        className: "icon-btn sm",
        title: "Date, stars & tags",
        "aria-label": "Date, stars and tags",
        onClick: () => openQuickTagPriorityModal(task)
      }, iconSvg(["M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z", { tag: "circle", attrs: { cx: "7", cy: "7", r: "1.5" } }], 14))
    ];

    const showTick = task.status === "ACTIVE" || isDone;
    const statusCardClass = task.status === "ARCHIVED"
      ? " archived"
      : (task.status === "SKIPPED" ? " skipped" : "");

    if (showTick) {
      tickBtnEl = el("button", {
        type: "button",
        className: "task-tick" + (isDone ? " done" : ""),
        title: isDone ? "Mark active" : "Complete task",
        "aria-label": isDone ? "Mark active" : "Complete task",
        onClick: toggleComplete
      }, "✓");
    }

    titleEl = el("div", {
      className: "task-title" + (isDone ? " muted" : ""),
      textContent: task.title
    });

    let subtasksPanel = null;
    if ((hasSubtasks && !isSubtasksCollapsed) || isAddingSub) {
      const panelChildren = subtasks.map((st) =>
        el("div", { className: "subtask-row" }, [
          el("button", {
            type: "button",
            className: "subtask-tick" + (st.completed ? " done" : ""),
            title: st.completed ? "Mark subtask active" : "Complete subtask",
            "aria-label": st.completed ? "Mark subtask active" : "Complete subtask",
            onClick: (e) => { e.stopPropagation(); toggleSubtaskItem(st.id); }
          }, st.completed ? "✓" : ""),
          el("span", {
            className: "subtask-title" + (st.completed ? " done" : ""),
            textContent: st.title,
            onClick: (e) => { e.stopPropagation(); toggleSubtaskItem(st.id); }
          })
        ])
      );
      if (isAddingSub) {
        const subInput = el("input", {
          type: "text",
          className: "text-input subtask-inline-input",
          placeholder: "New subtask title (Enter to add)"
        });
        subInput.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            addInlineSubtask(subInput.value);
          } else if (e.key === "Escape") {
            ui.addingSubtaskForTaskId = null;
            renderAll();
          }
        });
        panelChildren.push(
          el("div", { className: "subtask-inline-add" }, [
            subInput,
            el("button", { type: "button", className: "btn-soft small", onClick: () => addInlineSubtask(subInput.value) }, "Add"),
            el("button", { type: "button", className: "btn-text small-pad", onClick: () => { ui.addingSubtaskForTaskId = null; renderAll(); } }, "Cancel")
          ])
        );
        setTimeout(() => subInput.focus(), 10);
      }
      subtasksPanel = el("div", {
        className: "subtasks-panel" + (showTick ? "" : " no-tick")
      }, panelChildren);
    }

    const ctxItems = [
      { label: isDone ? "Mark active" : (task.status === "ACTIVE" ? "Mark completed" : "Restore active"), icon: isDone ? "↩️" : "✓", onClick: toggleComplete },
      { label: "Add subtask", icon: "➕", onClick: openInlineSubtaskInput }
    ];
    if (hasSubtasks) {
      ctxItems.push({
        label: isSubtasksCollapsed ? "Show subtasks" : "Hide subtasks",
        icon: isSubtasksCollapsed ? "▸" : "▾",
        onClick: () => {
          if (ui.collapsedSubtasks.has(task.id)) ui.collapsedSubtasks.delete(task.id);
          else ui.collapsedSubtasks.add(task.id);
          saveCollapsedSubtasks();
          renderAll();
        }
      });
    }
    ctxItems.push(
      { label: "Date, stars & tags", icon: "📅", onClick: () => openQuickTagPriorityModal(task) },
      { label: "Edit task", icon: "✏️", onClick: () => openTaskEditorModal(task) },
      { label: task.status === "SKIPPED" ? "Restore active" : "Skip task", icon: "⏭", onClick: () => setTaskStatus(task, task.status === "SKIPPED" ? "ACTIVE" : "SKIPPED") },
      { label: task.status === "ARCHIVED" ? "Unarchive" : "Archive", icon: "📦", onClick: () => setTaskStatus(task, task.status === "ARCHIVED" ? "ACTIVE" : "ARCHIVED") },
      { label: "Delete", icon: "🗑️", danger: true, onClick: () => deleteTaskWithUndo(task) }
    );

    const starClass = stars > 0 && !isMuted ? ` star-${stars}` : "";
    cardEl = el("article", {
      className: "task-card" + statusCardClass + starClass,
      onContextMenu: (e) => {
        e.preventDefault();
        openContextMenu(e.clientX, e.clientY, ctxItems);
      }
    }, [
      el("div", { className: "task-card-main" }, [
        tickBtnEl,
        el("div", {
          className: "task-body",
          onClick: () => openTaskEditorModal(task)
        }, [
          titleEl,
          metaChildren.length ? el("div", { className: "task-meta" }, metaChildren) : null
        ]),
        el("div", { className: "task-actions" }, actions)
      ]),
      subtasksPanel
    ]);
    return cardEl;
  }

  function setTaskStatus(task, nextStatus) {
    const prev = task.status;
    task.status = nextStatus;
    task.updatedAtMs = Date.now();
    saveState();
    if (window.DayMarkCloud) window.DayMarkCloud.updateTaskStatus(task.id, nextStatus);
    renderAll();
    const label = nextStatus === "ACTIVE" ? "Task restored" : `Task marked ${nextStatus.toLowerCase()}`;
    showToast(label, "Undo", () => {
      task.status = prev;
      task.updatedAtMs = Date.now();
      saveState();
      if (window.DayMarkCloud) window.DayMarkCloud.updateTaskStatus(task.id, prev);
      renderAll();
    });
  }

  function deleteTaskWithUndo(task) {
    const idx = state.tasks.findIndex((t) => t.id === task.id);
    if (idx === -1) return;
    const removed = state.tasks.splice(idx, 1)[0];
    saveState();
    if (window.DayMarkCloud) window.DayMarkCloud.deleteTask(removed.id);
    renderAll();
    showToast("Task deleted", "Undo", () => {
      state.tasks.splice(Math.min(idx, state.tasks.length), 0, removed);
      saveState();
      if (window.DayMarkCloud) window.DayMarkCloud.upsertTask(removed);
      renderAll();
    });
  }

  function renderTasksView() {
    // Summary stats
    const active = state.tasks.filter((t) => t.status === "ACTIVE");
    const completed = state.tasks.filter((t) => t.status === "COMPLETED");
    const dueCount = active.filter(isOverdue).length;
    const todayCount = active.filter((t) => t.dueDateMillis !== null && t.dueDateMillis !== undefined && dayDiff(Date.now(), t.dueDateMillis) === 0).length;
    const upcomingCount = active.filter((t) => t.dueDateMillis !== null && t.dueDateMillis !== undefined && dayDiff(Date.now(), t.dueDateMillis) > 0).length;
    document.getElementById("stat-due").textContent = String(dueCount);
    document.getElementById("stat-today").textContent = String(todayCount);
    document.getElementById("stat-upcoming").textContent = String(upcomingCount);
    document.getElementById("stat-completed").textContent = String(completed.length);

    document.querySelectorAll("#task-stats-row .stat-card").forEach((card) => {
      const stat = card.dataset.stat;
      const isSelected = stat === "COMPLETED"
        ? ui.statusFilter === "COMPLETED"
        : ui.statFilter === stat;
      card.classList.toggle("selected", isSelected);
      if (stat === "COMPLETED") card.classList.toggle("completed-card", completed.length > 0);
    });

    // Quick-select TAGS buttons
    const fq = document.getElementById("folder-quick-row");
    if (fq) {
      clearChildren(fq);
      const sortedTags = sortTagsList(state.tags);
      if (sortedTags.length > 0) {
        fq.classList.remove("hidden");
        const allActive = !ui.selectedTagName;
        const primaryColor = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#2DD4BF";
        fq.appendChild(
          el("button", {
            type: "button",
            className: "folder-quick-btn" + (allActive ? " active" : ""),
            style: allActive ? { color: primaryColor, background: hexAlpha(primaryColor, 0.2) } : null,
            onClick: () => { ui.selectedTagName = null; renderAll(); }
          }, [
            el("span", { textContent: "All" }),
            el("span", { className: "count", textContent: String(active.length) })
          ])
        );
        sortedTags.forEach((t) => {
          const isSel = Boolean(ui.selectedTagName && ui.selectedTagName.toLowerCase() === t.name.toLowerCase());
          const cnt = active.filter((task) => task.tags.some((tn) => tn.toLowerCase() === t.name.toLowerCase())).length;
          const tc = safeHex(t.colorHex, "#818CF8");
          const children = [
            el("span", { textContent: t.iconKey || "🏷️" }),
            el("span", { textContent: `#${t.name}` })
          ];
          if (cnt > 0) children.push(el("span", { className: "count", textContent: String(cnt) }));
          fq.appendChild(
            el("button", {
              type: "button",
              className: "folder-quick-btn" + (isSel ? " active" : ""),
              style: isSel ? { color: tc, background: hexAlpha(tc, 0.22) } : null,
              onClick: () => {
                ui.selectedTagName = isSel ? null : t.name;
                renderAll();
              }
            }, children)
          );
        });
      } else {
        fq.classList.add("hidden");
      }
    }

    // Active filter pills
    const af = document.getElementById("active-filters-row");
    clearChildren(af);
    const pills = [];
    if (ui.statFilter) {
      pills.push({ label: `${ui.statFilter} ×`, clear: () => { ui.statFilter = null; } });
    }
    if (ui.searchQuery.trim()) {
      pills.push({ label: `"${ui.searchQuery.trim()}" ×`, clear: () => { ui.searchQuery = ""; globalSearch.value = ""; } });
    }
    if (pills.length) {
      af.classList.remove("hidden");
      pills.forEach((p) => {
        af.appendChild(el("button", { type: "button", className: "chip active", onClick: () => { p.clear(); renderAll(); } }, p.label));
      });
      af.appendChild(el("button", {
        type: "button",
        className: "chip",
        onClick: () => {
          ui.selectedTagName = null;
          ui.statFilter = null;
          ui.searchQuery = "";
          globalSearch.value = "";
          renderAll();
        }
      }, "Clear all"));
    } else {
      af.classList.add("hidden");
    }

    // Group-by chips
    document.querySelectorAll("#group-by-row .chip").forEach((c) => {
      c.classList.toggle("active", c.dataset.group === state.preferences.groupBy);
    });

    // Status filter chips
    const sr = document.getElementById("status-filter-row");
    clearChildren(sr);
    [
      { id: "ACTIVE", label: "Active" },
      { id: "COMPLETED", label: "Completed" },
      { id: "SKIPPED", label: "Skipped" },
      { id: "ARCHIVED", label: "Archived" },
      { id: "ALL", label: "All" }
    ].forEach((opt) => {
      const count = opt.id === "ALL" ? state.tasks.length : state.tasks.filter((t) => t.status === opt.id).length;
      sr.appendChild(
        el("button", {
          type: "button",
          className: "chip" + (ui.statusFilter === opt.id ? " active" : ""),
          onClick: () => { ui.statusFilter = opt.id; renderTasksView(); }
        }, `${opt.label}${count ? " " + count : ""}`)
      );
    });

    // Tasks grouped
    const container = document.getElementById("tasks-container");
    clearChildren(container);
    const filtered = sortTasks(state.tasks.filter(taskMatchesFilters));

    if (filtered.length === 0) {
      container.appendChild(
        el("div", { className: "empty-state" }, [
          el("div", { textContent: "✓", style: { fontSize: "2rem", color: "var(--primary)" } }),
          el("h3", { textContent: ui.searchQuery.trim() ? "No matching tasks" : "All clear here" }),
          el("p", { textContent: "Type above to quickly add a task with #tag, !5 stars, or ~date." })
        ])
      );
      return;
    }

    const groups = buildTaskGroups(filtered, state.preferences.groupBy);
    groups.forEach((grp) => {
      const collapsed = ui.collapsedSections.has(grp.key);
      const header = el("button", {
        type: "button",
        className: "section-header" + (collapsed ? " collapsed" : ""),
        style: { color: grp.color || "var(--on-surface)" },
        onClick: () => {
          if (ui.collapsedSections.has(grp.key)) ui.collapsedSections.delete(grp.key);
          else ui.collapsedSections.add(grp.key);
          renderTasksView();
        }
      }, [
        el("span", { className: "section-chevron", textContent: "▾" }),
        el("span", { textContent: grp.label }),
        el("span", {
          className: "section-count",
          style: { background: grp.color ? hexAlpha(grp.color, 0.16) : "var(--surface-high)", color: grp.color || "var(--muted)" },
          textContent: String(grp.items.length)
        })
      ]);
      const section = el("div", null, [header]);
      if (!collapsed) {
        section.appendChild(el("div", { className: "tasks-list" }, grp.items.map(buildTaskCard)));
      }
      container.appendChild(section);
    });
  }

  function buildTaskGroups(tasks, groupBy) {
    if (groupBy === "tag" || groupBy === "folder") {
      const map = new Map();
      for (const t of tasks) {
        if (!t.tags.length) {
          if (!map.has("__untagged__")) map.set("__untagged__", []);
          map.get("__untagged__").push(t);
        } else {
          for (const tag of t.tags) {
            const key = tag.toLowerCase();
            if (!map.has(key)) map.set(key, { name: tag, items: [] });
            map.get(key).items.push(t);
          }
        }
      }
      const orderMap = new Map();
      sortTagsList(state.tags).forEach((t, idx) => orderMap.set(t.name.toLowerCase(), idx));
      const out = [];
      for (const [key, val] of map.entries()) {
        if (key === "__untagged__") continue;
        const icon = getTagIcon(val.name);
        out.push({
          key: "t:" + key,
          label: `${icon} #${val.name}`,
          color: getTagColor(val.name),
          order: orderMap.has(key) ? orderMap.get(key) : 9999,
          items: val.items
        });
      }
      out.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.label.localeCompare(b.label)));
      if (map.has("__untagged__")) {
        out.push({ key: "t:none", label: "Untagged", color: null, items: map.get("__untagged__") });
      }
      return out;
    }

    // Default: Group by date (new date → old date: Upcoming → Tomorrow → Today → Overdue → No Deadline)
    const overdue = [];
    const today = [];
    const tomorrow = [];
    const upcoming = [];
    const noDate = [];
    for (const t of tasks) {
      if (t.dueDateMillis === null || t.dueDateMillis === undefined) {
        noDate.push(t);
      } else if (isOverdue(t)) {
        overdue.push(t);
      } else {
        const diff = dayDiff(Date.now(), t.dueDateMillis);
        if (diff === 0) today.push(t);
        else if (diff === 1) tomorrow.push(t);
        else if (diff > 1) upcoming.push(t);
        else today.push(t);
      }
    }
    const out = [];
    if (upcoming.length) out.push({ key: "d:upcoming", label: "Upcoming", color: "#818cf8", items: upcoming });
    if (tomorrow.length) out.push({ key: "d:tomorrow", label: "Tomorrow", color: "#38bdf8", items: tomorrow });
    if (today.length) out.push({ key: "d:today", label: "Today", color: "#2dd4bf", items: today });
    if (overdue.length) out.push({ key: "d:overdue", label: "Overdue", color: "#fb7185", items: overdue });
    if (noDate.length) out.push({ key: "d:nodate", label: "No Deadline", color: null, items: noDate });
    return out;
  }

  document.querySelectorAll("#task-stats-row .stat-card").forEach((card) => {
    card.addEventListener("click", () => {
      const stat = card.dataset.stat;
      if (stat === "COMPLETED") {
        ui.statFilter = null;
        ui.statusFilter = ui.statusFilter === "COMPLETED" ? "ACTIVE" : "COMPLETED";
      } else {
        ui.statFilter = ui.statFilter === stat ? null : stat;
        ui.statusFilter = "ACTIVE";
      }
      renderTasksView();
    });
  });

  document.querySelectorAll("#group-by-row .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      state.preferences.groupBy = chip.dataset.group;
      saveState();
      syncSettingsToCloud();
      renderTasksView();
    });
  });

  // ---------------------------------------------------------------------------
  // Render: Calendar View
  // ---------------------------------------------------------------------------
  function renderCalendarView() {
    const base = new Date(ui.calMonthDate);
    const year = base.getFullYear();
    const month = base.getMonth();
    document.getElementById("cal-month-label").textContent = base.toLocaleDateString(undefined, { month: "long", year: "numeric" });

    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayKey = toDayKey(Date.now());

    // Index tasks by dayKey
    const byDay = new Map();
    for (const t of state.tasks) {
      if (t.dueDateMillis === null || t.dueDateMillis === undefined || t.status === "ARCHIVED") continue;
      const k = toDayKey(t.dueDateMillis);
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push(t);
    }

    const showGCal = Boolean(state.preferences.showGoogleCalendarEvents);
    const hiddenCalIds = new Set(Array.isArray(state.preferences.hiddenGoogleCalendarIds) ? state.preferences.hiddenGoogleCalendarIds : []);
    const gcalConnected = Boolean(window.DayMarkCloud && window.DayMarkCloud.isGoogleCalendarConnected());
    const visibleGCalEvents = showGCal
      ? ui.gcalEvents.filter((ev) => !hiddenCalIds.has(ev.calendarId))
      : [];

    // Update Google Calendar bar inside calendar panel
    const calConnectBtn = document.getElementById("btn-cal-gcal-connect");
    const calToggleBtn = document.getElementById("btn-cal-gcal-toggle");
    const calRefreshBtn = document.getElementById("btn-cal-gcal-refresh");
    if (calConnectBtn && calToggleBtn && calRefreshBtn) {
      calConnectBtn.classList.toggle("hidden", gcalConnected);
      calConnectBtn.textContent = ui.gcalSyncing ? "Connecting Google Calendar..." : "+ Connect Google Calendar";
      calConnectBtn.disabled = ui.gcalSyncing;
      calToggleBtn.classList.toggle("hidden", !gcalConnected);
      calToggleBtn.classList.toggle("active", showGCal);
      calToggleBtn.textContent = showGCal ? "Google events: Shown" : "Google events: Hidden";
      calRefreshBtn.classList.toggle("hidden", !gcalConnected);
      calRefreshBtn.disabled = ui.gcalSyncing;
    }

    function gcalEventsForDayKey(dayKey) {
      if (!visibleGCalEvents.length) return [];
      const dayStart = startOfDay(fromDayKey(dayKey));
      const dayEnd = dayStart + 86400000;
      return visibleGCalEvents
        .filter((ev) => ev.startMillis < dayEnd && ev.endMillis > dayStart)
        .sort((a, b) => (a.isAllDay === b.isAllDay ? a.startMillis - b.startMillis : (a.isAllDay ? -1 : 1)));
    }

    const grid = document.getElementById("cal-grid");
    clearChildren(grid);

    for (let i = 0; i < firstWeekday; i++) {
      grid.appendChild(el("div", { className: "cal-cell empty" }));
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(year, month, d);
      const dow = dt.getDay();
      const isHoliday = dow === 5 || dow === 6;
      const k = toDayKey(dt.getTime());
      const dayTasks = byDay.get(k) || [];
      const activeDayTasks = dayTasks.filter((t) => t.status === "ACTIVE");
      const hasOverdueOrHigh = activeDayTasks.some((t) => isOverdue(t) || effectiveStars(t) >= 4);
      const dayGCal = gcalEventsForDayKey(k);
      const dots = [];
      for (let i = 0; i < Math.min(3, activeDayTasks.length); i++) {
        dots.push(el("span", { className: "cal-dot" + (hasOverdueOrHigh && i === 0 ? " overdue" : "") }));
      }
      if (dayGCal.length > 0) {
        dots.push(el("span", { className: "cal-dot gcal" }));
      }
      grid.appendChild(
        el("button", {
          type: "button",
          className: "cal-cell" + (isHoliday ? " holiday" : "") + (k === todayKey ? " today" : "") + (k === ui.calSelectedDayKey ? " selected" : ""),
          onClick: () => { ui.calSelectedDayKey = k; renderChrome(); renderCalendarView(); }
        }, [
          el("span", { textContent: String(d) }),
          el("div", { className: "cal-dots" }, dots)
        ])
      );
    }

    const agendaTasks = sortTasks(byDay.get(ui.calSelectedDayKey) || []);
    const agendaGCal = gcalEventsForDayKey(ui.calSelectedDayKey);
    document.getElementById("agenda-date-label").textContent = formatFullDate(fromDayKey(ui.calSelectedDayKey));
    document.getElementById("agenda-count").textContent = `${agendaTasks.length} ${agendaTasks.length === 1 ? "task" : "tasks"}`;

    const gcalSection = document.getElementById("agenda-gcal-section");
    if (gcalSection) {
      clearChildren(gcalSection);
      gcalSection.classList.toggle("hidden", agendaGCal.length === 0);
      if (agendaGCal.length > 0) {
        gcalSection.appendChild(el("div", { className: "gcal-section-label", textContent: "Google Calendar" }));
        agendaGCal.forEach((ev) => {
          const accent = safeHex(ev.colorHex, "#38BDF8");
          const timeText = ev.isAllDay
            ? "All day"
            : `${new Date(ev.startMillis).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} – ${new Date(ev.endMillis).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
          const metaParts = [timeText];
          if (ev.calendarName) metaParts.push(ev.calendarName);
          if (ev.location) metaParts.push(ev.location);
          gcalSection.appendChild(
            el("div", {
              className: "gcal-event-card",
              style: { background: hexAlpha(accent, 0.13) }
            }, [
              el("span", { className: "gcal-event-dot", style: { background: accent } }),
              el("div", { style: { minWidth: "0" } }, [
                el("div", { className: "gcal-event-title", textContent: ev.title }),
                el("div", { className: "gcal-event-meta", textContent: metaParts.join(" · ") })
              ])
            ])
          );
        });
      }
    }

    const agendaEl = document.getElementById("agenda-tasks");
    clearChildren(agendaEl);
    if (agendaTasks.length === 0 && agendaGCal.length === 0) {
      agendaEl.appendChild(
        el("div", { className: "empty-state", style: { padding: "26px 16px" } }, [
          el("p", { textContent: "No tasks on this date." })
        ])
      );
    } else {
      agendaTasks.forEach((t) => agendaEl.appendChild(buildTaskCard(t)));
    }
  }

  document.getElementById("cal-prev").addEventListener("click", () => {
    const d = new Date(ui.calMonthDate);
    d.setMonth(d.getMonth() - 1, 1);
    ui.calMonthDate = startOfDay(d.getTime());
    renderCalendarView();
  });
  document.getElementById("cal-next").addEventListener("click", () => {
    const d = new Date(ui.calMonthDate);
    d.setMonth(d.getMonth() + 1, 1);
    ui.calMonthDate = startOfDay(d.getTime());
    renderCalendarView();
  });
  document.getElementById("cal-today").addEventListener("click", () => {
    const today = startOfDay(Date.now());
    ui.calMonthDate = today;
    ui.calSelectedDayKey = toDayKey(today);
    renderChrome();
    renderCalendarView();
  });
  document.getElementById("btn-agenda-add").addEventListener("click", () => {
    openTaskEditorModal(null, { dueDayKey: ui.calSelectedDayKey });
  });

  // ---------------------------------------------------------------------------
  // Shared Category Strip (Countdown & Habits — zero predefined categories)
  // ---------------------------------------------------------------------------
  function renderCategoryStrip(containerId, categories, selected, onSelect, onAdd, onEdit, onDelete) {
    const row = document.getElementById(containerId);
    clearChildren(row);
    row.appendChild(
      el("button", {
        type: "button",
        className: "chip" + (selected === null ? " active" : ""),
        onClick: () => onSelect(null)
      }, "All")
    );
    categories.forEach((cat) => {
      row.appendChild(
        el("button", {
          type: "button",
          className: "chip" + (selected === cat ? " active" : ""),
          title: "Right-click to edit or delete",
          onClick: () => onSelect(selected === cat ? null : cat),
          onContextMenu: (e) => {
            e.preventDefault();
            openContextMenu(e.clientX, e.clientY, [
              { label: "Edit category", icon: "✏️", onClick: () => onEdit(cat) },
              { label: "Delete category", icon: "🗑️", danger: true, onClick: () => onDelete(cat) }
            ]);
          }
        }, cat)
      );
    });
    row.appendChild(
      el("button", {
        type: "button",
        className: "chip add-chip",
        title: "Add category",
        "aria-label": "Add category",
        onClick: onAdd
      }, "+")
    );
  }

  // ---------------------------------------------------------------------------
  // Render: Countdown View
  // ---------------------------------------------------------------------------
  function renderCountdownView() {
    renderCategoryStrip(
      "countdown-categories-row",
      state.countdownCategories,
      ui.countdownCategory,
      (cat) => { ui.countdownCategory = cat; renderCountdownView(); },
      () => openCategoryModal("countdown", null),
      (cat) => openCategoryModal("countdown", cat),
      (cat) => deleteCategory("countdown", cat)
    );

    const grid = document.getElementById("countdown-grid");
    clearChildren(grid);
    const now = startOfDay(Date.now());
    const items = state.countdowns
      .filter((c) => !ui.countdownCategory || c.category === ui.countdownCategory)
      .sort((a, b) => effectiveCountdownTargetMillis(a, now) - effectiveCountdownTargetMillis(b, now));

    if (items.length === 0) {
      grid.appendChild(
        el("div", { className: "empty-state", style: { gridColumn: "1 / -1" } }, [
          el("div", { textContent: "⏳", style: { fontSize: "2rem" } }),
          el("h3", { textContent: "No upcoming events" }),
          el("p", { textContent: "Click New Event to start tracking a countdown, or + to add categories." })
        ])
      );
      return;
    }

    const r = 40;
    const circ = 2 * Math.PI * r;

    items.forEach((ev) => {
      const recType = normalizeRecurrenceType(ev.recurrenceType);
      const effTargetMs = effectiveCountdownTargetMillis(ev, now);
      const target = startOfDay(effTargetMs);
      const created = (recType !== "NONE" && effTargetMs !== ev.targetDateMillis)
        ? startOfDay(prevOccurrenceMillis(effTargetMs, recType, ev.recurrenceIntervalDays))
        : startOfDay(ev.createdDateMillis || now);
      const daysLeft = Math.round((target - now) / DAY_MS);
      const totalSpan = Math.max(1, Math.round((target - created) / DAY_MS));
      const elapsed = Math.round((now - created) / DAY_MS);
      let progress;
      if (daysLeft <= 0) progress = 1;
      else if (totalSpan <= 1) progress = 0.08;
      else progress = Math.min(1, Math.max(0.06, elapsed / totalSpan));
      const accent = safeHex(ev.colorHex, "#2DD4BF");
      const recBadge = recurrenceBadge(recType, ev.recurrenceIntervalDays);

      const numText = daysLeft === 0 ? "0" : String(Math.abs(daysLeft));
      const unitText = daysLeft === 0 ? "Today" : (daysLeft > 0 ? (daysLeft === 1 ? "day left" : "days left") : (daysLeft === -1 ? "day ago" : "days ago"));

      const svg = svgEl("svg", { viewBox: "0 0 92 92" }, [
        svgEl("circle", { cx: "46", cy: "46", r: String(r), fill: "none", stroke: hexAlpha(accent, 0.18), "stroke-width": "7" }),
        svgEl("circle", {
          cx: "46", cy: "46", r: String(r),
          fill: "none",
          stroke: daysLeft < 0 ? "#fb7185" : accent,
          "stroke-width": "7",
          "stroke-linecap": "round",
          "stroke-dasharray": circ.toFixed(2),
          "stroke-dashoffset": (circ * (1 - progress)).toFixed(2)
        })
      ]);

      const pillChildren = [];
      if (ev.category) {
        pillChildren.push(el("span", { className: "cat-pill", style: { background: hexAlpha(accent, 0.16), color: accent }, textContent: ev.category }));
      }
      if (recBadge) {
        pillChildren.push(el("span", { className: "cat-pill", style: { background: hexAlpha("#2DD4BF", 0.14), color: "var(--accent, #2DD4BF)" }, textContent: `↻ ${recBadge}` }));
      }

      const tile = el("div", {
        className: "countdown-tile",
        onContextMenu: (e) => {
          e.preventDefault();
          openContextMenu(e.clientX, e.clientY, [
            { label: "Edit event", icon: "✏️", onClick: () => openCountdownEditorModal(ev) },
            { label: "Delete event", icon: "🗑️", danger: true, onClick: () => deleteCountdownWithUndo(ev) }
          ]);
        },
        onClick: () => openCountdownEditorModal(ev)
      }, [
        el("button", {
          type: "button",
          className: "icon-btn sm tile-menu-btn",
          "aria-label": "Event options",
          onClick: (e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            openContextMenu(rect.left, rect.bottom + 4, [
              { label: "Edit event", icon: "✏️", onClick: () => openCountdownEditorModal(ev) },
              { label: "Delete event", icon: "🗑️", danger: true, onClick: () => deleteCountdownWithUndo(ev) }
            ]);
          }
        }, "⋯"),
        pillChildren.length
          ? el("div", { className: "row-gap", style: { gap: "4px", justifyContent: "center", flexWrap: "wrap" } }, pillChildren)
          : el("span", { style: { height: "22px" } }),
        el("div", { className: "ring-wrap" }, [
          svg,
          el("div", { className: "ring-center" }, [
            el("span", { className: "ring-num", style: { color: daysLeft < 0 ? "#fb7185" : "var(--on-surface)" }, textContent: numText }),
            el("span", { className: "ring-unit", textContent: unitText })
          ])
        ]),
        el("div", { style: { width: "100%" } }, [
          el("div", { className: "tile-title", textContent: ev.title }),
          el("div", { className: "tile-date", textContent: formatShortDate(effTargetMs) })
        ])
      ]);
      grid.appendChild(tile);
    });
  }

  function deleteCountdownWithUndo(ev) {
    const idx = state.countdowns.findIndex((c) => c.id === ev.id);
    if (idx === -1) return;
    const removed = state.countdowns.splice(idx, 1)[0];
    saveState();
    if (window.DayMarkCloud && typeof window.DayMarkCloud.deleteCountdown === "function") {
      window.DayMarkCloud.deleteCountdown(removed.id);
    }
    renderAll();
    showToast("Countdown deleted", "Undo", () => {
      state.countdowns.splice(Math.min(idx, state.countdowns.length), 0, removed);
      saveState();
      if (window.DayMarkCloud && typeof window.DayMarkCloud.upsertCountdown === "function") {
        window.DayMarkCloud.upsertCountdown(removed);
      }
      renderAll();
    });
  }

  // ---------------------------------------------------------------------------
  // Render: Habits View
  // ---------------------------------------------------------------------------
  function renderHabitsView() {
    const isWeek = ui.habitsSubTab === "week";
    document.getElementById("habits-tab-week").classList.toggle("active", isWeek);
    document.getElementById("habits-tab-week").setAttribute("aria-selected", String(isWeek));
    document.getElementById("habits-tab-cal").classList.toggle("active", !isWeek);
    document.getElementById("habits-tab-cal").setAttribute("aria-selected", String(!isWeek));
    document.getElementById("habits-week-pane").classList.toggle("hidden", !isWeek);
    document.getElementById("habits-cal-pane").classList.toggle("hidden", isWeek);

    if (isWeek) renderHabitsWeekPane();
    else renderHabitsCalendarPane();
  }

  function renderHabitsWeekPane() {
    renderCategoryStrip(
      "habit-categories-row",
      state.habitCategories,
      ui.habitCategory,
      (cat) => { ui.habitCategory = cat; renderHabitsWeekPane(); },
      () => openCategoryModal("habit", null),
      (cat) => openCategoryModal("habit", cat),
      (cat) => deleteCategory("habit", cat)
    );

    const list = document.getElementById("habits-list");
    clearChildren(list);
    const items = state.habits.filter((h) => !ui.habitCategory || h.category === ui.habitCategory);
    if (items.length === 0) {
      list.appendChild(
        el("div", { className: "empty-state" }, [
          el("div", { textContent: "🎯", style: { fontSize: "2rem" } }),
          el("h3", { textContent: "No habits yet" }),
          el("p", { textContent: "Click New Habit to start tracking your weekly routine." })
        ])
      );
      return;
    }

    const todayMs = startOfDay(Date.now());
    const todayKey = toDayKey(todayMs);
    const weekStart = getWeekStart(todayMs);

    items.forEach((h) => {
      const accent = safeHex(h.colorHex, "#2DD4BF");
      const streak = computeHabitStreak(h.id);
      const daySlots = [];

      for (let i = 0; i < 7; i++) {
        const dMs = weekStart + i * DAY_MS;
        const dKey = toDayKey(dMs);
        const status = getHabitLogStatus(h.id, dKey);
        const isToday = dKey === todayKey;
        const isPast = dMs < todayMs;
        const isFuture = dMs > todayMs;
        const tickSymbol = status === "DONE" ? "✓" : (status === "MISSED" ? "✕" : (status === "SKIPPED" ? "⏭" : ""));
        const tickStyle = status === "DONE"
          ? { background: accent, color: "#042622" }
          : (isToday && status === "NONE" ? { boxShadow: `0 0 0 2px ${accent}` } : null);

        daySlots.push(
          el("button", {
            type: "button",
            className: "day-slot" + (isToday ? " today" : (isPast ? " past" : (isFuture ? " future" : ""))),
            style: isToday ? { background: hexAlpha(accent, 0.14) } : null,
            title: `${WEEKDAYS_SHORT[i]} (${formatShortDate(dMs)}) — Click to cycle Done / Missed / Skipped`,
            onClick: () => {
              const next = nextHabitStatus(status);
              setHabitLogStatus(h.id, dKey, next);
              renderHabitsView();
            }
          }, [
            el("span", { className: "d-name", style: isToday ? { color: accent } : null, textContent: WEEKDAYS_SHORT[i] }),
            el("span", {
              className: "habit-tick" + (status === "MISSED" ? " missed" : (status === "SKIPPED" ? " skipped" : "")),
              style: tickStyle,
              textContent: tickSymbol
            }),
            el("span", { className: "d-num", textContent: String(new Date(dMs).getDate()) })
          ])
        );
      }

      list.appendChild(
        el("article", {
          className: "habit-card",
          onContextMenu: (e) => {
            e.preventDefault();
            openContextMenu(e.clientX, e.clientY, [
              { label: "Edit habit", icon: "✏️", onClick: () => openHabitEditorModal(h) },
              { label: "Delete habit", icon: "🗑️", danger: true, onClick: () => deleteHabitWithUndo(h) }
            ]);
          }
        }, [
          el("div", { className: "habit-header" }, [
            el("div", { className: "habit-emoji", style: { background: hexAlpha(accent, 0.16) }, textContent: h.emoji || "🎯" }),
            el("div", { className: "habit-info" }, [
              el("div", { className: "habit-name", textContent: h.name }),
              h.category ? el("div", { className: "habit-cat", style: { color: accent }, textContent: h.category }) : null
            ]),
            streak > 0 ? el("span", { className: "streak-pill", style: { background: hexAlpha(accent, 0.16), color: accent }, textContent: `🔥 ${streak}d` }) : null,
            el("button", {
              type: "button",
              className: "icon-btn sm",
              "aria-label": "Habit options",
              onClick: (e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                openContextMenu(rect.left - 120, rect.bottom + 4, [
                  { label: "Edit habit", icon: "✏️", onClick: () => openHabitEditorModal(h) },
                  { label: "Delete habit", icon: "🗑️", danger: true, onClick: () => deleteHabitWithUndo(h) }
                ]);
              }
            }, "⋯")
          ]),
          el("div", { className: "habit-week-row" }, daySlots)
        ])
      );
    });
  }

  function renderHabitsCalendarPane() {
    const base = new Date(ui.hcalMonthDate);
    const year = base.getFullYear();
    const month = base.getMonth();
    const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}-`;
    document.getElementById("hcal-month-label").textContent = base.toLocaleDateString(undefined, { month: "long", year: "numeric" });

    const monthLogs = state.habitLogs.filter((l) => l.dayKey.startsWith(monthPrefix));
    const doneCnt = monthLogs.filter((l) => l.status === "DONE").length;
    const missedCnt = monthLogs.filter((l) => l.status === "MISSED").length;
    const denom = doneCnt + missedCnt;
    const rate = denom > 0 ? Math.round((doneCnt / denom) * 100) : 0;
    const bestStreak = state.habits.reduce((mx, h) => Math.max(mx, computeBestStreak(h.id)), 0);

    document.getElementById("hstat-rate").textContent = `${rate}%`;
    document.getElementById("hstat-done").textContent = String(doneCnt);
    document.getElementById("hstat-missed").textContent = String(missedCnt);
    document.getElementById("hstat-best").textContent = `${bestStreak}d`;

    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayKey = toDayKey(Date.now());
    const totalHabits = state.habits.length;

    const grid = document.getElementById("hcal-grid");
    clearChildren(grid);
    for (let i = 0; i < firstWeekday; i++) {
      grid.appendChild(el("div", { className: "cal-cell empty" }));
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(year, month, d);
      const dow = dt.getDay();
      const isHoliday = dow === 5 || dow === 6;
      const k = toDayKey(dt.getTime());
      const dayLogs = monthLogs.filter((l) => l.dayKey === k);
      const dDone = dayLogs.filter((l) => l.status === "DONE").length;
      const dMiss = dayLogs.filter((l) => l.status === "MISSED").length;
      const isSelected = k === ui.hcalSelectedDayKey;
      const style = {};
      if (!isSelected && totalHabits > 0 && dDone > 0) {
        const intensity = Math.min(0.45, 0.14 + (dDone / totalHabits) * 0.31);
        style.background = `rgba(45, 212, 191, ${intensity.toFixed(2)})`;
      } else if (!isSelected && dMiss > 0 && dDone === 0) {
        style.background = "rgba(251, 113, 133, 0.18)";
      }

      grid.appendChild(
        el("button", {
          type: "button",
          className: "cal-cell" + (isHoliday && !isSelected ? " holiday" : "") + (k === todayKey ? " today" : "") + (isSelected ? " selected" : ""),
          style,
          onClick: () => { ui.hcalSelectedDayKey = k; renderHabitsCalendarPane(); }
        }, [
          el("span", { textContent: String(d) }),
          (dDone > 0 || dMiss > 0)
            ? el("span", { className: "cal-sub", textContent: `${dDone}/${totalHabits || dDone + dMiss}` })
            : null
        ])
      );
    }

    // Selected day breakdown
    document.getElementById("hcal-selected-label").textContent = formatFullDate(fromDayKey(ui.hcalSelectedDayKey));
    const breakdown = document.getElementById("hcal-day-breakdown");
    clearChildren(breakdown);
    if (state.habits.length === 0) {
      breakdown.appendChild(el("p", { className: "subtitle", textContent: "Add a habit to log progress." }));
    } else {
      state.habits.forEach((h) => {
        const status = getHabitLogStatus(h.id, ui.hcalSelectedDayKey);
        const stLabel = status === "DONE" ? "✓ Done" : (status === "MISSED" ? "✕ Missed" : (status === "SKIPPED" ? "⏭ Skipped" : "Not logged"));
        const stColor = status === "DONE" ? "var(--primary)" : (status === "MISSED" ? "var(--overdue)" : (status === "SKIPPED" ? "var(--skipped)" : "var(--muted)"));
        breakdown.appendChild(
          el("button", {
            type: "button",
            className: "breakdown-row",
            onClick: () => {
              setHabitLogStatus(h.id, ui.hcalSelectedDayKey, nextHabitStatus(status));
              renderHabitsCalendarPane();
            }
          }, [
            el("span", { textContent: `${h.emoji || "🎯"} ${h.name}` }),
            el("span", { style: { color: stColor, fontWeight: "600", fontSize: "0.82rem" }, textContent: stLabel })
          ])
        );
      });
    }

    // Per-habit monthly progress bars
    const progList = document.getElementById("hcal-progress-list");
    clearChildren(progList);
    if (state.habits.length === 0) {
      progList.appendChild(el("p", { className: "subtitle", textContent: "No habits tracked." }));
    } else {
      state.habits.forEach((h) => {
        const accent = safeHex(h.colorHex, "#2DD4BF");
        const hLogs = monthLogs.filter((l) => l.habitId === h.id);
        const hDone = hLogs.filter((l) => l.status === "DONE").length;
        const hMiss = hLogs.filter((l) => l.status === "MISSED").length;
        const hRate = (hDone + hMiss) > 0 ? Math.round((hDone / (hDone + hMiss)) * 100) : 0;
        progList.appendChild(
          el("div", null, [
            el("div", { className: "space-between", style: { fontSize: "0.84rem" } }, [
              el("span", { textContent: `${h.emoji || "🎯"} ${h.name}` }),
              el("span", { style: { color: accent, fontWeight: "600" }, textContent: `${hRate}% (${hDone}✓)` })
            ]),
            el("div", { className: "progress-bar-track" }, [
              el("div", { className: "progress-bar-fill", style: { width: `${hRate}%`, background: accent } })
            ])
          ])
        );
      });
    }
  }

  function deleteHabitWithUndo(habit) {
    const idx = state.habits.findIndex((h) => h.id === habit.id);
    if (idx === -1) return;
    const removed = state.habits.splice(idx, 1)[0];
    const removedLogs = state.habitLogs.filter((l) => l.habitId === habit.id);
    state.habitLogs = state.habitLogs.filter((l) => l.habitId !== habit.id);
    saveState();
    if (window.DayMarkCloud && typeof window.DayMarkCloud.deleteHabit === "function") {
      window.DayMarkCloud.deleteHabit(removed.id);
    }
    renderAll();
    showToast("Habit deleted", "Undo", () => {
      state.habits.splice(Math.min(idx, state.habits.length), 0, removed);
      state.habitLogs.push(...removedLogs);
      saveState();
      if (window.DayMarkCloud && typeof window.DayMarkCloud.upsertHabit === "function") {
        window.DayMarkCloud.upsertHabit(removed);
        removedLogs.forEach((l) => window.DayMarkCloud.setHabitLog(l.habitId, l.dayKey, l.status));
      }
      renderAll();
    });
  }

  document.getElementById("habits-tab-week").addEventListener("click", () => { ui.habitsSubTab = "week"; renderHabitsView(); });
  document.getElementById("habits-tab-cal").addEventListener("click", () => { ui.habitsSubTab = "cal"; renderHabitsView(); });
  document.getElementById("hcal-prev").addEventListener("click", () => {
    const d = new Date(ui.hcalMonthDate);
    d.setMonth(d.getMonth() - 1, 1);
    ui.hcalMonthDate = startOfDay(d.getTime());
    renderHabitsCalendarPane();
  });
  document.getElementById("hcal-next").addEventListener("click", () => {
    const d = new Date(ui.hcalMonthDate);
    d.setMonth(d.getMonth() + 1, 1);
    ui.hcalMonthDate = startOfDay(d.getTime());
    renderHabitsCalendarPane();
  });

  // ---------------------------------------------------------------------------
  // Render: Settings View
  // ---------------------------------------------------------------------------
  function renderSettings() {
    // TAGS list (customizable like folders: emoji, color, active/due count)
    const tl = document.getElementById("settings-tags-list");
    clearChildren(tl);
    const sortedTags = sortTagsList(state.tags);
    if (sortedTags.length === 0) {
      tl.appendChild(el("p", { className: "subtitle", textContent: "No tags yet. Tap + Tag to create one." }));
    } else {
      sortedTags.forEach((t) => {
        const c = safeHex(t.colorHex, "#818CF8");
        const activeCount = state.tasks.filter((task) => task.status === "ACTIVE" && task.tags.some((tn) => tn.toLowerCase() === t.name.toLowerCase())).length;
        const dueCount = state.tasks.filter((task) => isOverdue(task) && task.tags.some((tn) => tn.toLowerCase() === t.name.toLowerCase())).length;
        const metaText = activeCount === 0
          ? "No active tasks"
          : `${activeCount} active${dueCount > 0 ? ` · ${dueCount} due` : ""}`;
        tl.appendChild(
          el("div", {
            className: "tag-manager-card",
            style: { cursor: "pointer" },
            onClick: () => openTagEditorModal(t)
          }, [
            el("div", {
              className: "tag-manager-icon",
              style: { background: hexAlpha(c, 0.18), color: c },
              textContent: t.iconKey || "🏷️"
            }),
            el("div", { className: "tag-manager-info" }, [
              el("div", { className: "tag-manager-name", style: { color: c }, textContent: `#${t.name}` }),
              el("div", { className: "tag-manager-meta", textContent: metaText })
            ]),
            el("div", { className: "tag-manager-actions" }, [
              el("button", {
                type: "button",
                className: "icon-btn sm",
                "aria-label": "Edit tag",
                onClick: (e) => { e.stopPropagation(); openTagEditorModal(t); }
              }, "✏️"),
              el("button", {
                type: "button",
                className: "icon-btn sm danger",
                "aria-label": "Delete tag",
                onClick: (e) => { e.stopPropagation(); deleteTag(t); }
              }, "🗑️")
            ])
          ])
        );
      });
    }

    // Theme mode
    document.querySelectorAll("#theme-mode-row .chip").forEach((c) => {
      c.classList.toggle("active", c.dataset.theme === state.preferences.themeMode);
    });

    // Accent swatches + custom color wheel
    const customAccent = state.preferences.customAccentHex;
    const activeTheme = ACCENT_THEMES.find((t) => t.id === state.preferences.colorTheme) || ACCENT_THEMES[0];
    document.getElementById("accent-label").textContent = customAccent ? customAccent : activeTheme.label;
    const swRow = document.getElementById("accent-swatch-row");
    clearChildren(swRow);
    const isLight = resolvedTheme() === "light";
    ACCENT_THEMES.forEach((t) => {
      const hex = isLight ? t.light : t.dark;
      const selected = !customAccent && t.id === state.preferences.colorTheme;
      swRow.appendChild(
        el("button", {
          type: "button",
          className: "swatch" + (isLight ? " light-check" : ""),
          title: t.label,
          "aria-label": t.label,
          style: { background: hex, outline: selected ? "2px solid var(--on-surface)" : "none", outlineOffset: "2px" },
          onClick: () => {
            state.preferences.colorTheme = t.id;
            state.preferences.customAccentHex = null;
            saveState();
            syncSettingsToCloud();
            applyThemeAndTypography();
            renderSettings();
          }
        }, selected ? "✓" : "")
      );
    });
    const customInput = el("input", {
      type: "color",
      className: "swatch-custom-input",
      "aria-label": "Choose custom theme color",
      value: customAccent || (isLight ? activeTheme.light : activeTheme.dark)
    });
    customInput.addEventListener("input", (e) => {
      const hex = String(e.target.value || "").toUpperCase();
      if (/^#[0-9A-F]{6}$/.test(hex)) {
        state.preferences.customAccentHex = hex;
        document.getElementById("accent-label").textContent = hex;
        applyThemeAndTypography();
      }
    });
    customInput.addEventListener("change", () => {
      saveState();
      syncSettingsToCloud();
      renderSettings();
    });
    const customWrap = el("label", {
      className: "swatch-custom-label",
      title: "Custom color",
      style: customAccent ? {
        background: customAccent,
        outline: "2px solid var(--on-surface)",
        outlineOffset: "2px"
      } : {}
    }, [
      customAccent
        ? el("span", {
            style: { color: isLightHex(customAccent) ? "#0b0e11" : "#ffffff", fontSize: "0.78rem", fontWeight: "700", pointerEvents: "none" },
            textContent: "✓"
          })
        : el("span", { className: "swatch-custom-inner", textContent: "+" }),
      customInput
    ]);
    swRow.appendChild(customWrap);

    // Google Calendar settings card sync + per-calendar toggles
    const gcalConnected = Boolean(window.DayMarkCloud && window.DayMarkCloud.isGoogleCalendarConnected());
    const hiddenCalIds = new Set(Array.isArray(state.preferences.hiddenGoogleCalendarIds) ? state.preferences.hiddenGoogleCalendarIds : []);
    const showAllGCal = Boolean(state.preferences.showGoogleCalendarEvents);
    const visibleGCalCount = showAllGCal
      ? ui.gcalEvents.filter((ev) => !hiddenCalIds.has(ev.calendarId)).length
      : 0;
    const visibleCalCount = ui.gcalCalendars.filter((c) => !hiddenCalIds.has(c.id)).length;

    const gcalStatusText = document.getElementById("gcal-status-text");
    const gcalToggle = document.getElementById("gcal-show-toggle");
    const gcalCalList = document.getElementById("gcal-calendars-list");
    const gcalErrBox = document.getElementById("gcal-error-box");
    const gcalConnectBtn = document.getElementById("btn-gcal-connect");
    const gcalRefreshBtn = document.getElementById("btn-gcal-refresh");
    const gcalDisconnectBtn = document.getElementById("btn-gcal-disconnect");
    if (gcalStatusText && gcalToggle && gcalErrBox && gcalConnectBtn && gcalRefreshBtn && gcalDisconnectBtn) {
      gcalToggle.checked = showAllGCal;
      gcalStatusText.textContent = ui.gcalSyncing
        ? "Loading calendars & events…"
        : (gcalConnected && ui.gcalCalendars.length > 0
          ? `${visibleCalCount} of ${ui.gcalCalendars.length} calendars · ${visibleGCalCount} events`
          : (gcalConnected
            ? `${visibleGCalCount} events loaded`
            : "Connect your Google account to view events"));
      gcalErrBox.classList.toggle("hidden", !ui.gcalError);
      gcalErrBox.textContent = ui.gcalError || "";
      gcalConnectBtn.classList.toggle("hidden", gcalConnected);
      gcalConnectBtn.textContent = ui.gcalSyncing ? "Connecting…" : "Connect Google Calendar";
      gcalConnectBtn.disabled = ui.gcalSyncing;
      gcalRefreshBtn.classList.toggle("hidden", !gcalConnected);
      gcalRefreshBtn.disabled = ui.gcalSyncing;
      gcalDisconnectBtn.classList.toggle("hidden", !gcalConnected);
    }
    if (gcalCalList) {
      clearChildren(gcalCalList);
      const showList = gcalConnected && ui.gcalCalendars.length > 0;
      gcalCalList.classList.toggle("hidden", !showList);
      if (showList) {
        gcalCalList.appendChild(el("div", { className: "gcal-cal-list-head", textContent: `Calendars (${ui.gcalCalendars.length})` }));
        ui.gcalCalendars.forEach((cal) => {
          const isVisible = !hiddenCalIds.has(cal.id);
          const dotColor = safeHex(cal.colorHex, "#38BDF8");
          const cb = el("input", {
            type: "checkbox",
            checked: isVisible,
            disabled: !showAllGCal,
            "aria-label": `Show ${cal.summary}`
          });
          cb.addEventListener("change", (e) => {
            toggleGoogleCalendarVisible(cal.id, e.target.checked);
          });
          const infoChildren = [
            el("span", { className: "gcal-cal-dot", style: { background: (showAllGCal && isVisible) ? dotColor : hexAlpha(dotColor, 0.35) } }),
            el("span", { className: "gcal-cal-name", textContent: cal.summary })
          ];
          if (cal.isPrimary) {
            infoChildren.push(el("span", { className: "gcal-cal-badge", textContent: "Primary" }));
          }
          gcalCalList.appendChild(
            el("div", { className: "gcal-cal-row" + (!showAllGCal ? " disabled" : "") }, [
              el("div", { className: "gcal-cal-info" }, infoChildren),
              el("label", { className: "switch" }, [cb, el("span", { className: "slider" })])
            ])
          );
        });
      }
    }

    // Font dropdown + scale
    const fontSel = document.getElementById("font-select");
    let customOpt = fontSel.querySelector('option[value="custom"]');
    if (customFontName) {
      if (!customOpt) {
        customOpt = el("option", { value: "custom" }, `Custom: ${customFontName}`);
        fontSel.appendChild(customOpt);
      } else {
        customOpt.textContent = `Custom: ${customFontName}`;
      }
    }
    fontSel.value = (state.preferences.fontOption === "custom" && customFontName) ? "custom" : (FONT_STACKS[state.preferences.fontOption] ? state.preferences.fontOption : "kalpurush");
    const scaleRange = document.getElementById("font-scale-range");
    scaleRange.value = String(state.preferences.fontScale);
    document.getElementById("font-scale-label").textContent = `${Math.round(state.preferences.fontScale * 100)}%`;

    // Notifications
    document.getElementById("notif-enabled-toggle").checked = Boolean(state.preferences.notificationsEnabled);
    const permLabel = document.getElementById("notif-permission-label");
    if (!("Notification" in window)) {
      permLabel.textContent = "Notifications not supported in this browser";
    } else {
      permLabel.textContent = `Permission: ${Notification.permission}`;
    }
    document.querySelectorAll("#reminder-offset-row .chip").forEach((c) => {
      c.classList.toggle("active", Number(c.dataset.offset) === Number(state.preferences.defaultReminderOffsetMinutes));
    });
  }

  const settingsAddTagBtn = document.getElementById("btn-settings-add-tag");
  if (settingsAddTagBtn) settingsAddTagBtn.addEventListener("click", () => openTagEditorModal(null));

  document.querySelectorAll("#theme-mode-row .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      state.preferences.themeMode = chip.dataset.theme;
      saveState();
      syncSettingsToCloud();
      applyThemeAndTypography();
      renderSettings();
    });
  });

  document.getElementById("font-select").addEventListener("change", (e) => {
    state.preferences.fontOption = e.target.value;
    saveState();
    syncSettingsToCloud();
    applyThemeAndTypography();
  });

  document.getElementById("font-scale-range").addEventListener("input", (e) => {
    state.preferences.fontScale = Number(e.target.value);
    document.getElementById("font-scale-label").textContent = `${Math.round(state.preferences.fontScale * 100)}%`;
    applyThemeAndTypography();
  });
  document.getElementById("font-scale-range").addEventListener("change", () => {
    saveState();
    syncSettingsToCloud();
  });

  document.getElementById("btn-import-font").addEventListener("click", () => {
    document.getElementById("font-file-input").click();
  });
  document.getElementById("font-file-input").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const baseName = file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9 _-]/g, "").trim() || "CustomFont";
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const face = new FontFace(baseName, `url(${dataUrl})`);
      await face.load();
      document.fonts.add(face);
      customFontName = baseName;
      state.preferences.fontOption = "custom";
      saveState();
      try {
        if (String(dataUrl).length < 2_000_000) {
          localStorage.setItem(CUSTOM_FONT_KEY, JSON.stringify({ name: baseName, dataUrl }));
        } else {
          showToast(`Font "${baseName}" applied for this session (too large to cache).`);
        }
      } catch (_err) {
        showToast(`Font "${baseName}" applied for this session.`);
      }
      applyThemeAndTypography();
      renderSettings();
      if (String(dataUrl).length < 2_000_000) showToast(`Custom font "${baseName}" applied.`);
    } catch (_err) {
      showToast("Could not load font file. Try .ttf, .otf, .woff, or .woff2.");
    }
  });

  document.getElementById("notif-enabled-toggle").addEventListener("change", (e) => {
    state.preferences.notificationsEnabled = e.target.checked;
    saveState();
    syncSettingsToCloud();
  });

  document.querySelectorAll("#reminder-offset-row .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      state.preferences.defaultReminderOffsetMinutes = Number(chip.dataset.offset);
      saveState();
      syncSettingsToCloud();
      renderSettings();
    });
  });

  document.getElementById("btn-notif-permission").addEventListener("click", async () => {
    if (!("Notification" in window)) {
      showToast("Browser notifications are not supported.");
      return;
    }
    const res = await Notification.requestPermission();
    renderSettings();
    showToast(res === "granted" ? "Notifications enabled." : `Notification permission: ${res}`);
  });

  document.getElementById("btn-notif-test").addEventListener("click", () => {
    if (!("Notification" in window)) {
      showToast("Browser notifications are not supported.");
      return;
    }
    if (Notification.permission !== "granted") {
      showToast("Grant notification permission first.");
      return;
    }
    new Notification("ProTik", { body: "Reminders are working on desktop!" });
  });

  // Export / Import JSON
  document.getElementById("btn-export-json").addEventListener("click", () => {
    try {
      const json = serializeBackupJson();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `protik-backup-${toDayKey(Date.now())}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast("Backup exported");
    } catch (_err) {
      showToast("Export failed.");
    }
  });

  document.getElementById("btn-import-json").addEventListener("click", () => {
    document.getElementById("import-json-input").click();
  });

  document.getElementById("import-json-input").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_BACKUP_CHARS * 2) {
      showToast("Backup file is too large.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = String(reader.result || "");
        if (!raw.trim() || raw.length > MAX_BACKUP_CHARS) {
          throw new Error("Backup file is empty or too large.");
        }
        const root = JSON.parse(raw);
        if (!root || typeof root !== "object") throw new Error("Invalid JSON.");
        const knownKeys = ["tasks", "folders", "tags", "countdowns", "countdownCategories", "habits", "habitCategories", "habitLogs", "preferences"];
        if (!knownKeys.some((k) => Object.prototype.hasOwnProperty.call(root, k))) {
          throw new Error("This JSON file does not contain ProTik backup data.");
        }
        const parsed = sanitizeBackupObject(root, { allowEmptyFolders: true });
        openImportConfirmModal(parsed);
      } catch (err) {
        showToast("Import failed: " + (err && err.message ? err.message : "Invalid JSON"));
      }
    };
    reader.onerror = () => showToast("Could not read file.");
    reader.readAsText(file);
  });

  // ---------------------------------------------------------------------------
  // Modals: Task Editor (Save beside Delete at top, Enter jumps, hidden Notes, tag tiles + '+')
  // ---------------------------------------------------------------------------
  function openTaskEditorModal(existing, prefill) {
    const isEdit = Boolean(existing);
    const opts = prefill || {};
    let selectedStars = isEdit ? effectiveStars(existing) : normalizeStarRating(opts.starRating, opts.priority);
    let recurrenceType = isEdit ? normalizeRecurrenceType(existing.recurrenceType) : "NONE";
    let recurrenceDays = isEdit ? normalizeRecurrenceDays(existing.recurrenceIntervalDays) : 1;
    let tags = isEdit ? [...existing.tags] : [...(opts.tags || [])];
    let subtasks = isEdit ? sanitizeSubtasks(existing.subtasks).map((s) => ({ ...s })) : [];
    let editorSubsHidden = false;
    let notesVisible = false;
    let showTagInput = false;

    const initialDayKey = isEdit
      ? (existing.dueDateMillis !== null && existing.dueDateMillis !== undefined ? toDayKey(existing.dueDateMillis) : "")
      : (opts.dueDayKey !== undefined ? opts.dueDayKey : toDayKey(Date.now()));
    const initialTime = (isEdit && existing.hasDueTime && existing.dueDateMillis) ? formatTimeInput(existing.dueDateMillis) : "";

    const titleInput = el("input", {
      type: "text",
      className: "text-input",
      placeholder: "Task title (type >> for subtasks)",
      value: isEdit ? existing.title : (opts.title || "")
    });
    const dateField = createDatePickerField(initialDayKey, {
      allowClear: true,
      ariaLabel: "Deadline date",
      onCalendarDone: () => titleInput.focus()
    });
    const dateInput = dateField.el;
    const timeInput = el("input", {
      type: "time",
      className: "text-input",
      value: initialTime
    });

    const reminderCheck = el("input", {
      type: "checkbox",
      checked: isEdit ? Boolean(existing.reminderEnabled) : false
    });
    const reminderSelect = el("select", { className: "select-input" }, [
      el("option", { value: "0" }, "At deadline"),
      el("option", { value: "15" }, "15 min before"),
      el("option", { value: "60" }, "1 hour before"),
      el("option", { value: "1440" }, "1 day before")
    ]);
    reminderSelect.value = String(isEdit ? existing.reminderOffsetMinutes : state.preferences.defaultReminderOffsetMinutes);

    const notesArea = el("textarea", {
      className: "textarea-input",
      placeholder: "Add notes or details…",
      value: isEdit ? existing.notes : ""
    });
    notesArea.value = isEdit ? existing.notes : "";
    const notesWrap = el("div", { className: "field-group hidden" }, [notesArea]);
    const notesToggleBtn = el("button", {
      type: "button",
      className: "btn-soft small",
      onClick: () => {
        notesVisible = !notesVisible;
        notesWrap.classList.toggle("hidden", !notesVisible);
        notesToggleBtn.textContent = notesVisible ? "Hide notes" : (notesArea.value.trim() ? "Show notes (added)" : "+ Add notes");
        if (notesVisible) notesArea.focus();
      }
    }, (isEdit && existing.notes) ? "Show notes (added)" : "+ Add notes");

    // Repeat / Recurrence chips + custom days input
    const repeatWrap = el("div", { className: "field-group" });
    const repeatRow = el("div", { className: "chips-row" });
    const repeatDaysInput = el("input", {
      type: "number",
      className: "text-input",
      min: "1",
      max: "3650",
      value: String(recurrenceDays),
      style: { width: "92px" }
    });
    repeatDaysInput.addEventListener("input", () => {
      recurrenceDays = normalizeRecurrenceDays(repeatDaysInput.value);
    });
    const repeatCustomRow = el("div", { className: "row-gap", style: { alignItems: "center", marginTop: "6px" } }, [
      el("span", { style: { fontSize: "0.86rem", color: "var(--on-surface-variant)" }, textContent: "Every" }),
      repeatDaysInput,
      el("span", { style: { fontSize: "0.86rem", color: "var(--on-surface-variant)" }, textContent: "days" })
    ]);
    function renderRepeatControls() {
      clearChildren(repeatRow);
      [
        { id: "NONE", label: "No repeat" },
        { id: "WEEKLY", label: "Weekly" },
        { id: "MONTHLY", label: "Monthly" },
        { id: "YEARLY", label: "Yearly" },
        { id: "CUSTOM_DAYS", label: "Every N days" }
      ].forEach((opt) => {
        repeatRow.appendChild(
          el("button", {
            type: "button",
            className: "chip" + (recurrenceType === opt.id ? " active" : ""),
            onClick: () => {
              recurrenceType = opt.id;
              if (opt.id !== "NONE" && !dateField.getValue()) {
                dateField.setValue(toDayKey(Date.now()));
              }
              renderRepeatControls();
            }
          }, opt.label)
        );
      });
      repeatCustomRow.classList.toggle("hidden", recurrenceType !== "CUSTOM_DAYS");
    }
    renderRepeatControls();
    repeatWrap.appendChild(el("span", { className: "field-label", textContent: "Repeat" }));
    repeatWrap.appendChild(repeatRow);
    repeatWrap.appendChild(repeatCustomRow);

    // 5-Star Priority Rating bar
    const starBar = createStarRatingBar(selectedStars, (val) => { selectedStars = val; });

    // Tag tiles + '+' button
    const tagsRow = el("div", { className: "chips-row" });
    const inlineTagInput = el("input", {
      type: "text",
      className: "text-input",
      placeholder: "Type tag name & press Enter",
      style: { padding: "6px 10px", fontSize: "0.84rem" }
    });
    function commitInlineTag() {
      const clean = inlineTagInput.value.trim().replace(/^#+/, "").slice(0, 32);
      if (clean && !tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
        tags.push(clean);
      }
      inlineTagInput.value = "";
      showTagInput = false;
      renderModalTags();
    }
    inlineTagInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commitInlineTag();
      } else if (e.key === "Escape") {
        showTagInput = false;
        renderModalTags();
      }
    });

    function renderModalTags() {
      clearChildren(tagsRow);
      const sortedKnown = sortTagsList(state.tags);
      sortedKnown.forEach((st) => {
        const isSel = tags.some((tn) => tn.toLowerCase() === st.name.toLowerCase());
        const c = safeHex(st.colorHex, "#818CF8");
        tagsRow.appendChild(
          el("button", {
            type: "button",
            className: "chip" + (isSel ? " active" : ""),
            style: isSel ? { color: c, background: hexAlpha(c, 0.22), borderColor: hexAlpha(c, 0.5) } : null,
            onClick: () => {
              if (isSel) tags = tags.filter((x) => x.toLowerCase() !== st.name.toLowerCase());
              else tags.push(st.name);
              renderModalTags();
            }
          }, `${st.iconKey || "🏷️"} #${st.name}`)
        );
      });
      // Also render any ad-hoc tags not in state.tags yet
      tags.forEach((tn) => {
        if (sortedKnown.some((st) => st.name.toLowerCase() === tn.toLowerCase())) return;
        const c = getTagColor(tn);
        tagsRow.appendChild(
          el("span", {
            className: "meta-pill",
            style: { color: c, background: hexAlpha(c, 0.16), padding: "5px 10px", fontSize: "0.82rem" }
          }, [
            el("span", { textContent: `🏷️ #${tn}` }),
            el("button", {
              type: "button",
              "aria-label": `Remove ${tn}`,
              style: { marginLeft: "4px", fontWeight: "700" },
              onClick: () => { tags = tags.filter((x) => x !== tn); renderModalTags(); }
            }, "×")
          ])
        );
      });
      tagsRow.appendChild(
        el("button", {
          type: "button",
          className: "chip add-chip",
          "aria-label": "Add tag",
          onClick: () => {
            showTagInput = !showTagInput;
            renderModalTags();
            if (showTagInput) setTimeout(() => inlineTagInput.focus(), 10);
          }
        }, "+ New")
      );
      if (showTagInput) {
        tagsRow.appendChild(
          el("div", { style: { width: "100%", display: "flex", gap: "6px", marginTop: "6px" } }, [
            inlineTagInput,
            el("button", { type: "button", className: "btn-soft small", onClick: commitInlineTag }, "Add")
          ])
        );
      }
    }
    renderModalTags();

    function saveTask() {
      const title = titleInput.value.trim();
      if (!title) {
        titleInput.focus();
        showToast("Please enter a task title.");
        return;
      }
      const dueKey = dateField.getValue();
      let dueDateMillis = null;
      let hasDueTime = false;
      if (dueKey) {
        const combined = combineDateAndTime(dueKey, timeInput.value);
        dueDateMillis = combined.millis;
        hasDueTime = combined.hasDueTime;
      }
      tags.forEach(ensureTagExists);
      const safeInterval = normalizeRecurrenceDays(repeatDaysInput.value);
      const cleanSubs = sanitizeSubtasks(subtasks);
      const allSubsDone = cleanSubs.length > 0 && cleanSubs.every((s) => s.completed);
      let effectiveStatus = isEdit ? existing.status : (allSubsDone ? "COMPLETED" : "ACTIVE");
      let autoCompleted = false;
      let advancedRecurring = false;
      if (isEdit && existing.status === "ACTIVE" && allSubsDone) {
        if (recurrenceType !== "NONE") {
          dueDateMillis = advanceTaskOccurrenceMillis(dueDateMillis, recurrenceType, safeInterval);
          cleanSubs.forEach((s) => { s.completed = false; });
          effectiveStatus = "ACTIVE";
          advancedRecurring = true;
        } else {
          effectiveStatus = "COMPLETED";
          autoCompleted = true;
        }
      } else if (isEdit && existing.status === "COMPLETED" && cleanSubs.length > 0 && !allSubsDone) {
        effectiveStatus = "ACTIVE";
      }
      const now = Date.now();
      const payload = {
        title,
        notes: notesArea.value.trim(),
        folderId: "",
        tags,
        dueDateMillis,
        hasDueTime,
        priority: starsToPriority(selectedStars),
        starRating: selectedStars,
        reminderEnabled: dueDateMillis !== null && reminderCheck.checked,
        reminderOffsetMinutes: Number(reminderSelect.value) || 0,
        subtasks: cleanSubs,
        recurrenceType,
        recurrenceIntervalDays: safeInterval,
        status: effectiveStatus,
        updatedAtMs: now
      };
      let savedTask;
      if (isEdit) {
        Object.assign(existing, payload);
        savedTask = existing;
      } else {
        savedTask = {
          id: uid(),
          createdAtMs: now,
          ...payload
        };
        state.tasks.unshift(savedTask);
      }
      saveState();
      if (window.DayMarkCloud) window.DayMarkCloud.upsertTask(savedTask);
      closeModal();
      if (autoCompleted || advancedRecurring) {
        playCompleteChime();
      }
      if (typeof opts.onSaved === "function") opts.onSaved();
      renderAll();
      showToast(
        advancedRecurring
          ? `Moved to ${formatDueLabel(savedTask)}`
          : (autoCompleted ? "All subtasks done — task completed" : (isEdit ? "Task saved" : "Task created"))
      );
    }

    // Enter jumps to next field instead of staying trapped
    const fieldOrder = [titleInput, dateField.focusEl, timeInput];
    fieldOrder.forEach((ctrl, idx) => {
      ctrl.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (idx < fieldOrder.length - 1) {
            fieldOrder[idx + 1].focus();
          } else {
            saveTask();
          }
        }
      });
    });

    const topActions = el("div", { className: "row-gap" }, [
      isEdit ? el("button", {
        type: "button",
        className: "btn-soft danger small",
        onClick: () => { closeModal(); deleteTaskWithUndo(existing); }
      }, "Delete") : null,
      el("button", { type: "button", className: "btn-primary small", onClick: saveTask }, "Save")
    ]);

    openModal([
      el("div", { className: "modal-header" }, [
        el("h2", { textContent: isEdit ? "Edit Task" : "New Task" }),
        topActions
      ]),
      el("div", { className: "field-group" }, [
        el("label", { className: "field-label", textContent: "Title" }),
        titleInput
      ]),
      el("div", { className: "split-2" }, [
        el("div", { className: "field-group" }, [
          el("label", { className: "field-label", textContent: "Deadline date" }),
          dateInput
        ]),
        el("div", { className: "field-group" }, [
          el("label", { className: "field-label", textContent: "Time (optional)" }),
          timeInput
        ])
      ]),
      repeatWrap,
      el("div", { className: "field-group" }, [
        el("span", { className: "field-label", textContent: "Priority (Stars)" }),
        starBar.el
      ]),
      el("div", { className: "field-group" }, [
        el("span", { className: "field-label", textContent: "TAGS" }),
        tagsRow
      ]),
      el("div", { className: "split-2", style: { alignItems: "center" } }, [
        el("label", { className: "row-gap", style: { cursor: "pointer", fontSize: "0.86rem" } }, [
          reminderCheck,
          el("span", { textContent: "Reminder" })
        ]),
        reminderSelect
      ]),
      el("div", { className: "field-group" }, [
        el("div", null, [notesToggleBtn]),
        notesWrap
      ]),
      (() => {
        const subHeader = el("div", { className: "space-between" });
        const subListEl = el("div", { className: "editor-subtasks" });
        const subInput = el("input", {
          type: "text",
          className: "text-input",
          placeholder: "Add a subtask & press Enter"
        });
        function addEditorSubtask() {
          const clean = subInput.value.trim().slice(0, 160);
          if (clean && subtasks.length < 50) {
            subtasks.push({ id: uid(), title: clean, completed: false });
            subInput.value = "";
            editorSubsHidden = false;
            renderEditorSubtasks();
          }
        }
        subInput.addEventListener("keydown", (e) => {
          if (e.key === "Enter") { e.preventDefault(); addEditorSubtask(); }
        });
        const subBody = el("div", { className: "field-group" }, [
          subListEl,
          el("div", { className: "subtask-inline-add" }, [
            subInput,
            el("button", { type: "button", className: "btn-soft small", onClick: addEditorSubtask }, "+ Add")
          ])
        ]);
        function renderEditorSubtasks() {
          clearChildren(subHeader);
          const doneC = subtasks.filter((s) => s.completed).length;
          const labelBtn = el("button", {
            type: "button",
            className: "btn-text small-pad field-label",
            onClick: () => {
              if (!subtasks.length) return;
              editorSubsHidden = !editorSubsHidden;
              renderEditorSubtasks();
            }
          }, subtasks.length ? `${editorSubsHidden ? "▸" : "▾"} Subtasks (${doneC}/${subtasks.length})` : "Subtasks");
          subHeader.appendChild(labelBtn);
          if (subtasks.length) {
            subHeader.appendChild(
              el("button", {
                type: "button",
                className: "btn-text small-pad",
                onClick: () => { editorSubsHidden = !editorSubsHidden; renderEditorSubtasks(); }
              }, editorSubsHidden ? "Show" : "Hide")
            );
          }
          subBody.classList.toggle("hidden", editorSubsHidden);
          clearChildren(subListEl);
          subtasks.forEach((st, idx) => {
            subListEl.appendChild(
              el("div", { className: "editor-subtask-row" }, [
                el("button", {
                  type: "button",
                  className: "subtask-tick" + (st.completed ? " done" : ""),
                  "aria-label": st.completed ? "Mark subtask active" : "Complete subtask",
                  onClick: () => { subtasks[idx].completed = !subtasks[idx].completed; renderEditorSubtasks(); }
                }, st.completed ? "✓" : ""),
                el("span", {
                  className: "subtask-title" + (st.completed ? " done" : ""),
                  textContent: st.title
                }),
                el("button", {
                  type: "button",
                  className: "icon-btn sm danger",
                  "aria-label": "Remove subtask",
                  onClick: () => { subtasks.splice(idx, 1); renderEditorSubtasks(); }
                }, "×")
              ])
            );
          });
        }
        subInput.addEventListener("input", () => {
          if (subInput.value.includes(">>")) {
            const parts = subInput.value.split(">>");
            parts.slice(0, -1).forEach((seg) => {
              const clean = seg.trim().slice(0, 160);
              if (clean && subtasks.length < 50) {
                subtasks.push({ id: uid(), title: clean, completed: false });
              }
            });
            subInput.value = parts[parts.length - 1].trimStart().slice(0, 160);
            editorSubsHidden = false;
            renderEditorSubtasks();
          }
        });
        titleInput.addEventListener("input", () => {
          const val = titleInput.value;
          const caret = titleInput.selectionStart !== null ? titleInput.selectionStart : val.length;
          if (caret > 0 && val[caret - 1] === "~" && (caret === 1 || /\s/.test(val[caret - 2]))) {
            titleInput.value = val.slice(0, caret - 1) + val.slice(caret);
            titleInput.setSelectionRange(caret - 1, caret - 1);
            dateField.openCalendar();
            return;
          }
          if (titleInput.value.includes(">>")) {
            const idx = titleInput.value.indexOf(">>");
            const before = titleInput.value.slice(0, idx).trimEnd();
            const after = titleInput.value.slice(idx + 2).trimStart().slice(0, 160);
            titleInput.value = before;
            editorSubsHidden = false;
            if (after) subInput.value = after;
            renderEditorSubtasks();
            setTimeout(() => subInput.focus(), 10);
          }
        });
        renderEditorSubtasks();
        return el("div", { className: "field-group" }, [subHeader, subBody]);
      })(),
      el("div", { className: "modal-footer" }, [
        el("button", { type: "button", className: "btn-text", onClick: closeModal }, "Cancel")
      ])
    ]);
    setTimeout(() => titleInput.focus(), 20);
  }

  // Quick Date, Stars & TAGS picker (desktop counterpart to left-to-right swipe)
  function openQuickTagPriorityModal(task) {
    let selectedStars = effectiveStars(task);
    let selectedTags = [...task.tags];
    const initialDayKey = (task.dueDateMillis !== null && task.dueDateMillis !== undefined)
      ? toDayKey(task.dueDateMillis)
      : "";
    const dateField = createDatePickerField(initialDayKey, {
      allowClear: true,
      ariaLabel: "Deadline date"
    });

    const starBar = createStarRatingBar(selectedStars, (val) => { selectedStars = val; });

    const tagRow = el("div", { className: "chips-row" });
    const allNames = new Set(sortTagsList(state.tags).map((t) => t.name));
    selectedTags.forEach((t) => allNames.add(t));
    function renderTags() {
      clearChildren(tagRow);
      Array.from(allNames).forEach((name) => {
        const active = selectedTags.some((t) => t.toLowerCase() === name.toLowerCase());
        const c = getTagColor(name);
        const em = getTagIcon(name);
        tagRow.appendChild(
          el("button", {
            type: "button",
            className: "chip" + (active ? " active" : ""),
            style: active ? { color: c, background: hexAlpha(c, 0.22), borderColor: hexAlpha(c, 0.5) } : null,
            onClick: () => {
              if (active) selectedTags = selectedTags.filter((t) => t.toLowerCase() !== name.toLowerCase());
              else selectedTags.push(name);
              renderTags();
            }
          }, `${em} #${name}`)
        );
      });
    }
    renderTags();

    const newTagInput = el("input", { type: "text", className: "text-input", placeholder: "New tag name…" });
    function addCustom() {
      const clean = newTagInput.value.trim().replace(/^#+/, "").slice(0, 32);
      if (!clean) return;
      allNames.add(clean);
      if (!selectedTags.some((t) => t.toLowerCase() === clean.toLowerCase())) selectedTags.push(clean);
      newTagInput.value = "";
      renderTags();
    }
    newTagInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); addCustom(); }
    });

    openModal([
      el("div", { className: "modal-header" }, [
        el("h2", { textContent: "Date, Stars & TAGS" }),
        el("button", {
          type: "button",
          className: "btn-primary small",
          onClick: () => {
            const nextKey = dateField.getValue();
            if (nextKey) {
              const timeStr = (task.hasDueTime && task.dueDateMillis) ? formatTimeInput(task.dueDateMillis) : "";
              const combined = combineDateAndTime(nextKey, timeStr);
              task.dueDateMillis = combined.millis;
              task.hasDueTime = combined.hasDueTime;
            } else {
              task.dueDateMillis = null;
              task.hasDueTime = false;
              task.reminderEnabled = false;
            }
            selectedTags.forEach(ensureTagExists);
            task.folderId = "";
            task.starRating = selectedStars;
            task.priority = starsToPriority(selectedStars);
            task.tags = selectedTags;
            task.updatedAtMs = Date.now();
            saveState();
            if (window.DayMarkCloud) window.DayMarkCloud.upsertTask(task);
            closeModal();
            renderAll();
          }
        }, "Apply")
      ]),
      el("div", { className: "subtitle", textContent: task.title }),
      el("div", { className: "field-group" }, [
        el("label", { className: "field-label", textContent: "Deadline date" }),
        dateField.el
      ]),
      el("div", { className: "field-group" }, [el("span", { className: "field-label", textContent: "Priority (Stars)" }), starBar.el]),
      el("div", { className: "field-group" }, [el("span", { className: "field-label", textContent: "TAGS" }), tagRow]),
      el("div", { className: "row-gap", style: { flexWrap: "nowrap" } }, [
        newTagInput,
        el("button", { type: "button", className: "btn-soft small", onClick: addCustom }, "Add")
      ]),
      el("div", { className: "modal-footer" }, [el("button", { type: "button", className: "btn-text", onClick: closeModal }, "Cancel")])
    ]);
  }

  // ---------------------------------------------------------------------------
  // Modals: Countdown, Habit, Category, Folder, Tag, Import Confirmation
  // ---------------------------------------------------------------------------
  function buildColorSwatches(selectedHex, onSelect) {
    const row = el("div", { className: "swatch-row" });
    let cur = safeHex(selectedHex, SWATCH_COLORS[0]);
    function draw() {
      clearChildren(row);
      const isPreset = SWATCH_COLORS.some((h) => h.toLowerCase() === cur.toLowerCase());
      SWATCH_COLORS.forEach((hex) => {
        const active = hex.toLowerCase() === cur.toLowerCase();
        row.appendChild(
          el("button", {
            type: "button",
            className: "swatch",
            style: { background: hex, outline: active ? "2px solid var(--on-surface)" : "none", outlineOffset: "2px" },
            onClick: () => { cur = hex; onSelect(hex); draw(); }
          }, active ? "✓" : "")
        );
      });
      const picker = el("input", {
        type: "color",
        className: "swatch-custom-input",
        "aria-label": "Choose custom color",
        value: cur
      });
      picker.addEventListener("input", (e) => {
        const hex = String(e.target.value || "").toUpperCase();
        if (/^#[0-9A-F]{6}$/.test(hex)) {
          cur = hex;
          onSelect(hex);
          wrap.style.background = hex;
          wrap.style.outline = "2px solid var(--on-surface)";
          wrap.style.outlineOffset = "2px";
        }
      });
      picker.addEventListener("change", () => draw());
      const wrap = el("label", {
        className: "swatch-custom-label",
        title: "Custom color",
        style: !isPreset ? { background: cur, outline: "2px solid var(--on-surface)", outlineOffset: "2px" } : {}
      }, [
        !isPreset
          ? el("span", {
              style: { color: isLightHex(cur) ? "#0b0e11" : "#ffffff", fontSize: "0.78rem", fontWeight: "700", pointerEvents: "none" },
              textContent: "✓"
            })
          : el("span", { className: "swatch-custom-inner", textContent: "+" }),
        picker
      ]);
      row.appendChild(wrap);
    }
    draw();
    return row;
  }

  function buildEmojiPicker(emojis, selectedEmoji, onSelect) {
    const grid = el("div", { className: "emoji-grid" });
    let cur = selectedEmoji;
    function draw() {
      clearChildren(grid);
      emojis.forEach((em) => {
        grid.appendChild(
          el("button", {
            type: "button",
            className: "emoji-btn" + (cur === em ? " active" : ""),
            onClick: () => { cur = em; onSelect(em); draw(); }
          }, em)
        );
      });
    }
    draw();
    return grid;
  }

  function openCountdownEditorModal(existing) {
    const isEdit = Boolean(existing);
    let colorHex = isEdit ? existing.colorHex : SWATCH_COLORS[state.countdowns.length % SWATCH_COLORS.length];
    let recurrenceType = isEdit ? normalizeRecurrenceType(existing.recurrenceType) : "NONE";
    let recurrenceDays = isEdit ? normalizeRecurrenceDays(existing.recurrenceIntervalDays) : 1;

    const titleInput = el("input", {
      type: "text",
      className: "text-input",
      placeholder: "Event title (e.g., Launch Day)",
      value: isEdit ? existing.title : ""
    });
    const catSelect = el("select", { className: "select-input" }, [
      el("option", { value: "" }, "No category"),
      ...state.countdownCategories.map((c) => el("option", { value: c }, c))
    ]);
    catSelect.value = isEdit ? (existing.category || "") : (ui.countdownCategory || "");
    const dateField = createDatePickerField(
      isEdit ? toDayKey(existing.targetDateMillis) : toDayKey(Date.now() + 7 * DAY_MS),
      { allowClear: false }
    );
    const dateInput = dateField.el;

    const cdRepeatWrap = el("div", { className: "field-group" });
    const cdRepeatRow = el("div", { className: "chips-row" });
    const cdRepeatDaysInput = el("input", {
      type: "number",
      className: "text-input",
      min: "1",
      max: "3650",
      value: String(recurrenceDays),
      style: { width: "92px" }
    });
    cdRepeatDaysInput.addEventListener("input", () => {
      recurrenceDays = normalizeRecurrenceDays(cdRepeatDaysInput.value);
    });
    const cdRepeatCustomRow = el("div", { className: "row-gap", style: { alignItems: "center", marginTop: "6px" } }, [
      el("span", { style: { fontSize: "0.86rem", color: "var(--on-surface-variant)" }, textContent: "Every" }),
      cdRepeatDaysInput,
      el("span", { style: { fontSize: "0.86rem", color: "var(--on-surface-variant)" }, textContent: "days" })
    ]);
    function renderCdRepeat() {
      clearChildren(cdRepeatRow);
      [
        { id: "NONE", label: "No repeat" },
        { id: "WEEKLY", label: "Weekly" },
        { id: "MONTHLY", label: "Monthly" },
        { id: "YEARLY", label: "Yearly" },
        { id: "CUSTOM_DAYS", label: "Every N days" }
      ].forEach((opt) => {
        cdRepeatRow.appendChild(
          el("button", {
            type: "button",
            className: "chip" + (recurrenceType === opt.id ? " active" : ""),
            onClick: () => { recurrenceType = opt.id; renderCdRepeat(); }
          }, opt.label)
        );
      });
      cdRepeatCustomRow.classList.toggle("hidden", recurrenceType !== "CUSTOM_DAYS");
    }
    renderCdRepeat();
    cdRepeatWrap.appendChild(el("span", { className: "field-label", textContent: "Repeat" }));
    cdRepeatWrap.appendChild(cdRepeatRow);
    cdRepeatWrap.appendChild(cdRepeatCustomRow);

    function save() {
      const title = titleInput.value.trim().slice(0, 80);
      const selectedDateKey = dateField.getValue();
      if (!title || !selectedDateKey) { titleInput.focus(); return; }
      const targetMs = fromDayKey(selectedDateKey);
      const safeInterval = normalizeRecurrenceDays(cdRepeatDaysInput.value);
      let savedCd;
      if (isEdit) {
        existing.title = title;
        existing.category = catSelect.value;
        existing.targetDateMillis = targetMs;
        existing.colorHex = colorHex;
        existing.recurrenceType = recurrenceType;
        existing.recurrenceIntervalDays = safeInterval;
        savedCd = existing;
      } else {
        savedCd = {
          id: uid(),
          title,
          category: catSelect.value,
          targetDateMillis: targetMs,
          createdDateMillis: startOfDay(Date.now()),
          colorHex,
          recurrenceType,
          recurrenceIntervalDays: safeInterval
        };
        state.countdowns.push(savedCd);
      }
      saveState();
      if (window.DayMarkCloud && typeof window.DayMarkCloud.upsertCountdown === "function") {
        window.DayMarkCloud.upsertCountdown(savedCd);
      }
      closeModal();
      renderAll();
    }

    titleInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); dateField.focusEl.focus(); } });

    openModal([
      el("div", { className: "modal-header" }, [
        el("h2", { textContent: isEdit ? "Edit Event" : "New Countdown" }),
        el("div", { className: "row-gap" }, [
          isEdit ? el("button", { type: "button", className: "btn-soft danger small", onClick: () => { closeModal(); deleteCountdownWithUndo(existing); } }, "Delete") : null,
          el("button", { type: "button", className: "btn-primary small", onClick: save }, "Save")
        ])
      ]),
      el("div", { className: "field-group" }, [el("label", { className: "field-label", textContent: "Event title" }), titleInput]),
      el("div", { className: "split-2" }, [
        el("div", { className: "field-group" }, [el("label", { className: "field-label", textContent: "Target date" }), dateInput]),
        el("div", { className: "field-group" }, [el("label", { className: "field-label", textContent: "Category" }), catSelect])
      ]),
      cdRepeatWrap,
      el("div", { className: "field-group" }, [el("span", { className: "field-label", textContent: "Accent color" }), buildColorSwatches(colorHex, (hex) => { colorHex = hex; })]),
      el("div", { className: "modal-footer" }, [el("button", { type: "button", className: "btn-text", onClick: closeModal }, "Cancel")])
    ]);
    setTimeout(() => titleInput.focus(), 20);
  }

  function openHabitEditorModal(existing) {
    const isEdit = Boolean(existing);
    let emoji = isEdit ? (existing.emoji || "🎯") : "🎯";
    let colorHex = isEdit ? existing.colorHex : SWATCH_COLORS[state.habits.length % SWATCH_COLORS.length];

    const nameInput = el("input", {
      type: "text",
      className: "text-input",
      placeholder: "Habit name (e.g., Read 20 pages)",
      value: isEdit ? existing.name : ""
    });
    const customEmojiInput = el("input", {
      type: "text",
      className: "text-input",
      placeholder: "Emoji",
      style: { width: "76px", textAlign: "center", fontSize: "1.2rem" },
      value: emoji
    });
    customEmojiInput.addEventListener("input", () => {
      emoji = customEmojiInput.value.trim().slice(0, 8) || "🎯";
    });
    const catSelect = el("select", { className: "select-input" }, [
      el("option", { value: "" }, "No category"),
      ...state.habitCategories.map((c) => el("option", { value: c }, c))
    ]);
    catSelect.value = isEdit ? (existing.category || "") : (ui.habitCategory || "");

    function save() {
      const name = nameInput.value.trim().slice(0, 60);
      if (!name) { nameInput.focus(); return; }
      let savedHabit;
      if (isEdit) {
        existing.name = name;
        existing.category = catSelect.value;
        existing.emoji = emoji;
        existing.colorHex = colorHex;
        savedHabit = existing;
      } else {
        savedHabit = {
          id: uid(),
          name,
          category: catSelect.value,
          emoji,
          colorHex,
          createdAtMillis: Date.now()
        };
        state.habits.push(savedHabit);
      }
      saveState();
      if (window.DayMarkCloud && typeof window.DayMarkCloud.upsertHabit === "function") {
        window.DayMarkCloud.upsertHabit(savedHabit);
      }
      closeModal();
      renderAll();
    }

    openModal([
      el("div", { className: "modal-header" }, [
        el("h2", { textContent: isEdit ? "Edit Habit" : "New Habit" }),
        el("div", { className: "row-gap" }, [
          isEdit ? el("button", { type: "button", className: "btn-soft danger small", onClick: () => { closeModal(); deleteHabitWithUndo(existing); } }, "Delete") : null,
          el("button", { type: "button", className: "btn-primary small", onClick: save }, "Save")
        ])
      ]),
      el("div", { className: "row-gap", style: { flexWrap: "nowrap" } }, [customEmojiInput, nameInput]),
      el("div", { className: "field-group" }, [
        el("span", { className: "field-label", textContent: "Choose icon" }),
        buildEmojiPicker(HABIT_EMOJIS, emoji, (em) => { emoji = em; customEmojiInput.value = em; })
      ]),
      el("div", { className: "field-group" }, [el("label", { className: "field-label", textContent: "Category" }), catSelect]),
      el("div", { className: "field-group" }, [el("span", { className: "field-label", textContent: "Color" }), buildColorSwatches(colorHex, (hex) => { colorHex = hex; })]),
      el("div", { className: "modal-footer" }, [el("button", { type: "button", className: "btn-text", onClick: closeModal }, "Cancel")])
    ]);
    setTimeout(() => nameInput.focus(), 20);
  }

  function openCategoryModal(kind, oldName) {
    const isCountdown = kind === "countdown";
    const list = isCountdown ? state.countdownCategories : state.habitCategories;
    const isEdit = Boolean(oldName);
    const nameInput = el("input", {
      type: "text",
      className: "text-input",
      placeholder: "Category name",
      value: isEdit ? oldName : ""
    });

    function save() {
      const next = nameInput.value.trim().slice(0, 32);
      if (!next) return;
      const dup = list.some((c) => c.toLowerCase() === next.toLowerCase() && (!isEdit || c !== oldName));
      if (dup) { showToast("Category already exists."); return; }

      const affectedCountdowns = [];
      const affectedHabits = [];
      if (isEdit) {
        const idx = list.indexOf(oldName);
        if (idx !== -1) list[idx] = next;
        if (isCountdown) {
          state.countdowns.forEach((ev) => {
            if (ev.category === oldName) { ev.category = next; affectedCountdowns.push(ev); }
          });
          if (ui.countdownCategory === oldName) ui.countdownCategory = next;
        } else {
          state.habits.forEach((h) => {
            if (h.category === oldName) { h.category = next; affectedHabits.push(h); }
          });
          if (ui.habitCategory === oldName) ui.habitCategory = next;
        }
      } else {
        list.push(next);
      }
      saveState();
      syncSettingsToCloud();
      if (window.DayMarkCloud) {
        affectedCountdowns.forEach((c) => window.DayMarkCloud.upsertCountdown(c));
        affectedHabits.forEach((h) => window.DayMarkCloud.upsertHabit(h));
      }
      closeModal();
      renderAll();
    }

    nameInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); save(); } });

    openModal([
      el("div", { className: "modal-header" }, [
        el("h2", { textContent: isEdit ? "Edit Category" : "New Category" }),
        el("button", { type: "button", className: "btn-primary small", onClick: save }, "Save")
      ]),
      el("div", { className: "field-group" }, [nameInput]),
      el("div", { className: "modal-footer" }, [
        isEdit ? el("button", { type: "button", className: "btn-text danger", onClick: () => { closeModal(); deleteCategory(kind, oldName); } }, "Delete") : null,
        el("button", { type: "button", className: "btn-text", onClick: closeModal }, "Cancel")
      ])
    ]);
    setTimeout(() => nameInput.focus(), 20);
  }

  function deleteCategory(kind, name) {
    const affectedCountdowns = [];
    const affectedHabits = [];
    if (kind === "countdown") {
      state.countdownCategories = state.countdownCategories.filter((c) => c !== name);
      state.countdowns.forEach((ev) => {
        if (ev.category === name) { ev.category = ""; affectedCountdowns.push(ev); }
      });
      if (ui.countdownCategory === name) ui.countdownCategory = null;
    } else {
      state.habitCategories = state.habitCategories.filter((c) => c !== name);
      state.habits.forEach((h) => {
        if (h.category === name) { h.category = ""; affectedHabits.push(h); }
      });
      if (ui.habitCategory === name) ui.habitCategory = null;
    }
    saveState();
    syncSettingsToCloud();
    if (window.DayMarkCloud) {
      affectedCountdowns.forEach((c) => window.DayMarkCloud.upsertCountdown(c));
      affectedHabits.forEach((h) => window.DayMarkCloud.upsertHabit(h));
    }
    renderAll();
    showToast(`Deleted "${name}"`);
  }

  function openFolderEditorModal(existing) {
    const isEdit = Boolean(existing);
    let emoji = isEdit ? existing.iconKey : "📁";
    let colorHex = isEdit ? existing.colorHex : SWATCH_COLORS[state.folders.length % SWATCH_COLORS.length];

    const nameInput = el("input", {
      type: "text",
      className: "text-input",
      placeholder: "Folder name",
      value: isEdit ? existing.name : ""
    });
    const customEmojiInput = el("input", {
      type: "text",
      className: "text-input",
      style: { width: "70px", textAlign: "center", fontSize: "1.2rem" },
      value: emoji
    });
    customEmojiInput.addEventListener("input", () => { emoji = customEmojiInput.value.trim().slice(0, 8) || "📁"; });

    function save() {
      const name = nameInput.value.trim().slice(0, 50);
      if (!name) return;
      const now = Date.now();
      let savedFolder;
      if (isEdit) {
        existing.name = name;
        existing.iconKey = emoji;
        existing.colorHex = colorHex;
        existing.updatedAtMs = now;
        savedFolder = existing;
      } else {
        savedFolder = {
          id: uid(),
          name,
          iconKey: emoji,
          colorHex,
          sortOrder: state.folders.length,
          createdAtMs: now,
          updatedAtMs: now
        };
        state.folders.push(savedFolder);
      }
      saveState();
      if (window.DayMarkCloud) window.DayMarkCloud.upsertFolder(savedFolder);
      closeModal();
      renderAll();
    }

    openModal([
      el("div", { className: "modal-header" }, [
        el("h2", { textContent: isEdit ? "Edit Folder" : "New Folder" }),
        el("button", { type: "button", className: "btn-primary small", onClick: save }, "Save")
      ]),
      el("div", { className: "row-gap", style: { flexWrap: "nowrap" } }, [customEmojiInput, nameInput]),
      el("div", { className: "field-group" }, [
        el("span", { className: "field-label", textContent: "Choose emoji icon" }),
        buildEmojiPicker(FOLDER_EMOJIS, emoji, (em) => { emoji = em; customEmojiInput.value = em; })
      ]),
      el("div", { className: "field-group" }, [
        el("span", { className: "field-label", textContent: "Color" }),
        buildColorSwatches(colorHex, (hex) => { colorHex = hex; })
      ]),
      el("div", { className: "modal-footer" }, [el("button", { type: "button", className: "btn-text", onClick: closeModal }, "Cancel")])
    ]);
    setTimeout(() => nameInput.focus(), 20);
  }

  function deleteFolder(folder) {
    const affectedTasks = state.tasks.filter((t) => t.folderId === folder.id);
    state.folders = state.folders.filter((f) => f.id !== folder.id);
    affectedTasks.forEach((t) => {
      t.folderId = "";
      t.updatedAtMs = Date.now();
    });
    if (ui.selectedFolderId === folder.id) ui.selectedFolderId = null;
    saveState();
    if (window.DayMarkCloud) {
      window.DayMarkCloud.deleteFolder(folder.id);
      affectedTasks.forEach((t) => window.DayMarkCloud.upsertTask(t));
    }
    renderAll();
    showToast(`Deleted folder "${folder.name}"`);
  }

  function openTagEditorModal(existing) {
    const isEdit = Boolean(existing);
    let emoji = isEdit ? (existing.iconKey || "🏷️") : "🏷️";
    let colorHex = isEdit ? existing.colorHex : SWATCH_COLORS[state.tags.length % SWATCH_COLORS.length];
    const nameInput = el("input", {
      type: "text",
      className: "text-input",
      placeholder: "Tag name (no # needed)",
      value: isEdit ? existing.name : ""
    });
    const customEmojiInput = el("input", {
      type: "text",
      className: "text-input",
      placeholder: "Emoji",
      style: { width: "70px", textAlign: "center", fontSize: "1.2rem" },
      value: emoji
    });
    customEmojiInput.addEventListener("input", () => {
      emoji = customEmojiInput.value.trim().slice(0, 8) || "🏷️";
    });

    function save() {
      const name = nameInput.value.trim().replace(/^#+/, "").slice(0, 32);
      if (!name) return;
      const now = Date.now();
      let savedTag = null;
      const renamedTasks = [];
      if (isEdit) {
        const oldName = existing.name;
        existing.name = name;
        existing.iconKey = emoji;
        existing.colorHex = colorHex;
        existing.updatedAtMs = now;
        savedTag = existing;
        if (oldName.toLowerCase() !== name.toLowerCase()) {
          state.tasks.forEach((t) => {
            if (t.tags.some((tn) => tn.toLowerCase() === oldName.toLowerCase())) {
              t.tags = t.tags.map((tn) => tn.toLowerCase() === oldName.toLowerCase() ? name : tn);
              t.updatedAtMs = now;
              renamedTasks.push(t);
            }
          });
          if (ui.selectedTagName && ui.selectedTagName.toLowerCase() === oldName.toLowerCase()) {
            ui.selectedTagName = name;
          }
        }
      } else {
        if (!state.tags.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
          const nextSort = state.tags.reduce((mx, t) => Math.max(mx, Number(t.sortOrder) || 0), -1) + 1;
          savedTag = { id: uid(), name, iconKey: emoji, colorHex, sortOrder: nextSort, createdAtMs: now, updatedAtMs: now };
          state.tags.push(savedTag);
        } else {
          showToast(`Tag #${name} already exists`);
          return;
        }
      }
      saveState();
      if (window.DayMarkCloud) {
        if (savedTag) window.DayMarkCloud.upsertTag(savedTag);
        renamedTasks.forEach((t) => window.DayMarkCloud.upsertTask(t));
      }
      closeModal();
      renderAll();
    }

    nameInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); save(); } });

    openModal([
      el("div", { className: "modal-header" }, [
        el("h2", { textContent: isEdit ? "Edit Tag" : "New Tag" }),
        el("div", { className: "row-gap" }, [
          isEdit ? el("button", { type: "button", className: "btn-soft danger small", onClick: () => { closeModal(); deleteTag(existing); } }, "Delete") : null,
          el("button", { type: "button", className: "btn-primary small", onClick: save }, "Save")
        ])
      ]),
      el("div", { className: "row-gap", style: { flexWrap: "nowrap" } }, [customEmojiInput, nameInput]),
      el("div", { className: "field-group" }, [
        el("span", { className: "field-label", textContent: "Choose emoji icon" }),
        buildEmojiPicker(TAG_EMOJIS, emoji, (em) => { emoji = em; customEmojiInput.value = em; })
      ]),
      el("div", { className: "field-group" }, [
        el("span", { className: "field-label", textContent: "Color" }),
        buildColorSwatches(colorHex, (hex) => { colorHex = hex; })
      ]),
      el("div", { className: "modal-footer" }, [el("button", { type: "button", className: "btn-text", onClick: closeModal }, "Cancel")])
    ]);
    setTimeout(() => nameInput.focus(), 20);
  }

  function deleteTag(tag) {
    state.tags = state.tags.filter((t) => t.id !== tag.id);
    const low = tag.name.toLowerCase();
    const affectedTasks = [];
    state.tasks.forEach((t) => {
      if (t.tags.some((tn) => tn.toLowerCase() === low)) {
        t.tags = t.tags.filter((tn) => tn.toLowerCase() !== low);
        t.updatedAtMs = Date.now();
        affectedTasks.push(t);
      }
    });
    if (ui.selectedTagName && ui.selectedTagName.toLowerCase() === low) ui.selectedTagName = null;
    saveState();
    if (window.DayMarkCloud) {
      window.DayMarkCloud.deleteTag(tag.id);
      affectedTasks.forEach((t) => window.DayMarkCloud.upsertTask(t));
    }
    renderAll();
    showToast(`Deleted tag #${tag.name}`);
  }

  function openImportConfirmModal(backup) {
    openModal([
      el("div", { className: "modal-header" }, [
        el("h2", { textContent: "Import Backup" })
      ]),
      el("p", { className: "subtitle", textContent: `Found: ${backupSummary(backup)}` }),
      el("p", { className: "subtitle", textContent: "Merge keeps your existing items and adds or updates imported ones. Replace All overwrites everything currently saved in this browser." }),
      el("div", { className: "modal-footer" }, [
        el("button", { type: "button", className: "btn-text", onClick: closeModal }, "Cancel"),
        el("button", {
          type: "button",
          className: "btn-soft danger",
          onClick: () => {
            applyImportedBackup(backup, true);
            closeModal();
            showToast("Backup restored (replaced all data)");
          }
        }, "Replace All"),
        el("button", {
          type: "button",
          className: "btn-primary",
          onClick: () => {
            applyImportedBackup(backup, false);
            closeModal();
            showToast("Backup merged successfully");
          }
        }, "Merge")
      ])
    ]);
  }

  // ---------------------------------------------------------------------------
  // Browser Reminder Scheduler (checks every 30s while tab is open)
  // ---------------------------------------------------------------------------
  function checkDueReminders() {
    if (!state.preferences.notificationsEnabled) return;
    if (!("Notification" in window) || Notification.permission !== "granted") return;

    let notified;
    try {
      notified = new Set(JSON.parse(localStorage.getItem(NOTIFIED_KEY) || "[]"));
    } catch (_err) {
      notified = new Set();
    }

    const now = Date.now();
    let changed = false;
    for (const t of state.tasks) {
      if (t.status !== "ACTIVE" || !t.reminderEnabled || !t.dueDateMillis) continue;
      const fireAt = t.dueDateMillis - (Number(t.reminderOffsetMinutes || 0) * 60_000);
      const key = `${t.id}::${fireAt}`;
      if (notified.has(key)) continue;
      if (now >= fireAt && now - fireAt < 10 * 60_000) {
        new Notification(t.title, {
          body: `Due ${formatDueLabel(t)}`
        });
        notified.add(key);
        changed = true;
      }
    }

    if (changed) {
      try {
        const arr = Array.from(notified).slice(-200);
        localStorage.setItem(NOTIFIED_KEY, JSON.stringify(arr));
      } catch (_err) {
        // Ignore storage error
      }
    }
  }
  setInterval(checkDueReminders, 30_000);

  // ---------------------------------------------------------------------------
  // Desktop Keyboard Shortcuts (N, /, 1-4, Esc)
  // ---------------------------------------------------------------------------
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!datePickerEl.classList.contains("hidden")) { closeDatePicker(); return; }
      if (!contextMenu.classList.contains("hidden")) { closeContextMenu(); return; }
      if (!modalBackdrop.classList.contains("hidden")) { closeModal(); return; }
      closeQuickSuggestions();
      return;
    }

    const tag = (document.activeElement && document.activeElement.tagName) || "";
    const inEditable = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (document.activeElement && document.activeElement.isContentEditable);
    if (inEditable || e.ctrlKey || e.metaKey || e.altKey || !modalBackdrop.classList.contains("hidden")) return;

    if (e.key === "/") {
      e.preventDefault();
      globalSearch.focus();
      globalSearch.select();
    } else if (e.key === "n" || e.key === "N") {
      e.preventDefault();
      if (ui.tab === "tasks") quickInput.focus();
      else if (ui.tab === "calendar") openTaskEditorModal(null, { dueDayKey: ui.calSelectedDayKey });
      else if (ui.tab === "countdown") openCountdownEditorModal(null);
      else if (ui.tab === "habits") openHabitEditorModal(null);
    } else if (e.key === "1") { setTab("tasks"); }
    else if (e.key === "2") { setTab("calendar"); }
    else if (e.key === "3") { setTab("countdown"); }
    else if (e.key === "4") { setTab("habits"); }
  });

  // ---------------------------------------------------------------------------
  // Initial Render
  // ---------------------------------------------------------------------------
  function renderAll() {
    renderChrome();
    if (ui.tab === "tasks") renderTasksView();
    else if (ui.tab === "calendar") renderCalendarView();
    else if (ui.tab === "countdown") renderCountdownView();
    else if (ui.tab === "habits") renderHabitsView();
    else if (ui.tab === "settings") renderSettings();
  }

  // ---------------------------------------------------------------------------
  // Firebase Auto Sync UI Bridge
  // ---------------------------------------------------------------------------
  let lastCloudStatus = null;

  function renderCloudStatus(snap) {
    if (!snap) return;
    lastCloudStatus = snap;

    const sideDot = document.getElementById("sidebar-sync-dot");
    const sideLabel = document.getElementById("sidebar-sync-label");
    const badgeDot = document.getElementById("sync-status-dot");
    const badgeText = document.getElementById("sync-status-text");
    const signedOutEl = document.getElementById("sync-signed-out");
    const signedInEl = document.getElementById("sync-signed-in");
    const avatarEl = document.getElementById("sync-user-avatar");
    const nameEl = document.getElementById("sync-user-name");
    const emailEl = document.getElementById("sync-user-email");
    const autoToggle = document.getElementById("sync-auto-toggle");
    const lastTimeEl = document.getElementById("sync-last-time");
    const errBox = document.getElementById("sync-error-box");
    const envHint = document.getElementById("sync-env-hint");

    let dotClass = "offline";
    let label = "Local only";
    if (snap.user) {
      if (!snap.autoSyncEnabled) {
        dotClass = "offline";
        label = "Sync paused";
      } else if (snap.state === "syncing") {
        dotClass = "syncing";
        label = "Syncing…";
      } else if (snap.state === "synced") {
        dotClass = "synced";
        label = "Synced";
      } else if (snap.state === "error") {
        dotClass = "error";
        label = "Sync error";
      } else {
        dotClass = "offline";
        label = "Connected";
      }
    } else if (snap.state === "syncing") {
      dotClass = "syncing";
      label = "Signing in…";
    } else if (snap.state === "error") {
      dotClass = "error";
      label = "Sync error";
    }

    sideDot.className = `sync-dot ${dotClass}`;
    sideLabel.textContent = label;
    badgeDot.className = `sync-dot ${dotClass}`;
    badgeText.textContent = label;

    signedOutEl.classList.toggle("hidden", Boolean(snap.user));
    signedInEl.classList.toggle("hidden", !snap.user);

    if (snap.user) {
      nameEl.textContent = snap.user.displayName || "Google Account";
      emailEl.textContent = snap.user.email || "";
      avatarEl.textContent = (snap.user.displayName || snap.user.email || "G").charAt(0).toUpperCase();
      autoToggle.checked = Boolean(snap.autoSyncEnabled);
      if (snap.lastSyncedAt) {
        const tStr = new Date(snap.lastSyncedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" });
        lastTimeEl.textContent = snap.autoSyncEnabled ? `Last synced at ${tStr}` : `Auto sync paused · Last synced at ${tStr}`;
      } else {
        lastTimeEl.textContent = snap.autoSyncEnabled ? "Automatically pushes edits and receives live updates" : "Auto sync paused";
      }
    }

    if (snap.isFileProtocol) {
      envHint.textContent = "Opened via file:// — run a local server (e.g. python -m http.server 8080) to enable Google Sign-In & Firebase auto sync.";
    } else {
      envHint.textContent = "Sign in with your Google account to sync with the ProTik Android app in real time.";
    }

    if (snap.error) {
      errBox.textContent = snap.error;
      errBox.classList.remove("hidden");
    } else {
      errBox.textContent = "";
      errBox.classList.add("hidden");
    }
  }

  function populateConfigInputs(cfg) {
    if (!cfg) return;
    document.getElementById("fb-project-id").value = cfg.projectId || "";
    document.getElementById("fb-database-id").value = cfg.databaseId || "";
    document.getElementById("fb-api-key").value = cfg.apiKey || "";
    document.getElementById("fb-auth-domain").value = cfg.authDomain || "";
    document.getElementById("fb-app-id").value = cfg.appId || "";
    document.getElementById("fb-sender-id").value = cfg.messagingSenderId || "";
  }

  function bindCloudBridge() {
    if (!window.DayMarkCloud) return;
    window.DayMarkCloud.configure({
      onStatusChange: renderCloudStatus,
      getLocalState: () => ({
        folders: state.folders,
        tags: state.tags,
        tasks: state.tasks,
        countdowns: state.countdowns,
        countdownCategories: state.countdownCategories,
        habits: state.habits,
        habitCategories: state.habitCategories,
        habitLogs: state.habitLogs,
        preferences: state.preferences
      }),
      onRemoteSync: (colName, data) => {
        if (colName === "settings" && data && typeof data === "object") {
          if (Array.isArray(data.countdownCategories)) {
            state.countdownCategories = data.countdownCategories;
          }
          if (Array.isArray(data.habitCategories)) {
            state.habitCategories = data.habitCategories;
          }
          const curP = state.preferences;
          if (["oled_dark", "light", "system"].includes(data.themeMode)) curP.themeMode = data.themeMode;
          if (typeof data.colorTheme === "string" && ACCENT_THEMES.some((t) => t.id === data.colorTheme)) {
            curP.colorTheme = data.colorTheme;
          }
          if (typeof data.customAccentHex === "string" && /^#[0-9A-Fa-f]{6}$/.test(data.customAccentHex)) {
            curP.customAccentHex = data.customAccentHex.toUpperCase();
          } else if (data.colorTheme && !data.customAccentHex) {
            curP.customAccentHex = null;
          }
          if (typeof data.fontOption === "string" && FONT_STACKS[data.fontOption] && data.fontOption !== "custom") {
            if (curP.fontOption !== "custom") curP.fontOption = data.fontOption;
          }
          if (Number.isFinite(Number(data.fontScale))) {
            curP.fontScale = Math.min(1.3, Math.max(0.85, Number(data.fontScale)));
          }
          if (typeof data.notificationsEnabled === "boolean") {
            curP.notificationsEnabled = data.notificationsEnabled;
          }
          if (Number.isFinite(Number(data.defaultReminderOffsetMinutes))) {
            curP.defaultReminderOffsetMinutes = Math.min(10080, Math.max(0, Math.round(Number(data.defaultReminderOffsetMinutes))));
          }
          if (["date", "folder", "tag"].includes(data.groupBy)) {
            curP.groupBy = data.groupBy === "folder" ? "tag" : data.groupBy;
          }
          if (typeof data.showGoogleCalendarEvents === "boolean") {
            curP.showGoogleCalendarEvents = data.showGoogleCalendarEvents;
          }
          if (Array.isArray(data.hiddenGoogleCalendarIds)) {
            curP.hiddenGoogleCalendarIds = data.hiddenGoogleCalendarIds.filter((x) => typeof x === "string" && x.trim().length > 0);
          }
          applyThemeAndTypography();
          saveState();
          renderAll();
          return;
        }
        if (!Array.isArray(data)) return;
        if (colName === "folders") state.folders = data;
        else if (colName === "tags") state.tags = data;
        else if (colName === "tasks") state.tasks = data;
        else if (colName === "countdowns") state.countdowns = data;
        else if (colName === "habits") state.habits = data;
        else if (colName === "habitLogs") state.habitLogs = data;
        saveState();
        renderAll();
      }
    });
    populateConfigInputs(window.DayMarkCloud.getStatus().config);
  }

  document.getElementById("sidebar-sync-pill").addEventListener("click", () => {
    setTab("settings");
    setTimeout(() => {
      const card = document.getElementById("settings-sync-card");
      if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 40);
  });

  document.getElementById("btn-google-signin").addEventListener("click", () => {
    if (!window.DayMarkCloud) {
      showToast("Firebase module did not load. Check your internet connection.");
      return;
    }
    window.DayMarkCloud.signInWithGoogle();
  });

  document.getElementById("btn-google-signout").addEventListener("click", () => {
    if (window.DayMarkCloud) {
      window.DayMarkCloud.signOut();
      showToast("Signed out — local data kept safely.");
    }
  });

  document.getElementById("btn-sync-now").addEventListener("click", () => {
    if (window.DayMarkCloud) window.DayMarkCloud.syncNow();
  });

  document.getElementById("sync-auto-toggle").addEventListener("change", (e) => {
    if (window.DayMarkCloud) window.DayMarkCloud.setAutoSync(e.target.checked);
  });

  const fbConfigPanel = document.getElementById("fb-config-panel");
  const fbConfigBtn = document.getElementById("btn-toggle-fb-config");
  fbConfigBtn.addEventListener("click", () => {
    const hidden = fbConfigPanel.classList.toggle("hidden");
    fbConfigBtn.textContent = hidden ? "Configure Firebase project ▾" : "Hide Firebase project config ▴";
    if (!hidden && window.DayMarkCloud) {
      populateConfigInputs(window.DayMarkCloud.getStatus().config);
    }
  });

  document.getElementById("btn-fb-config-save").addEventListener("click", async () => {
    if (!window.DayMarkCloud) return;
    await window.DayMarkCloud.updateConfig({
      projectId: document.getElementById("fb-project-id").value,
      databaseId: document.getElementById("fb-database-id").value,
      apiKey: document.getElementById("fb-api-key").value,
      authDomain: document.getElementById("fb-auth-domain").value,
      appId: document.getElementById("fb-app-id").value,
      messagingSenderId: document.getElementById("fb-sender-id").value
    });
    showToast("Firebase config saved & reconnecting");
  });

  document.getElementById("btn-fb-config-reset").addEventListener("click", async () => {
    if (!window.DayMarkCloud) return;
    await window.DayMarkCloud.resetConfig();
    populateConfigInputs(window.DayMarkCloud.getDefaultConfig());
    showToast("Reset to default ProTik Firebase project");
  });

  // ---------------------------------------------------------------------------
  // Google Calendar Integration Handlers
  // ---------------------------------------------------------------------------
  function hydrateGCalCache() {
    if (!window.DayMarkCloud || typeof window.DayMarkCloud.getCachedGoogleCalendarData !== "function") return;
    const cached = window.DayMarkCloud.getCachedGoogleCalendarData();
    if (Array.isArray(cached.calendars) && cached.calendars.length && !ui.gcalCalendars.length) {
      ui.gcalCalendars = cached.calendars;
    }
    if (Array.isArray(cached.events) && cached.events.length && !ui.gcalEvents.length) {
      ui.gcalEvents = cached.events;
    }
  }

  async function loadGCalEvents(manualClick) {
    if (!window.DayMarkCloud || !window.DayMarkCloud.isGoogleCalendarConnected()) return;
    const hasToken = typeof window.DayMarkCloud.hasValidGCalToken === "function"
      ? window.DayMarkCloud.hasValidGCalToken()
      : true;
    if (!hasToken) {
      hydrateGCalCache();
      if (manualClick) {
        await handleConnectGCal();
      } else {
        ui.gcalError = "Session expired — click Refresh to update events.";
        if (ui.tab === "calendar") renderCalendarView();
        if (ui.tab === "settings") renderSettings();
      }
      return;
    }
    ui.gcalSyncing = true;
    ui.gcalError = null;
    if (ui.tab === "calendar") renderCalendarView();
    if (ui.tab === "settings") renderSettings();
    try {
      const now = Date.now();
      const timeMinIso = new Date(now - 90 * 86400000).toISOString();
      const timeMaxIso = new Date(now + 180 * 86400000).toISOString();
      if (typeof window.DayMarkCloud.fetchAllGoogleCalendarsAndEvents === "function") {
        const res = await window.DayMarkCloud.fetchAllGoogleCalendarsAndEvents(timeMinIso, timeMaxIso);
        ui.gcalCalendars = Array.isArray(res && res.calendars) ? res.calendars : [];
        ui.gcalEvents = Array.isArray(res && res.events) ? res.events : [];
      } else {
        ui.gcalEvents = await window.DayMarkCloud.fetchGoogleCalendarEvents(timeMinIso, timeMaxIso);
      }
      ui.gcalError = null;
    } catch (err) {
      // Keep cached calendars and events visible if token expired
      if (err && (err.code === "gcal/expired" || err.code === "gcal/not-connected")) {
        hydrateGCalCache();
        ui.gcalError = "Session expired — click Refresh to update events.";
      } else {
        ui.gcalError = (err && err.message) ? err.message : "Failed to load Google Calendar events.";
      }
    } finally {
      ui.gcalSyncing = false;
      if (ui.tab === "calendar") renderCalendarView();
      if (ui.tab === "settings") renderSettings();
    }
  }

  async function handleConnectGCal() {
    if (!window.DayMarkCloud) {
      showToast("Google Calendar requires opening this page via http(s).");
      return;
    }
    ui.gcalSyncing = true;
    ui.gcalError = null;
    if (ui.tab === "calendar") renderCalendarView();
    if (ui.tab === "settings") renderSettings();
    try {
      await window.DayMarkCloud.connectGoogleCalendar();
      await loadGCalEvents();
      showToast("Google Calendar connected");
    } catch (err) {
      ui.gcalSyncing = false;
      ui.gcalError = (err && err.message) ? err.message : "Could not connect to Google Calendar.";
      if (ui.tab === "calendar") renderCalendarView();
      if (ui.tab === "settings") renderSettings();
      showToast(ui.gcalError);
    }
  }

  function handleDisconnectGCal() {
    if (window.DayMarkCloud) window.DayMarkCloud.disconnectGoogleCalendar();
    ui.gcalCalendars = [];
    ui.gcalEvents = [];
    ui.gcalError = null;
    ui.gcalSyncing = false;
    if (ui.tab === "calendar") renderCalendarView();
    if (ui.tab === "settings") renderSettings();
    showToast("Google Calendar disconnected");
  }

  function toggleShowGCalEvents(nextVal) {
    state.preferences.showGoogleCalendarEvents = Boolean(nextVal);
    saveState();
    syncSettingsToCloud();
    if (ui.tab === "calendar") renderCalendarView();
    if (ui.tab === "settings") renderSettings();
  }

  function toggleGoogleCalendarVisible(calId, isVisible) {
    const cleanId = String(calId || "").trim();
    if (!cleanId) return;
    const set = new Set(Array.isArray(state.preferences.hiddenGoogleCalendarIds) ? state.preferences.hiddenGoogleCalendarIds : []);
    if (isVisible) set.delete(cleanId);
    else set.add(cleanId);
    state.preferences.hiddenGoogleCalendarIds = Array.from(set);
    saveState();
    syncSettingsToCloud();
    if (ui.tab === "calendar") renderCalendarView();
    if (ui.tab === "settings") renderSettings();
  }

  const calGCalConnectEl = document.getElementById("btn-cal-gcal-connect");
  if (calGCalConnectEl) calGCalConnectEl.addEventListener("click", handleConnectGCal);
  const calGCalToggleEl = document.getElementById("btn-cal-gcal-toggle");
  if (calGCalToggleEl) calGCalToggleEl.addEventListener("click", () => toggleShowGCalEvents(!state.preferences.showGoogleCalendarEvents));
  const calGCalRefreshEl = document.getElementById("btn-cal-gcal-refresh");
  if (calGCalRefreshEl) calGCalRefreshEl.addEventListener("click", () => loadGCalEvents(true));

  const gcalShowToggleEl = document.getElementById("gcal-show-toggle");
  if (gcalShowToggleEl) gcalShowToggleEl.addEventListener("change", (e) => toggleShowGCalEvents(e.target.checked));
  const gcalConnectEl = document.getElementById("btn-gcal-connect");
  if (gcalConnectEl) gcalConnectEl.addEventListener("click", handleConnectGCal);
  const gcalRefreshEl = document.getElementById("btn-gcal-refresh");
  if (gcalRefreshEl) gcalRefreshEl.addEventListener("click", () => loadGCalEvents(true));
  const gcalDisconnectEl = document.getElementById("btn-gcal-disconnect");
  if (gcalDisconnectEl) gcalDisconnectEl.addEventListener("click", handleDisconnectGCal);

  function initGCalOnStartup() {
    if (!window.DayMarkCloud || !window.DayMarkCloud.isGoogleCalendarConnected()) return;
    hydrateGCalCache();
    renderAll();
    const hasToken = typeof window.DayMarkCloud.hasValidGCalToken === "function"
      ? window.DayMarkCloud.hasValidGCalToken()
      : true;
    if (hasToken) {
      loadGCalEvents(false);
    }
  }

  window.addEventListener("daymark-cloud-ready", () => {
    bindCloudBridge();
    initGCalOnStartup();
  });
  if (window.DayMarkCloud) {
    bindCloudBridge();
    initGCalOnStartup();
  } else if (window.location.protocol === "file:") {
    renderCloudStatus({
      user: null,
      autoSyncEnabled: true,
      state: "offline",
      lastSyncedAt: null,
      error: null,
      isFileProtocol: true
    });
  }

  applyThemeAndTypography();
  loadSavedCustomFont();
  renderAll();
  checkDueReminders();
  void lastCloudStatus;
})();
