const STORAGE_KEY = "pm-schedule-system-v1";
const TOKEN_KEY = "pm-schedule-admin-token";
const ADMIN_RESET_CODE = "ljd8255502";

const weekdayNames = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

const defaultState = {
  admin: null,
  meetings: [
    {
      id: "iteration",
      kind: "迭代会",
      title: "迭代会",
      intervalWeeks: 2,
      weekday: 4,
      anchorDate: "2026-05-28",
      hostIndex: 0,
      people: ["林一", "陈晓", "王明", "赵晴", "刘洋"],
    },
    {
      id: "network",
      kind: "网络站会",
      title: "网络站会",
      intervalWeeks: 2,
      weekday: 4,
      anchorDate: "2026-05-28",
      hostIndex: 1,
      people: ["林一", "陈晓", "王明", "赵晴", "刘洋"],
    },
    {
      id: "product",
      kind: "产品周会",
      title: "产品周会",
      intervalWeeks: 1,
      weekday: 4,
      anchorDate: "2026-05-28",
      hostIndex: 2,
      people: ["林一", "陈晓", "王明", "赵晴", "刘洋"],
    },
  ],
};

let state = structuredClone(defaultState);
let isAdmin = false;
let backendAvailable = false;
let adminToken = readSession(TOKEN_KEY);

const els = {
  adminEntry: document.querySelector("#adminEntry"),
  resetEntry: document.querySelector("#resetEntry"),
  adminStatusDot: document.querySelector("#adminStatusDot"),
  adminStatusText: document.querySelector("#adminStatusText"),
  meetingForm: document.querySelector("#meetingForm"),
  meetingName: document.querySelector("#meetingName"),
  meetingStartDate: document.querySelector("#meetingStartDate"),
  meetingsGrid: document.querySelector("#meetingsGrid"),
  setupDialog: document.querySelector("#setupDialog"),
  setupForm: document.querySelector("#setupForm"),
  setupName: document.querySelector("#setupName"),
  setupPassword: document.querySelector("#setupPassword"),
  loginDialog: document.querySelector("#loginDialog"),
  loginForm: document.querySelector("#loginForm"),
  loginName: document.querySelector("#loginName"),
  loginPassword: document.querySelector("#loginPassword"),
  loginError: document.querySelector("#loginError"),
  closeLogin: document.querySelector("#closeLogin"),
  resetDialog: document.querySelector("#resetDialog"),
  resetForm: document.querySelector("#resetForm"),
  resetCode: document.querySelector("#resetCode"),
  resetError: document.querySelector("#resetError"),
  closeReset: document.querySelector("#closeReset"),
  statPeople: document.querySelector("#statPeople"),
  statMeetings: document.querySelector("#statMeetings"),
  statNextDate: document.querySelector("#statNextDate"),
  meetingTemplate: document.querySelector("#meetingCardTemplate"),
};

init();

async function init() {
  state = await loadState();
  bindEvents();
  render();

  if (!state.admin) {
    els.setupDialog.showModal();
    setTimeout(() => els.setupName.focus(), 0);
  }
}

async function loadState() {
  const localState = loadLocalState();
  const serverState = await loadServerState();
  return serverState || localState;
}

function loadLocalState() {
  const raw = readLocal(STORAGE_KEY);
  if (!raw) return structuredClone(defaultState);

  try {
    const parsed = JSON.parse(raw);
    const fallbackPeople = parsed.people || defaultState.meetings[0].people;
    const savedMeetings = parsed.meetings || [];
    const defaultMeetings = defaultState.meetings.map((meeting) => {
      const savedMeeting = savedMeetings.find((item) => item.id === meeting.id) || {};
      return normalizeLoadedMeeting({
        ...meeting,
        ...savedMeeting,
        people: savedMeeting.people?.length ? savedMeeting.people : [...fallbackPeople],
      });
    });
    const customMeetings = savedMeetings
      .filter((meeting) => !defaultState.meetings.some((item) => item.id === meeting.id))
      .map(normalizeLoadedMeeting);

    return {
      ...structuredClone(defaultState),
      ...parsed,
      meetings: [...defaultMeetings, ...customMeetings],
    };
  } catch {
    return structuredClone(defaultState);
  }
}

function normalizeLoadedMeeting(meeting) {
  const date = meeting.anchorDate || toISO(new Date());
  return {
    id: meeting.id || createId(),
    kind: meeting.kind || meeting.title || "新会议",
    title: meeting.title || meeting.kind || "新会议",
    intervalWeeks: Number(meeting.intervalWeeks) || 1,
    weekday: Number.isInteger(Number(meeting.weekday)) ? Number(meeting.weekday) : parseISO(date).getDay(),
    anchorDate: date,
    hostIndex: Number(meeting.hostIndex) || 0,
    people: meeting.people?.length ? meeting.people : [],
  };
}

function saveState() {
  writeLocal(STORAGE_KEY, JSON.stringify(state));
  if (backendAvailable && adminToken) {
    saveServerState();
  }
}

async function loadServerState() {
  try {
    const admin = await getJson("/api/admin");
    const schedule = await getJson("/api/schedule");
    backendAvailable = true;

    const loadedState = schedule.state ? mergeState(schedule.state) : structuredClone(defaultState);
    loadedState.admin = admin.hasAdmin ? { name: admin.name } : null;
    return loadedState;
  } catch {
    backendAvailable = false;
    return null;
  }
}

async function saveServerState() {
  try {
    await fetch("/api/schedule", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ state: stripStateForServer(state) }),
    }).then(assertOk);
  } catch (error) {
    if (error.status === 401) {
      isAdmin = false;
      adminToken = "";
      removeSession(TOKEN_KEY);
      render();
    }
    console.warn("保存到后端失败，已保留本地副本：", error.message);
  }
}

function mergeState(source) {
  const fallbackPeople = source.people || defaultState.meetings[0].people;
  const savedMeetings = source.meetings || [];
  return {
    ...structuredClone(defaultState),
    ...source,
    meetings: savedMeetings.length
      ? savedMeetings.map((meeting) =>
          normalizeLoadedMeeting({
            ...meeting,
            people: meeting.people?.length ? meeting.people : [...fallbackPeople],
          }),
        )
      : structuredClone(defaultState.meetings),
  };
}

function bindEvents() {
  els.setupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await setupAdmin();
  });

  els.adminEntry.addEventListener("click", () => {
    if (!state.admin) {
      els.setupDialog.showModal();
      return;
    }

    if (isAdmin) {
      isAdmin = false;
      adminToken = "";
      removeSession(TOKEN_KEY);
      render();
      return;
    }

    els.loginError.textContent = "";
    els.loginName.value = "";
    els.loginPassword.value = "";
    els.loginDialog.showModal();
    setTimeout(() => els.loginName.focus(), 0);
  });

  els.loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await loginAdmin();
  });

  els.closeLogin.addEventListener("click", () => els.loginDialog.close());
  els.resetEntry.addEventListener("click", () => {
    els.resetError.textContent = "";
    els.resetCode.value = "";
    els.resetDialog.showModal();
    setTimeout(() => els.resetCode.focus(), 0);
  });
  els.closeReset.addEventListener("click", () => els.resetDialog.close());
  els.resetForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    await resetAdmin();
  });

  els.meetingStartDate.value = toISO(new Date());
  els.meetingForm.addEventListener("submit", (event) => {
    event.preventDefault();
    addMeeting();
  });
}

async function resetAdmin() {
  const code = els.resetCode.value.trim();
  if (code !== ADMIN_RESET_CODE) {
    els.resetError.textContent = "重置码不正确";
    return;
  }

  if (backendAvailable) {
    try {
      await postJson("/api/admin", {
        action: "reset",
        resetCode: code,
      });
    } catch (error) {
      els.resetError.textContent = error.message;
      return;
    }
  }

  state.admin = null;
  isAdmin = false;
  adminToken = "";
  removeSession(TOKEN_KEY);
  saveState();
  els.resetDialog.close();
  els.loginDialog.close();
  els.setupName.value = "";
  els.setupPassword.value = "";
  render();
  els.setupDialog.showModal();
  setTimeout(() => els.setupName.focus(), 0);
}

async function setupAdmin() {
  const name = els.setupName.value.trim();
  const password = els.setupPassword.value;

  if (backendAvailable) {
    try {
      const result = await postJson("/api/admin", {
        action: "setup",
        name,
        password,
        state: stripStateForServer(state),
      });
      adminToken = result.token;
      writeSession(TOKEN_KEY, adminToken);
      state.admin = { name };
      isAdmin = true;
      els.setupDialog.close();
      saveState();
      render();
      return;
    } catch (error) {
      alert(error.message);
      return;
    }
  }

  state.admin = { name, password };
  isAdmin = true;
  els.setupDialog.close();
  saveState();
  render();
}

async function loginAdmin() {
  const name = els.loginName.value.trim();
  const password = els.loginPassword.value;

  if (backendAvailable) {
    try {
      const result = await postJson("/api/admin", {
        action: "login",
        name,
        password,
      });
      adminToken = result.token;
      writeSession(TOKEN_KEY, adminToken);
      state.admin = { name: result.name };
      isAdmin = true;
      els.loginDialog.close();
      render();
      return;
    } catch (error) {
      els.loginError.textContent = error.message;
      return;
    }
  }

  if (name === state.admin?.name && password === state.admin?.password) {
    isAdmin = true;
    els.loginDialog.close();
    render();
    return;
  }

  els.loginError.textContent = "管理员名称或密码不正确";
}

function render() {
  document.body.classList.toggle("is-admin", isAdmin);
  els.adminStatusDot.classList.toggle("active", isAdmin);
  els.adminStatusText.textContent = isAdmin ? `${state.admin?.name || "管理员"} · 已认证` : "管理员";

  renderMeetings();
  renderStats();
}

function renderMeetings() {
  els.meetingsGrid.innerHTML = "";
  if (!state.meetings.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state meetings-empty";
    empty.textContent = isAdmin ? "请先新增会议类型。" : "暂无会议排班。";
    els.meetingsGrid.append(empty);
    return;
  }

  state.meetings.forEach((meeting) => {
    normalizeMeeting(meeting);
    const card = els.meetingTemplate.content.firstElementChild.cloneNode(true);
    const occurrence = getOccurrenceInfo(meeting);
    const current = occurrence.date;
    const next = getNextOccurrence(meeting, current);
    const currentHostIndex = meeting.hostIndex + occurrence.cycles;

    card.querySelector(".meeting-kind").textContent = meeting.kind;
    card.querySelector("h3").textContent = meeting.title;
    card.querySelector(".frequency-badge").textContent = `${formatInterval(meeting.intervalWeeks)}${weekdayNames[meeting.weekday]}`;
    card.querySelector(".current-host").textContent = getHost(meeting, currentHostIndex);
    card.querySelector(".current-date").textContent = formatDate(current);
    card.querySelector(".next-host").textContent = getHost(meeting, currentHostIndex + 1);
    card.querySelector(".next-date").textContent = formatDate(next);

    const intervalSelect = card.querySelector(".interval-select");
    const weekdaySelect = card.querySelector(".weekday-select");
    const titleInput = card.querySelector(".meeting-title-input");
    const startDateInput = card.querySelector(".start-date-input");
    const advanceBtn = card.querySelector(".advance-btn");
    const deleteMeetingBtn = card.querySelector(".delete-meeting-btn");
    const rosterForm = card.querySelector(".roster-form");
    const rosterName = card.querySelector(".roster-name");
    const rosterList = card.querySelector(".roster-list");

    titleInput.value = meeting.title;
    startDateInput.value = meeting.anchorDate;
    intervalSelect.value = meeting.intervalWeeks;
    weekdaySelect.value = meeting.weekday;

    titleInput.addEventListener("change", () => {
      renameMeeting(meeting, titleInput.value);
    });

    startDateInput.addEventListener("change", () => {
      setMeetingStartDate(meeting, startDateInput.value);
    });

    intervalSelect.addEventListener("change", () => {
      meeting.intervalWeeks = Number(intervalSelect.value);
      saveState();
      render();
    });

    weekdaySelect.addEventListener("change", () => {
      meeting.weekday = Number(weekdaySelect.value);
      meeting.anchorDate = toISO(nextWeekday(parseISO(meeting.anchorDate), meeting.weekday));
      saveState();
      render();
    });

    advanceBtn.addEventListener("click", () => {
      meeting.anchorDate = toISO(next);
      meeting.hostIndex = currentHostIndex + 1;
      normalizeMeeting(meeting);
      saveState();
      render();
    });

    deleteMeetingBtn.addEventListener("click", () => {
      deleteMeeting(meeting.id);
    });

    rosterForm.addEventListener("submit", (event) => {
      event.preventDefault();
      addMeetingPerson(meeting, rosterName.value);
    });

    renderMeetingRoster(meeting, rosterList);
    els.meetingsGrid.append(card);
  });
}

function addMeeting() {
  const name = els.meetingName.value.trim();
  const startDate = els.meetingStartDate.value || toISO(new Date());
  if (!name) return;

  state.meetings.push({
    id: createId(),
    kind: name,
    title: name,
    intervalWeeks: 1,
    weekday: parseISO(startDate).getDay(),
    anchorDate: startDate,
    hostIndex: 0,
    people: getUniquePeople(),
  });

  els.meetingName.value = "";
  els.meetingStartDate.value = toISO(new Date());
  saveState();
  render();
}

function deleteMeeting(meetingId) {
  state.meetings = state.meetings.filter((meeting) => meeting.id !== meetingId);
  saveState();
  render();
}

function renameMeeting(meeting, rawName) {
  const name = rawName.trim();
  if (!name) {
    render();
    return;
  }

  meeting.kind = name;
  meeting.title = name;
  saveState();
  render();
}

function setMeetingStartDate(meeting, date) {
  if (!date) {
    render();
    return;
  }

  meeting.anchorDate = date;
  meeting.weekday = parseISO(date).getDay();
  saveState();
  render();
}

function renderMeetingRoster(meeting, list) {
  list.innerHTML = "";

  if (!meeting.people.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "请先添加主持人";
    list.append(empty);
    return;
  }

  meeting.people.forEach((person, index) => {
    const item = document.createElement("div");
    item.className = "person-item";
    item.innerHTML = `
      <span class="person-rank">${index + 1}</span>
      <span class="person-name">${escapeHtml(person)}</span>
      <span class="person-actions admin-only"></span>
    `;

    const actions = item.querySelector(".person-actions");
    actions.append(
      makeSmallButton("↑", "上移", () => moveMeetingPerson(meeting, index, -1), index === 0),
      makeSmallButton("↓", "下移", () => moveMeetingPerson(meeting, index, 1), index === meeting.people.length - 1),
      makeSmallButton("×", "删除", () => removeMeetingPerson(meeting, index), false, "danger-btn"),
    );

    list.append(item);
  });
}

function renderStats() {
  const nextDates = state.meetings.map((meeting) => getCurrentOccurrence(meeting)).sort((a, b) => a - b);
  els.statPeople.textContent = getUniquePeople().length;
  els.statMeetings.textContent = state.meetings.length;
  els.statNextDate.textContent = nextDates[0] ? formatShortDate(nextDates[0]) : "--";
}

function getUniquePeople() {
  return [...new Set(state.meetings.flatMap((meeting) => meeting.people || []))];
}

function makeSmallButton(text, label, onClick, disabled, extraClass = "small-btn") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = extraClass;
  button.textContent = text;
  button.title = label;
  button.setAttribute("aria-label", label);
  button.disabled = disabled;
  button.addEventListener("click", onClick);
  return button;
}

function addMeetingPerson(meeting, rawName) {
  const name = rawName.trim();
  if (!name || meeting.people.includes(name)) return;
  meeting.people.push(name);
  normalizeMeeting(meeting);
  saveState();
  render();
}

function moveMeetingPerson(meeting, index, direction) {
  const target = index + direction;
  if (target < 0 || target >= meeting.people.length) return;
  [meeting.people[index], meeting.people[target]] = [meeting.people[target], meeting.people[index]];
  saveState();
  render();
}

function removeMeetingPerson(meeting, index) {
  meeting.people.splice(index, 1);
  normalizeMeeting(meeting);
  saveState();
  render();
}

function normalizeMeeting(meeting) {
  meeting.people = meeting.people || [];
  if (!meeting.people.length) {
    meeting.hostIndex = 0;
    return;
  }

  meeting.hostIndex = modulo(meeting.hostIndex, meeting.people.length);
}

function getHost(meeting, index) {
  if (!meeting.people.length) return "待添加";
  return meeting.people[modulo(index, meeting.people.length)];
}

function getCurrentOccurrence(meeting) {
  return getOccurrenceInfo(meeting).date;
}

function getOccurrenceInfo(meeting) {
  const today = startOfDay(new Date());
  let current = startOfDay(parseISO(meeting.anchorDate));

  const intervalDays = meeting.intervalWeeks * 7;
  let cycles = 0;
  while (current < today) {
    current = addDays(current, intervalDays);
    cycles += 1;
  }

  return { date: current, cycles };
}

function getNextOccurrence(meeting, currentDate) {
  return addDays(currentDate, meeting.intervalWeeks * 7);
}

function alignToWeekday(date, weekday) {
  return addDays(date, modulo(weekday - date.getDay(), 7));
}

function nextWeekday(fromDate, weekday) {
  return alignToWeekday(startOfDay(fromDate), Number(weekday));
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function parseISO(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function toISO(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDate(date) {
  return `${toISO(date)} ${weekdayNames[date.getDay()]}`;
}

function formatShortDate(date) {
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function formatInterval(intervalWeeks) {
  return intervalWeeks === 1 ? "每周" : `每${intervalWeeks}周`;
}

function createId() {
  return `meeting-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function getJson(url) {
  return fetch(url).then(assertOk);
}

async function postJson(url, body) {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).then(assertOk);
}

async function assertOk(response) {
  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const error = new Error(body?.error || "请求失败");
    error.status = response.status;
    throw error;
  }

  return body;
}

function stripStateForServer(value) {
  return {
    ...value,
    admin: null,
  };
}

function readLocal(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocal(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 本地存储不可用时仍允许页面继续运行。
  }
}

function readSession(key) {
  try {
    return sessionStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

function writeSession(key, value) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // 会话存储不可用时只维持当前页面登录态。
  }
}

function removeSession(key) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // 忽略存储限制。
  }
}

function modulo(value, divisor) {
  return ((value % divisor) + divisor) % divisor;
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return entities[char];
  });
}
