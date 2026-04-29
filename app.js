const STORAGE = {
  weekAnchor: "eqtime_week_anchor",
  assignments: "eqtime_assignments",
  courses: "eqtime_courses",
  exams: "eqtime_exams",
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

function parseStorageValue(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function serializeStorageValue(value) {
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

function snapshotLocalStorage() {
  const snapshot = {};
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key) continue;
    const raw = localStorage.getItem(key);
    if (raw == null) continue;
    snapshot[key] = parseStorageValue(raw);
  }
  return snapshot;
}

function restoreLocalStorageFromObject(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("导入内容必须是 JSON 对象");
  }
  localStorage.clear();
  Object.keys(data).forEach((key) => {
    localStorage.setItem(key, serializeStorageValue(data[key]));
  });
}

let dataDialogsBound = false;

async function showBackupDialog(text) {
  const dialog = document.getElementById("backup-dialog");
  const form = document.getElementById("backup-dialog-form");
  const input = document.getElementById("backup-dialog-input");
  const cancelBtn = document.getElementById("backup-dialog-cancel");
  if (!dialog || !form || !input || !cancelBtn) return;

  input.value = text;
  dialog.showModal();
  input.focus();
  input.select();

  await new Promise((resolve) => {
    const cleanup = () => {
      dialog.removeEventListener("close", onClose);
      form.removeEventListener("submit", onSubmit);
      cancelBtn.removeEventListener("click", onCancel);
      resolve();
    };

    const onClose = () => cleanup();

    const onSubmit = async (ev) => {
      ev.preventDefault();
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        input.focus();
        input.select();
        return;
      }
      dialog.close("copied");
    };

    const onCancel = () => {
      dialog.close("cancel");
    };

    dialog.addEventListener("close", onClose);
    form.addEventListener("submit", onSubmit);
    cancelBtn.addEventListener("click", onCancel);
  });
}

async function showImportDialog() {
  const dialog = document.getElementById("import-dialog");
  const form = document.getElementById("import-dialog-form");
  const input = document.getElementById("import-dialog-input");
  const cancelBtn = document.getElementById("import-dialog-cancel");
  if (!dialog || !form || !input || !cancelBtn) return;

  input.value = "";
  dialog.showModal();
  input.focus();
  input.select();

  await new Promise((resolve) => {
    const cleanup = () => {
      dialog.removeEventListener("close", onClose);
      form.removeEventListener("submit", onSubmit);
      cancelBtn.removeEventListener("click", onCancel);
      resolve();
    };

    const onClose = () => cleanup();

    const onSubmit = (ev) => {
      ev.preventDefault();
      const raw = String(input.value || "").trim();
      if (!raw) return;
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        input.focus();
        input.select();
        return;
      }
      try {
        restoreLocalStorageFromObject(parsed);
      } catch {
        input.focus();
        input.select();
        return;
      }
      dialog.close("imported");
      syncWeekRowVisibility();
      tickClock();
      renderAllLists();
    };

    const onCancel = () => {
      dialog.close("cancel");
    };

    dialog.addEventListener("close", onClose);
    form.addEventListener("submit", onSubmit);
    cancelBtn.addEventListener("click", onCancel);
  });
}

function bindDataMenu() {
  if (dataDialogsBound) return;

  const menuBtn = document.getElementById("data-menu-btn");
  const menu = document.getElementById("data-menu");
  const backupItem = document.getElementById("data-backup");
  const importItem = document.getElementById("data-import");
  if (!menuBtn || !menu || !backupItem || !importItem) return;

  const openMenu = () => {
    menu.classList.add("is-open");
    menuBtn.setAttribute("aria-expanded", "true");
  };

  const closeMenu = () => {
    menu.classList.remove("is-open");
    menuBtn.setAttribute("aria-expanded", "false");
  };

  menuBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    if (menu.classList.contains("is-open")) closeMenu();
    else openMenu();
  });

  document.addEventListener("click", (ev) => {
    if (!menu.contains(ev.target) && ev.target !== menuBtn) closeMenu();
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") closeMenu();
  });

  backupItem.addEventListener("click", async () => {
    closeMenu();
    const text = JSON.stringify(snapshotLocalStorage());
    await showBackupDialog(text);
  });

  importItem.addEventListener("click", async () => {
    closeMenu();
    await showImportDialog();
  });

  dataDialogsBound = true;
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

/** 考试列表用：不体现教学周，日期带「年月」 */
function formatExamDueMeta(dueDate, dueTime) {
  if (!dueDate) return "";
  const [y, mo, da] = dueDate.split("-").map(Number);
  const d = new Date(y, mo - 1, da);
  if (Number.isNaN(d.getTime())) return "";
  if (dueTime) {
    const [h, mi] = dueTime.split(":").map(Number);
    d.setHours(h || 0, mi || 0, 0, 0);
  }
  const wd = WEEKDAYS[d.getDay()];
  return dueTime
    ? `${y}年${mo}月${da}日 ${dueTime} 星期${wd}`
    : `${y}年${mo}月${da}日 星期${wd}`;
}

function examMonthKey(dueDateStr) {
  const dueDate = String(dueDateStr || "").trim();
  if (!dueDate) return "";
  const [y, mo] = dueDate.split("-").map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(mo)) return "";
  return `${y}-${pad2(mo)}`;
}

function examMonthLabel(key) {
  if (!key) return "未指定日期的考试";
  const [ys, ms] = key.split("-");
  const y = parseInt(ys, 10);
  const m = parseInt(ms, 10);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return "未指定日期的考试";
  return `${y}年${m}月`;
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

function normalizeCredits(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = typeof raw === "number" ? raw : parseFloat(String(raw).trim());
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 10) / 10;
}

function formatCreditsDisplay(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return "";
  const r = Math.round(x * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** 作业与考试列表中的类型（不含 EXAM，考试在单独区域） */
const ASSIGNMENT_KINDS = new Set(["quiz", "assignment", "lab"]);

function loadCoursesRaw() {
  return loadJSON(STORAGE.courses, []);
}

function getCourses() {
  return loadCoursesRaw()
    .map((c) => ({
      id: String(c.id || "").trim(),
      name: String(c.name || "").trim(),
      credits: normalizeCredits(c.credits),
    }))
    .filter((c) => c.name && c.id);
}

function migrateCoursesIds() {
  const list = loadCoursesRaw();
  let changed = false;
  const next = list.map((c) => {
    if (!c.id) {
      changed = true;
      return { ...c, id: uid() };
    }
    return c;
  });
  if (changed) saveCoursesList(next);
}

function saveCoursesList(list) {
  saveJSON(STORAGE.courses, list);
}

function patchCourse(id, patch) {
  const list = loadCoursesRaw();
  const idx = list.findIndex((x) => x.id === id);
  if (idx === -1) return false;
  const next = { ...list[idx], ...patch };
  if ("credits" in patch) {
    next.credits = patch.credits == null || patch.credits === "" ? undefined : normalizeCredits(patch.credits);
  }
  if ("name" in patch && patch.name != null) next.name = String(patch.name).trim();
  list[idx] = next;
  saveCoursesList(list);
  return true;
}

function removeCourse(id) {
  const list = loadCoursesRaw().filter((x) => x.id !== id);
  saveCoursesList(list);
  const assigns = loadJSON(STORAGE.assignments, []);
  let changed = false;
  assigns.forEach((a) => {
    if (a.courseId === id) {
      delete a.courseId;
      changed = true;
    }
  });
  if (changed) saveJSON(STORAGE.assignments, assigns);
  const exams = loadJSON(STORAGE.exams, []);
  let exChanged = false;
  exams.forEach((a) => {
    if (a.courseId === id) {
      delete a.courseId;
      exChanged = true;
    }
  });
  if (exChanged) saveJSON(STORAGE.exams, exams);
  renderAllLists();
}

function resolveDisplayCredits(item, coursesList) {
  if (item.courseId) {
    const c = coursesList.find((x) => x.id === item.courseId);
    if (c) {
      if (c.credits != null) return c.credits;
      return null;
    }
  }
  return item.credits != null ? item.credits : null;
}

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

  const weightPct = normalizeWeightPct(item.weightPct);
  const courseId = item.courseId ? String(item.courseId).trim() : "";
  const credits = normalizeCredits(item.credits);

  return {
    id: item.id,
    title: item.title || "",
    content: item.content || "",
    kind,
    week,
    dueDate,
    dueTime,
    weightPct,
    courseId: courseId || null,
    credits,
    done: !!item.done,
  };
}

function normalizeExam(item) {
  let dueDate = item.dueDate ? String(item.dueDate).trim() || null : null;
  let dueTime = item.dueTime ? String(item.dueTime).trim() || null : null;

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

  const weightPct = normalizeWeightPct(item.weightPct);
  const courseId = item.courseId ? String(item.courseId).trim() : "";
  const credits = normalizeCredits(item.credits);

  return {
    id: item.id,
    title: item.title || "",
    content: item.content || "",
    dueDate,
    dueTime,
    weightPct,
    courseId: courseId || null,
    credits,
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

function compareExams(a, b) {
  const ka = examMonthKey(a.dueDate) || "\uffff";
  const kb = examMonthKey(b.dueDate) || "\uffff";
  if (ka !== kb) return ka.localeCompare(kb);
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
      const patch = { title: v };
      if (item.courseId) {
        const coursesList = getCourses();
        const prevCred = resolveDisplayCredits(item, coursesList);
        patch.courseId = undefined;
        if (prevCred != null) patch.credits = prevCred;
      }
      patchListItem(storageKey, item.id, patch);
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

function appendAssignmentWeightSpan(col, item, storageKey, kindOverride) {
  const k = kindOverride != null ? kindOverride : item.kind;
  const hasW = item.weightPct != null;
  const wEl = document.createElement("span");
  let cls = "item__tag-weight item__editable";
  if (!hasW) cls += " item__tag-weight--empty";
  else if (k === "quiz") cls += " item__tag-weight--quiz";
  else if (k === "exam") cls += " item__tag-weight--exam";
  else if (k === "assignment") cls += " item__tag-weight--assignment";
  else if (k === "lab") cls += " item__tag-weight--lab";
  else cls += " item__tag-weight--plain";
  wEl.className = cls;
  wEl.textContent = hasW ? `${formatWeightPctDisplay(item.weightPct)}%` : "占比";
  bindEditableWeight(wEl, storageKey, item, renderAllLists);
  col.appendChild(wEl);
}

function appendKindTagEditable(col, item, storageKey) {
  const k = item.kind;
  const tag = document.createElement("span");
  if (!k || !ASSIGNMENT_KINDS.has(k)) {
    tag.className = "item__tag item__tag--none item__editable";
    tag.textContent = "无";
  } else if (k === "quiz") {
    tag.className = "item__tag item__tag--quiz item__editable";
    tag.textContent = "QUIZ";
  } else if (k === "assignment") {
    tag.className = "item__tag item__tag--assignment item__editable";
    tag.textContent = "assignment";
  } else {
    tag.className = "item__tag item__tag--lab item__editable";
    tag.textContent = "lab";
  }
  tag.title = "双击修改类型";
  tag.addEventListener("dblclick", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const sel = document.createElement("select");
    sel.className = "item__kind-select";
    const opts = [
      ["", "无"],
      ["quiz", "QUIZ"],
      ["assignment", "assignment"],
      ["lab", "lab"],
    ];
    opts.forEach(([val, label]) => {
      const o = document.createElement("option");
      o.value = val;
      o.textContent = label;
      sel.appendChild(o);
    });
    const cur = item.kind && ASSIGNMENT_KINDS.has(item.kind) ? item.kind : "";
    sel.value = cur;
    tag.replaceWith(sel);
    sel.focus();
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      if (save) {
        const v = sel.value;
        const kind = ASSIGNMENT_KINDS.has(v) ? v : "";
        patchListItem(storageKey, item.id, { kind: kind || undefined });
      }
      renderAllLists();
    };
    sel.addEventListener("change", () => finish(true));
    sel.addEventListener("blur", () => finish(true));
    sel.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        finish(false);
      }
    });
  });
  col.appendChild(tag);
}

function appendAssignmentCreditsLine(col, item, storageKey, coursesList) {
  const cred = resolveDisplayCredits(item, coursesList);
  if (cred == null) return;
  const span = document.createElement("span");
  span.className = "item__credits";
  span.textContent = formatCreditsDisplay(cred);
  if (!item.courseId) {
    span.classList.add("item__editable");
    span.title = "双击修改学分";
    span.addEventListener("dblclick", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const input = document.createElement("input");
      input.type = "number";
      input.min = "0";
      input.max = "99";
      input.step = "0.5";
      input.className = "item__inline-input item__credits-inline";
      input.value = String(cred);
      span.replaceWith(input);
      input.focus();
      input.select();
      const commit = () => {
        const c = normalizeCredits(input.value);
        patchListItem(storageKey, item.id, { credits: c != null ? c : undefined });
        renderAllLists();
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
          renderAllLists();
        }
      });
    });
  }
  col.appendChild(span);
}

function appendAssignmentKindColumn(head, item, storageKey, coursesList) {
  const col = document.createElement("div");
  col.className = "item__tag-col";
  appendAssignmentCreditsLine(col, item, storageKey, coursesList);
  const row = document.createElement("div");
  row.className = "item__tag-row";
  appendKindTagEditable(row, item, storageKey);
  appendAssignmentWeightSpan(row, item, storageKey);
  col.appendChild(row);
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

function isCoarsePointer() {
  return typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
}

function formatMetaDateCN(iso) {
  const [y, mo, da] = String(iso || "").split("-").map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(da)) return iso || "";
  return `${y}年${mo}月${da}日`;
}

/**
 * 桌面端：失焦到编辑器外则保存。
 * 手机：分两步——① 只选日期，点「完成」进入时间；② 选时间或点「无时间」，再点「完成」才保存。
 */
function mountDateTimeMetaEditor(el, storageKey, item, afterSave, buildPatch) {
  el.addEventListener("dblclick", (e) => {
    e.preventDefault();
    const wrap = document.createElement("div");
    wrap.className = "item__meta-edit";
    wrap.tabIndex = -1;
    const dateIn = document.createElement("input");
    dateIn.type = "date";
    dateIn.className = "item__meta-edit__input item__meta-edit__input--date";
    dateIn.value = item.dueDate || "";
    const timeIn = document.createElement("input");
    timeIn.type = "time";
    timeIn.className = "item__meta-edit__input item__meta-edit__input--time";
    timeIn.value = item.dueTime || "";

    let cancelled = false;
    let committed = false;

    const commitFinal = (d, tStr) => {
      if (cancelled || committed) return;
      committed = true;
      const dTrim = String(d || "").trim();
      const tTrim = String(tStr || "").trim();
      const patch = buildPatch(dTrim, tTrim || null);
      patchListItem(storageKey, item.id, patch);
      afterSave();
    };

    const cancelEdit = () => {
      if (committed) return;
      cancelled = true;
      afterSave();
    };

    const coarse = isCoarsePointer();

    if (!coarse) {
      const row = document.createElement("div");
      row.className = "item__meta-edit__row";
      row.appendChild(dateIn);
      row.appendChild(timeIn);
      wrap.appendChild(row);
      el.replaceWith(wrap);

      const commit = () => {
        commitFinal(dateIn.value, timeIn.value);
      };

      wrap.addEventListener("focusout", (ev) => {
        if (cancelled || committed) return;
        if (wrap.contains(ev.relatedTarget)) return;
        commit();
      });

      wrap.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") {
          ev.preventDefault();
          cancelEdit();
          return;
        }
        if (ev.key === "Enter" && (ev.target === dateIn || ev.target === timeIn)) {
          ev.preventDefault();
          (ev.target).blur();
        }
      });

      dateIn.focus();
      return;
    }

    /* —— 触摸：两步向导 —— */
    let step = 1;
    let dateValue = "";
    /** 第二步：用户点了「无时间」则为 true；选了时间则为 false，并用 lastPickedTime 兜底（避免 iOS 点「完成」时 input 已失焦被读成空） */
    let explicitNoTime = false;
    let lastPickedTime = "";

    const step1 = document.createElement("div");
    step1.className = "item__meta-edit__step";
    step1.appendChild(dateIn);

    const step2 = document.createElement("div");
    step2.className = "item__meta-edit__step is-hidden";
    const dateSummary = document.createElement("p");
    dateSummary.className = "item__meta-edit__summary";
    step2.appendChild(dateSummary);
    step2.appendChild(timeIn);

    const hint = document.createElement("p");
    hint.className = "item__meta-edit__hint";

    const actions = document.createElement("div");
    actions.className = "item__meta-edit__actions";
    const btnCancel = document.createElement("button");
    btnCancel.type = "button";
    btnCancel.className = "btn btn--ghost item__meta-edit__btn";
    btnCancel.textContent = "取消";
    const btnBack = document.createElement("button");
    btnBack.type = "button";
    btnBack.className = "btn btn--ghost item__meta-edit__btn";
    btnBack.textContent = "上一步";
    const btnNoTime = document.createElement("button");
    btnNoTime.type = "button";
    btnNoTime.className = "btn btn--ghost item__meta-edit__btn";
    btnNoTime.textContent = "无时间";
    const btnStep1Done = document.createElement("button");
    btnStep1Done.type = "button";
    btnStep1Done.className = "btn btn--primary item__meta-edit__btn";
    btnStep1Done.textContent = "完成";
    const btnStep2Done = document.createElement("button");
    btnStep2Done.type = "button";
    btnStep2Done.className = "btn btn--primary item__meta-edit__btn";
    btnStep2Done.textContent = "完成";

    actions.appendChild(btnCancel);
    actions.appendChild(btnBack);
    actions.appendChild(btnNoTime);
    actions.appendChild(btnStep1Done);
    actions.appendChild(btnStep2Done);

    wrap.appendChild(step1);
    wrap.appendChild(step2);
    wrap.appendChild(hint);
    wrap.appendChild(actions);
    el.replaceWith(wrap);

    function syncStepUI() {
      if (step === 1) {
        hint.textContent = "第 1 步：选好日期后点「完成」，进入时间。";
        step1.classList.remove("is-hidden");
        step2.classList.add("is-hidden");
        btnBack.classList.add("is-hidden");
        btnNoTime.classList.add("is-hidden");
        btnStep2Done.classList.add("is-hidden");
        btnStep1Done.classList.remove("is-hidden");
      } else {
        hint.textContent =
          "第 2 步：已选具体时间则点「完成」保存；不要时间请点「无时间」后再点「完成」。";
        dateSummary.textContent = `日期：${formatMetaDateCN(dateValue)}`;
        step1.classList.add("is-hidden");
        step2.classList.remove("is-hidden");
        btnBack.classList.remove("is-hidden");
        btnNoTime.classList.remove("is-hidden");
        btnStep2Done.classList.remove("is-hidden");
        btnStep1Done.classList.add("is-hidden");
      }
    }

    btnCancel.addEventListener("click", (ev) => {
      ev.preventDefault();
      cancelEdit();
    });

    btnBack.addEventListener("click", (ev) => {
      ev.preventDefault();
      step = 1;
      syncStepUI();
    });

    btnStep1Done.addEventListener("click", (ev) => {
      ev.preventDefault();
      dateValue = String(dateIn.value || "").trim();
      if (!dateValue) {
        commitFinal("", null);
        return;
      }
      step = 2;
      explicitNoTime = false;
      lastPickedTime = String(timeIn.value || "").trim();
      btnNoTime.classList.remove("item__meta-edit__opt--active");
      syncStepUI();
      setTimeout(() => {
        try {
          timeIn.focus();
        } catch {
          /* ignore */
        }
      }, 250);
    });

    btnNoTime.addEventListener("click", (ev) => {
      ev.preventDefault();
      explicitNoTime = true;
      lastPickedTime = "";
      timeIn.value = "";
      btnNoTime.classList.add("item__meta-edit__opt--active");
      hint.textContent = "已选择「无时间」，请再点「完成」保存。";
    });

    function commitStep2Time() {
      let tOut;
      if (explicitNoTime) {
        tOut = "";
      } else {
        tOut = String(timeIn.value || "").trim() || lastPickedTime;
      }
      commitFinal(dateValue, tOut);
    }

    btnStep2Done.addEventListener("click", (ev) => {
      ev.preventDefault();
      /* 再等两帧，让部分移动浏览器先把 time 控件的值写回 input */
      requestAnimationFrame(() => {
        requestAnimationFrame(commitStep2Time);
      });
    });

    function onTimeFieldChanged() {
      if (step !== 2 || cancelled || committed) return;
      explicitNoTime = false;
      lastPickedTime = String(timeIn.value || "").trim();
      btnNoTime.classList.remove("item__meta-edit__opt--active");
      hint.textContent =
        "第 2 步：已选具体时间则点「完成」保存；不要时间请点「无时间」后再点「完成」。";
    }

    timeIn.addEventListener("input", onTimeFieldChanged);
    timeIn.addEventListener("change", onTimeFieldChanged);

    wrap.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        cancelEdit();
        return;
      }
      if (ev.key === "Enter") {
        if (ev.target === dateIn && step === 1) {
          ev.preventDefault();
          btnStep1Done.click();
        } else if (ev.target === timeIn && step === 2) {
          ev.preventDefault();
          btnStep2Done.click();
        }
      }
    });

    syncStepUI();
    dateIn.focus();
  });
}

function bindEditableAssignmentMeta(el, storageKey, item, afterSave) {
  el.title = "双击修改日期与时间（电脑：点空白保存；手机：日期完成→时间完成）";
  mountDateTimeMetaEditor(el, storageKey, item, afterSave, (d, t) => {
    const patch = {};
    if (d) {
      patch.dueDate = d;
      patch.dueTime = t || null;
      patch.week = resolveAssignmentWeek(null, d);
    } else {
      patch.dueDate = null;
      patch.dueTime = null;
    }
    return patch;
  });
}

function bindEditableExamMeta(el, storageKey, item, afterSave) {
  el.title = "双击修改日期与时间（电脑：点空白保存；手机：日期完成→时间完成）";
  mountDateTimeMetaEditor(el, storageKey, item, afterSave, (d, t) => {
    const patch = {};
    if (d) {
      patch.dueDate = d;
      patch.dueTime = t || null;
    } else {
      patch.dueDate = null;
      patch.dueTime = null;
    }
    return patch;
  });
}

function appendExamKindColumn(head, item, storageKey, coursesList) {
  const col = document.createElement("div");
  col.className = "item__tag-col";
  appendAssignmentCreditsLine(col, item, storageKey, coursesList);
  const row = document.createElement("div");
  row.className = "item__tag-row";
  const tag = document.createElement("span");
  tag.className = "item__tag item__tag--exam";
  tag.textContent = "EXAM";
  row.appendChild(tag);
  appendAssignmentWeightSpan(row, item, storageKey, "exam");
  col.appendChild(row);
  head.appendChild(col);
}

function renderAssignmentList() {
  const ul = document.getElementById("list-assignment");
  if (!ul) return;
  const storageKey = STORAGE.assignments;
  ul.innerHTML = "";

  const coursesList = getCourses();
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

    appendAssignmentKindColumn(head, item, storageKey, coursesList);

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

function renderExamList() {
  const ul = document.getElementById("list-exam");
  if (!ul) return;
  const storageKey = STORAGE.exams;
  ul.innerHTML = "";

  const coursesList = getCourses();
  const raw = loadJSON(storageKey, []);
  const items = raw.map(normalizeExam).sort(compareExams);

  let lastMonthKey = null;
  items.forEach((item) => {
    const mk = examMonthKey(item.dueDate);
    const headingKey = mk || "__none__";
    if (headingKey !== lastMonthKey) {
      lastMonthKey = headingKey;
      const mh = document.createElement("li");
      mh.className = "month-heading";
      mh.textContent = examMonthLabel(mk);
      ul.appendChild(mh);
    }

    const li = document.createElement("li");
    li.className = "item item--exam";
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

    appendExamKindColumn(head, item, storageKey, coursesList);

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

    const metaText = formatExamDueMeta(item.dueDate, item.dueTime);
    const m = document.createElement("p");
    m.className = "item__meta item__meta--exam item__editable";
    m.textContent = metaText || "（双击设置考试日期）";
    if (!metaText) m.classList.add("item__meta--placeholder");
    bindEditableExamMeta(m, storageKey, item, renderAllLists);
    li.appendChild(m);

    appendItemDeleteBtn(li, storageKey, item.id);
    ul.appendChild(li);
  });
}

function populateAssignCourseSelect() {
  const sel = document.getElementById("assign-course");
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML = "";
  const opt0 = document.createElement("option");
  opt0.value = "";
  opt0.textContent = "自定义名称…";
  sel.appendChild(opt0);
  getCourses().forEach((c) => {
    const o = document.createElement("option");
    o.value = c.id;
    o.textContent = c.name;
    sel.appendChild(o);
  });
  if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
  else sel.value = "";
  syncAssignCourseFormUI();
}

function syncAssignCourseFormUI() {
  const sel = document.getElementById("assign-course");
  const customBlock = document.getElementById("assign-custom-block");
  const courseLabel = document.getElementById("assign-course-label");
  const titleInput = document.getElementById("assign-title-custom");
  if (!sel || !customBlock || !courseLabel || !titleInput) return;
  if (sel.value) {
    const c = getCourses().find((x) => x.id === sel.value);
    customBlock.classList.add("is-hidden");
    titleInput.removeAttribute("required");
    courseLabel.classList.remove("is-hidden");
    courseLabel.textContent = c ? `当前课程：${c.name}` : "";
  } else {
    customBlock.classList.remove("is-hidden");
    titleInput.setAttribute("required", "required");
    courseLabel.classList.add("is-hidden");
    courseLabel.textContent = "";
  }
}

function populateExamCourseSelect() {
  const sel = document.getElementById("exam-course");
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML = "";
  const opt0 = document.createElement("option");
  opt0.value = "";
  opt0.textContent = "自定义考试名称…";
  sel.appendChild(opt0);
  getCourses().forEach((c) => {
    const o = document.createElement("option");
    o.value = c.id;
    o.textContent = c.name;
    sel.appendChild(o);
  });
  if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
  else sel.value = "";
  syncExamCourseFormUI();
}

function syncExamCourseFormUI() {
  const sel = document.getElementById("exam-course");
  const customBlock = document.getElementById("exam-custom-block");
  const courseLabel = document.getElementById("exam-course-label");
  const titleInput = document.getElementById("exam-title-custom");
  if (!sel || !customBlock || !courseLabel || !titleInput) return;
  if (sel.value) {
    const c = getCourses().find((x) => x.id === sel.value);
    customBlock.classList.add("is-hidden");
    titleInput.removeAttribute("required");
    courseLabel.classList.remove("is-hidden");
    courseLabel.textContent = c ? `当前课程：${c.name}` : "";
  } else {
    customBlock.classList.remove("is-hidden");
    titleInput.setAttribute("required", "required");
    courseLabel.classList.add("is-hidden");
    courseLabel.textContent = "";
  }
}

function bindEditableCourseName(el, courseId, afterSave) {
  el.title = "双击修改课程名";
  el.addEventListener("dblclick", (e) => {
    e.stopPropagation();
    const input = document.createElement("input");
    input.type = "text";
    input.className = "course-list__input course-list__input--name";
    input.value = el.textContent;
    el.replaceWith(input);
    input.focus();
    input.select();
    const commit = () => {
      const v = String(input.value || "").trim();
      if (!v) {
        afterSave();
        return;
      }
      patchCourse(courseId, { name: v });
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

function bindEditableCourseCredits(el, courseId, creditsVal, afterSave) {
  el.title = "双击修改学分";
  el.addEventListener("dblclick", (e) => {
    e.stopPropagation();
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    input.max = "99";
    input.step = "0.5";
    input.className = "course-list__input course-list__input--credits";
    input.value = creditsVal != null ? String(creditsVal) : "";
    el.replaceWith(input);
    input.focus();
    input.select();
    const commit = () => {
      const c = normalizeCredits(input.value);
      patchCourse(courseId, { credits: c });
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

function renderCourseList() {
  const ul = document.getElementById("list-courses");
  if (!ul) return;
  ul.innerHTML = "";
  const courses = getCourses();
  courses.forEach((course) => {
    const li = document.createElement("li");
    li.className = "course-list__item";
    li.dataset.id = course.id;

    const nameEl = document.createElement("span");
    nameEl.className = "course-list__name";
    nameEl.textContent = course.name;
    bindEditableCourseName(nameEl, course.id, renderAllLists);

    const credEl = document.createElement("span");
    credEl.className = "course-list__credits";
    credEl.textContent = course.credits != null ? `${formatCreditsDisplay(course.credits)} 学分` : "—";
    bindEditableCourseCredits(credEl, course.id, course.credits, renderAllLists);

    const del = document.createElement("button");
    del.type = "button";
    del.className = "course-list__delete";
    del.setAttribute("aria-label", "删除课程");
    del.title = "删除";
    del.textContent = "×";
    del.addEventListener("click", (e) => {
      e.stopPropagation();
      removeCourse(course.id);
    });

    li.appendChild(nameEl);
    li.appendChild(credEl);
    li.appendChild(del);
    ul.appendChild(li);
  });
}

function bindCourseForm() {
  const form = document.getElementById("form-course");
  if (!form) return;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const name = String(fd.get("name") || "").trim();
    if (!name) return;
    const credits = normalizeCredits(fd.get("credits"));
    const list = loadCoursesRaw();
    const row = { id: uid(), name };
    if (credits != null) row.credits = credits;
    list.push(row);
    saveCoursesList(list);
    form.reset();
    form.classList.remove("visible");
    const btn = document.querySelector('.btn-add[data-target="form-course"]');
    if (btn) btn.classList.remove("open");
    renderAllLists();
  });
}

function renderAllLists() {
  renderCourseList();
  populateAssignCourseSelect();
  populateExamCourseSelect();
  renderAssignmentList();
  renderExamList();
}

function bindAssignmentForm() {
  const form = document.getElementById("form-assignment");
  if (!form) return;
  const timeCb = form.querySelector(".assign-time-cb");
  const dueTimeInput = form.querySelector(".assign-due-time");
  if (!timeCb || !dueTimeInput) return;

  const assignCourse = document.getElementById("assign-course");
  if (assignCourse) assignCourse.addEventListener("change", syncAssignCourseFormUI);
  syncAssignCourseFormUI();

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
    const courseId = String(fd.get("course_id") || "").trim();

    let title = "";
    const clean = { id: uid() };

    if (courseId) {
      const course = getCourses().find((c) => c.id === courseId);
      if (!course) return;
      title = course.name;
      clean.title = title;
      clean.courseId = courseId;
    } else {
      title = String(fd.get("title_custom") || "").trim();
      if (!title) return;
      clean.title = title;
      const cc = normalizeCredits(fd.get("custom_credits"));
      if (cc != null) clean.credits = cc;
    }

    const dueDate = String(fd.get("due_date") || "").trim();
    const weekField = fd.get("week");
    clean.week = resolveAssignmentWeek(weekField, dueDate);

    const content = String(fd.get("content") || "").trim();
    let kind = String(fd.get("kind") || "");
    if (!ASSIGNMENT_KINDS.has(kind)) kind = "";

    let dueTime = "";
    if (dueDate && timeCb.checked) {
      dueTime = String(fd.get("due_time") || "").trim();
    }

    const weightPct = normalizeWeightPct(fd.get("weight_pct"));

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
    form.classList.remove("visible");
    const btn = document.querySelector('.btn-add[data-target="form-assignment"]');
    if (btn) btn.classList.remove("open");
    renderAllLists();
  });
}

function bindExamForm() {
  const form = document.getElementById("form-exam");
  if (!form) return;
  const timeCb = form.querySelector(".exam-time-cb");
  const dueTimeInput = form.querySelector(".exam-due-time");
  if (!timeCb || !dueTimeInput) return;

  const examCourse = document.getElementById("exam-course");
  if (examCourse) examCourse.addEventListener("change", syncExamCourseFormUI);
  syncExamCourseFormUI();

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
    const courseId = String(fd.get("course_id") || "").trim();

    const clean = { id: uid() };

    if (courseId) {
      const course = getCourses().find((c) => c.id === courseId);
      if (!course) return;
      clean.title = course.name;
      clean.courseId = courseId;
    } else {
      const title = String(fd.get("title_custom") || "").trim();
      if (!title) return;
      clean.title = title;
      const cc = normalizeCredits(fd.get("custom_credits"));
      if (cc != null) clean.credits = cc;
    }

    const dueDate = String(fd.get("due_date") || "").trim();
    const content = String(fd.get("content") || "").trim();
    let dueTime = "";
    if (dueDate && timeCb.checked) {
      dueTime = String(fd.get("due_time") || "").trim();
    }
    const weightPct = normalizeWeightPct(fd.get("weight_pct"));

    if (content) clean.content = content;
    if (dueDate) clean.dueDate = dueDate;
    if (dueTime) clean.dueTime = dueTime;
    if (weightPct != null) clean.weightPct = weightPct;

    const list = loadJSON(STORAGE.exams, []);
    list.push(clean);
    saveJSON(STORAGE.exams, list);
    form.reset();
    timeCb.checked = false;
    dueTimeInput.classList.remove("show");
    form.classList.remove("visible");
    const btn = document.querySelector('.btn-add[data-target="form-exam"]');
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
  migrateCoursesIds();
  bindDataMenu();
  initWeekInput();
  bindFormToggles();
  bindCourseForm();
  bindAssignmentForm();
  bindExamForm();
  renderAllLists();
  tickClock();
  setInterval(tickClock, 1000);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) tickClock();
  });
}

document.addEventListener("DOMContentLoaded", boot);
