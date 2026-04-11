const STORAGE = {
  weekAnchor: "eqtime_week_anchor",
  assignments: "eqtime_assignments",
};

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

function pad2(n) {
  return String(n).padStart(2, "0");
}

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function saveJSON(key, val) {
  localStorage.setItem(key, JSON.stringify(val));
}

function uid() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

/* ---------- week logic ---------- */

function getMondayOfWeek(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diff = (day === 0 ? -6 : 1) - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function getCurrentWeek() {
  const anchor = loadJSON(STORAGE.weekAnchor, null);
  if (!anchor) return null;
  const baseMonday = new Date(anchor.baseMonday);
  const nowMonday = getMondayOfWeek(new Date());
  const diffMs = nowMonday.getTime() - baseMonday.getTime();
  const diffWeeks = Math.round(diffMs / (7 * 86400000));
  return anchor.baseWeek + diffWeeks;
}

function getWeekForDate(date) {
  const anchor = loadJSON(STORAGE.weekAnchor, null);
  if (!anchor) return null;
  const baseMonday = new Date(anchor.baseMonday);
  const targetMonday = getMondayOfWeek(date);
  const diffMs = targetMonday.getTime() - baseMonday.getTime();
  const diffWeeks = Math.round(diffMs / (7 * 86400000));
  return anchor.baseWeek + diffWeeks;
}

/* ---------- clock & header ---------- */

function tickClock() {
  const now = new Date();
  const elTime = document.getElementById("clock-time");
  const elDate = document.getElementById("clock-date");
  const elWeek = document.getElementById("school-week");
  if (!elTime || !elDate || !elWeek) return;

  elTime.textContent = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
  const wd = WEEKDAYS[now.getDay()];
  elDate.textContent = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 星期${wd}`;

  const wk = getCurrentWeek();
  elWeek.textContent = wk === null ? "第 ? 周（请设定）" : `第 ${wk} 周`;
}

/* ---------- form toggle ---------- */

function bindFormToggles() {
  document.querySelectorAll(".btn-add").forEach((btn) => {
    btn.addEventListener("click", () => {
      const formId = btn.dataset.target;
      const form = formId ? document.getElementById(formId) : null;
      if (!form) return;
      const isOpen = form.classList.contains("visible");
      if (isOpen) {
        form.classList.remove("visible");
        btn.classList.remove("open");
      } else {
        form.classList.add("visible");
        btn.classList.add("open");
      }
    });
  });
}

/* ---------- list sections ---------- */

const ASSIGNMENT_WEEK_UNKNOWN = 9999;

function formatAssignmentDueMeta(dueDate, dueTime) {
  if (!dueDate) return "";
  const [y, mo, da] = dueDate.split("-").map(Number);
  const d = new Date(y, mo - 1, da);
  if (Number.isNaN(d.getTime())) return "";
  if (dueTime) {
    const [h, mi] = dueTime.split(":").map(Number);
    d.setHours(h || 0, mi || 0, 0, 0);
  }
  const wd = WEEKDAYS[d.getDay()];
  return dueTime ? `${dueDate} ${dueTime} 星期${wd}` : `${dueDate} 星期${wd}`;
}

/** 有截止日期 → 用锚点与日期算出周次；否则用手填周次；再否则用当前周；仍无则未知 */
function resolveAssignmentWeek(weekFieldValue, dueDateStr) {
  const dueDate = String(dueDateStr || "").trim();
  if (dueDate) {
    const [y, mo, da] = dueDate.split("-").map(Number);
    if (Number.isFinite(y) && Number.isFinite(mo) && Number.isFinite(da)) {
      const d = new Date(y, mo - 1, da, 12, 0, 0, 0);
      const w = getWeekForDate(d);
      if (w !== null) return w;
    }
  }
  const manual = parseInt(String(weekFieldValue ?? "").trim(), 10);
  if (Number.isFinite(manual) && manual >= 0) return manual;
  const cur = getCurrentWeek();
  if (cur !== null) return cur;
  return ASSIGNMENT_WEEK_UNKNOWN;
}

function assignmentWeekHeading(week) {
  return week === ASSIGNMENT_WEEK_UNKNOWN ? "未指定周次（请设定顶部当前周或填写日期）" : `第 ${week} 周`;
}

function normalizeWeightPct(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = typeof raw === "number" ? raw : parseFloat(String(raw).trim());
  if (!Number.isFinite(n)) return null;
  const clamped = Math.min(100, Math.max(0, n));
  return Math.round(clamped * 10) / 10;
}

function formatWeightPctDisplay(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return "";
  const r = Math.round(x * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

const ASSIGNMENT_KINDS = new Set(["quiz", "assignment", "lab", "exam"]);

function normalizeAssignment(item) {
  let dueDate = item.dueDate ? String(item.dueDate).trim() || null : null;
  let dueTime = item.dueTime ? String(item.dueTime).trim() || null : null;
  const kind = ASSIGNMENT_KINDS.has(item.kind) ? item.kind : "";

  if (!dueDate && item.due) {
    const d = new Date(item.due);
    if (!Number.isNaN(d.getTime())) {
      dueDate = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
      if (!dueTime) {
        dueTime = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
      }
    }
  }

  if (!dueDate) dueTime = null;

  let week;
  if (dueDate) {
    const [y, mo, da] = dueDate.split("-").map(Number);
    const d = new Date(y, mo - 1, da, 12, 0, 0, 0);
    if (Number.isNaN(d.getTime())) {
      week = ASSIGNMENT_WEEK_UNKNOWN;
    } else {
      const w = getWeekForDate(d);
      week = w !== null ? w : ASSIGNMENT_WEEK_UNKNOWN;
    }
  } else {
    week = parseInt(item.week, 10);
    if (!Number.isFinite(week)) week = ASSIGNMENT_WEEK_UNKNOWN;
  }

  let weightPct = normalizeWeightPct(item.weightPct);
  if (!ASSIGNMENT_KINDS.has(kind)) weightPct = null;

  return {
    id: item.id,
    title: item.title || "",
    content: item.content || "",
    kind,
    week,
    dueDate,
    dueTime,
    weightPct,
    done: !!item.done,
  };
}

function patchListItem(storageKey, id, patch) {
  const list = loadJSON(storageKey, []);
  const idx = list.findIndex((x) => x.id === id);
  if (idx === -1) return false;
  list[idx] = { ...list[idx], ...patch };
  saveJSON(storageKey, list);
  return true;
}

function removeListItem(storageKey, id) {
  const next = loadJSON(storageKey, []).filter((x) => x.id !== id);
  saveJSON(storageKey, next);
  renderAllLists();
}

function appendItemDeleteBtn(li, storageKey, itemId) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "item__delete";
  btn.setAttribute("aria-label", "删除");
  btn.title = "删除";
  btn.textContent = "×";
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    removeListItem(storageKey, itemId);
  });
  li.appendChild(btn);
}

function assignmentSortKey(item) {
  if (!item.dueDate) return [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  const [y, mo, da] = item.dueDate.split("-").map(Number);
  const dayMs = new Date(y, mo - 1, da).getTime();
  if (Number.isNaN(dayMs)) return [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  if (!item.dueTime) return [dayMs, -1];
  const [h, mi] = item.dueTime.split(":").map(Number);
  return [dayMs, (h || 0) * 60 + (mi || 0)];
}

function compareAssignments(a, b) {
  if (a.week !== b.week) return a.week - b.week;
  const [da, ta] = assignmentSortKey(a);
  const [db, tb] = assignmentSortKey(b);
  if (da !== db) return da - db;
  if (ta !== tb) return ta - tb;
  return (a.title || "").localeCompare(b.title || "", "zh");
}

function bindEditableTitle(el, storageKey, item, afterSave) {
  el.title = "双击修改标题";
  el.addEventListener("dblclick", (e) => {
    e.preventDefault();
    const input = document.createElement("input");
    input.type = "text";
    input.className = "item__inline-input item__inline-input--title";
    input.value = item.title;
    el.replaceWith(input);
    input.focus();
    input.select();
    const commit = () => {
      const v = String(input.value || "").trim();
      if (!v) {
        afterSave();
        return;
      }
      patchListItem(storageKey, item.id, { title: v });
      afterSave();
    };
    input.addEventListener("blur", commit);
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        input.blur();
      }
      if (ev.key === "Escape") {
        ev.preventDefault();
        input.removeEventListener("blur", commit);
        afterSave();
      }
    });
  });
}

function bindEditableWeight(el, storageKey, item, afterSave) {
  el.title = "双击修改分数占比";
  el.addEventListener("dblclick", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    input.max = "100";
    input.step = "0.1";
    input.className = "item__inline-input item__weight-inline";
    input.value = item.weightPct != null ? String(item.weightPct) : "";
    el.replaceWith(input);
    input.focus();
    input.select();
    const commit = () => {
      const w = normalizeWeightPct(input.value);
      patchListItem(storageKey, item.id, { weightPct: w != null ? w : undefined });
      afterSave();
    };
    input.addEventListener("blur", commit);
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        input.blur();
      }
      if (ev.key === "Escape") {
        ev.preventDefault();
        input.removeEventListener("blur", commit);
        afterSave();
      }
    });
  });
}

function appendAssignmentKindColumn(head, item, storageKey) {
  const k = item.kind;
  if (!k || !ASSIGNMENT_KINDS.has(k)) return;

  const col = document.createElement("div");
  col.className = "item__tag-col";

  const tag = document.createElement("span");
  if (k === "quiz") {
    tag.className = "item__tag item__tag--quiz";
    tag.textContent = "QUIZ";
  } else if (k === "exam") {
    tag.className = "item__tag item__tag--exam";
    tag.textContent = "EXAM";
  } else if (k === "assignment") {
    tag.className = "item__tag item__tag--assignment";
    tag.textContent = "assignment";
  } else {
    tag.className = "item__tag item__tag--lab";
    tag.textContent = "lab";
  }
  col.appendChild(tag);

  if (ASSIGNMENT_KINDS.has(k)) {
    const hasW = item.weightPct != null;
    const wEl = document.createElement("span");
    wEl.className = hasW
      ? `item__tag-weight item__tag-weight--${k} item__editable`
      : `item__tag-weight item__tag-weight--${k} item__tag-weight--empty item__editable`;
    wEl.textContent = hasW ? `${formatWeightPctDisplay(item.weightPct)}%` : "占比";
    bindEditableWeight(wEl, storageKey, item, renderAllLists);
    col.appendChild(wEl);
  }

  head.appendChild(col);
}

function bindEditableContent(el, storageKey, item, afterSave, opts = {}) {
  const allowEmpty = opts.allowEmpty !== false;
  el.title = "双击修改说明";
  el.addEventListener("dblclick", (e) => {
    e.preventDefault();
    const ta = document.createElement("textarea");
    ta.className = "item__inline-textarea";
    ta.value = item.content || "";
    el.replaceWith(ta);
    ta.focus();
    const commit = () => {
      const v = String(ta.value || "").trim();
      if (!v && !allowEmpty) {
        afterSave();
        return;
      }
      patchListItem(storageKey, item.id, v ? { content: v } : { content: undefined });
      afterSave();
    };
    ta.addEventListener("blur", commit);
    ta.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ta.removeEventListener("blur", commit);
        afterSave();
      }
    });
  });
}

function bindEditableAssignmentMeta(el, storageKey, item, afterSave) {
  el.title = "双击修改日期与时间（失焦自动保存）";
  el.addEventListener("dblclick", (e) => {
    e.preventDefault();
    const wrap = document.createElement("div");
    wrap.className = "item__meta-edit";
    wrap.tabIndex = -1;
    const dateIn = document.createElement("input");
    dateIn.type = "date";
    dateIn.value = item.dueDate || "";
    const timeIn = document.createElement("input");
    timeIn.type = "time";
    timeIn.value = item.dueTime || "";
    const row = document.createElement("div");
    row.className = "item__meta-edit__row";
    row.appendChild(dateIn);
    row.appendChild(timeIn);
    wrap.appendChild(row);
    el.replaceWith(wrap);
    dateIn.focus();

    let cancelled = false;
    let committed = false;
    const commit = () => {
      if (cancelled || committed) return;
      committed = true;
      const d = String(dateIn.value || "").trim();
      const t = String(timeIn.value || "").trim();
      const patch = {};
      if (d) {
        patch.dueDate = d;
        patch.dueTime = t || null;
        patch.week = resolveAssignmentWeek(null, d);
      } else {
        patch.dueDate = null;
        patch.dueTime = null;
      }
      patchListItem(storageKey, item.id, patch);
      afterSave();
    };

    wrap.addEventListener("focusout", (ev) => {
      if (cancelled || committed) return;
      if (wrap.contains(ev.relatedTarget)) return;
      commit();
    });

    wrap.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        cancelled = true;
        if (document.activeElement && wrap.contains(document.activeElement)) {
          (document.activeElement).blur();
        }
        afterSave();
      }
      if (ev.key === "Enter" && (ev.target === dateIn || ev.target === timeIn)) {
        ev.preventDefault();
        (ev.target).blur();
      }
    });
  });
}

function renderAssignmentList() {
  const ul = document.getElementById("list-assignment");
  if (!ul) return;
  const storageKey = STORAGE.assignments;
  ul.innerHTML = "";

  const raw = loadJSON(storageKey, []);
  const items = raw.map(normalizeAssignment).sort(compareAssignments);

  let lastWeek = null;
  items.forEach((item) => {
    if (item.week !== lastWeek) {
      lastWeek = item.week;
      const wh = document.createElement("li");
      wh.className = "week-heading";
      wh.textContent = assignmentWeekHeading(item.week);
      ul.appendChild(wh);
    }

    const li = document.createElement("li");
    li.className = "item";
    if (item.done) li.classList.add("item--done");
    li.dataset.id = item.id;

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.className = "item__check";
    cb.title = "标记完成";
    cb.checked = !!item.done;

    const head = document.createElement("div");
    head.className = "item__head";

    const h = document.createElement("h3");
    h.className = "item__title item__editable";
    h.textContent = item.title;
    bindEditableTitle(h, storageKey, item, renderAllLists);
    head.appendChild(h);

    appendAssignmentKindColumn(head, item, storageKey);

    cb.addEventListener("change", () => {
      patchListItem(storageKey, item.id, { done: cb.checked });
      renderAllLists();
    });

    li.appendChild(cb);
    li.appendChild(head);
    if (item.content) {
      const p = document.createElement("p");
      p.className = "item__content item__editable";
      p.textContent = item.content;
      bindEditableContent(p, storageKey, item, renderAllLists, { allowEmpty: true });
      li.appendChild(p);
    }

    const metaText = formatAssignmentDueMeta(item.dueDate, item.dueTime);
    const m = document.createElement("p");
    m.className = "item__meta item__editable";
    m.textContent = metaText || "（双击设置截止日）";
    if (!metaText) m.classList.add("item__meta--placeholder");
    bindEditableAssignmentMeta(m, storageKey, item, renderAllLists);
    li.appendChild(m);

    appendItemDeleteBtn(li, storageKey, item.id);
    ul.appendChild(li);
  });
}

function renderAllLists() {
  renderAssignmentList();
}

function bindAssignmentForm() {
  const form = document.getElementById("form-assignment");
  if (!form) return;
  const timeCb = form.querySelector(".assign-time-cb");
  const dueTimeInput = form.querySelector(".assign-due-time");
  const weightRow = document.getElementById("assign-weight-row");
  const weightInput = form.querySelector('[name="weight_pct"]');
  if (!timeCb || !dueTimeInput) return;

  function syncAssignWeightRow() {
    const checked = form.querySelector('input[name="kind"]:checked');
    const v = checked ? checked.value : "";
    const show = ASSIGNMENT_KINDS.has(v);
    if (weightRow) weightRow.classList.toggle("is-hidden", !show);
    if (!show && weightInput) weightInput.value = "";
  }

  form.querySelectorAll('input[name="kind"]').forEach((r) => {
    r.addEventListener("change", syncAssignWeightRow);
  });
  syncAssignWeightRow();

  timeCb.addEventListener("change", () => {
    if (timeCb.checked) {
      dueTimeInput.classList.add("show");
    } else {
      dueTimeInput.classList.remove("show");
      dueTimeInput.value = "";
    }
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const title = String(fd.get("title") || "").trim();
    if (!title) return;

    const dueDate = String(fd.get("due_date") || "").trim();
    const weekField = fd.get("week");
    const week = resolveAssignmentWeek(weekField, dueDate);

    const content = String(fd.get("content") || "").trim();
    let kind = String(fd.get("kind") || "");
    if (!ASSIGNMENT_KINDS.has(kind)) kind = "";

    let dueTime = "";
    if (dueDate && timeCb.checked) {
      dueTime = String(fd.get("due_time") || "").trim();
    }

    let weightPct = null;
    if (ASSIGNMENT_KINDS.has(kind)) {
      weightPct = normalizeWeightPct(fd.get("weight_pct"));
    }

    const clean = { id: uid(), title, week };
    if (content) clean.content = content;
    if (kind) clean.kind = kind;
    if (dueDate) clean.dueDate = dueDate;
    if (dueTime) clean.dueTime = dueTime;
    if (weightPct != null) clean.weightPct = weightPct;

    const list = loadJSON(STORAGE.assignments, []);
    list.push(clean);
    saveJSON(STORAGE.assignments, list);
    form.reset();
    timeCb.checked = false;
    dueTimeInput.classList.remove("show");
    syncAssignWeightRow();
    form.classList.remove("visible");
    const btn = document.querySelector('.btn-add[data-target="form-assignment"]');
    if (btn) btn.classList.remove("open");
    renderAllLists();
  });
}

/* ---------- week input ---------- */

function syncWeekRowVisibility() {
  const row = document.getElementById("week-set-row");
  const editBtn = document.getElementById("week-edit");
  const hasAnchor = loadJSON(STORAGE.weekAnchor, null) !== null;
  if (hasAnchor) {
    row.classList.add("is-hidden");
    editBtn.classList.remove("is-hidden");
  } else {
    row.classList.remove("is-hidden");
    editBtn.classList.add("is-hidden");
  }
}

function initWeekInput() {
  const input = document.getElementById("week-input");
  const anchor = loadJSON(STORAGE.weekAnchor, null);
  if (anchor) {
    input.value = getCurrentWeek();
  }

  syncWeekRowVisibility();

  document.getElementById("week-save").addEventListener("click", () => {
    const v = parseInt(input.value, 10);
    if (Number.isNaN(v) || v < 0) return;
    const monday = getMondayOfWeek(new Date());
    saveJSON(STORAGE.weekAnchor, {
      baseWeek: v,
      baseMonday: monday.toISOString(),
    });
    syncWeekRowVisibility();
    tickClock();
    renderAllLists();
  });

  document.getElementById("week-edit").addEventListener("click", () => {
    const row = document.getElementById("week-set-row");
    row.classList.remove("is-hidden");
    const wk = getCurrentWeek();
    if (wk !== null) input.value = wk;
    input.focus();
  });
}

/* ---------- boot ---------- */

function boot() {
  initWeekInput();
  bindFormToggles();
  bindAssignmentForm();
  renderAllLists();
  tickClock();
  setInterval(tickClock, 1000);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) tickClock();
  });
}

document.addEventListener("DOMContentLoaded", boot);
