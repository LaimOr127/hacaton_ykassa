"use strict";

(() => {
  if (window.parent !== window && location.pathname === "/static/offline.html") {
    document.querySelector(".hero").hidden = true;
    document.body.classList.add("embedded");
  }
  const DURATION_MS = 30000;
  const GAP_MS = 380;
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const board = document.getElementById("board");
  const cells = Array.from(board.querySelectorAll("[data-cell]"));
  const scoreOutput = document.getElementById("score");
  const missesOutput = document.getElementById("misses");
  const timeOutput = document.getElementById("time");
  const status = document.getElementById("status");
  const startButton = document.getElementById("start");
  const pauseButton = document.getElementById("pause");
  const restartButton = document.getElementById("restart");
  const retry = document.getElementById("retry");
  const connection = document.getElementById("connection");
  const CELL_NAMES = [
    "верхняя левая", "верхняя средняя", "верхняя правая",
    "средняя левая", "центр", "средняя правая",
    "нижняя левая", "нижняя средняя", "нижняя правая",
  ];

  const state = {
    phase: "idle",
    score: 0,
    misses: 0,
    active: null,
    activeIndex: 4,
    lastOrder: null,
    endsAt: 0,
    remainingMs: DURATION_MS,
    orderUntil: 0,
    orderLeftMs: 0,
    nextSpawnAt: 0,
    shownSecond: 30,
    timer: 0,
  };

  function setStatus(text, tone = "") {
    status.textContent = text;
    if (tone) status.dataset.tone = tone;
    else status.removeAttribute("data-tone");
  }

  function renderCell(index) {
    const cell = cells[index];
    const hasOrder = state.active === index;
    cell.classList.toggle("has-order", hasOrder);
    cell.setAttribute(
      "aria-label",
      `Клетка ${index + 1}, ${CELL_NAMES[index]}${hasOrder ? ", заказ" : ""}`,
    );
  }

  function renderStats() {
    scoreOutput.textContent = String(state.score);
    missesOutput.textContent = String(state.misses);
    timeOutput.textContent = String(Math.ceil(Math.max(0, state.remainingMs) / 1000));
  }

  function setActiveCell(index) {
    state.activeIndex = index;
    cells.forEach((cell, cellIndex) => {
      cell.tabIndex = state.phase === "running" && cellIndex === index ? 0 : -1;
    });
  }

  function resetCells() {
    state.active = null;
    cells.forEach((cell, index) => {
      cell.classList.remove("has-order");
      cell.tabIndex = -1;
      cell.setAttribute("aria-label", `Клетка ${index + 1}, ${CELL_NAMES[index]}`);
    });
  }

  function spawnOrder(now) {
    let index;
    do {
      index = Math.floor(Math.random() * cells.length);
    } while (index === state.lastOrder);

    state.lastOrder = index;
    state.active = index;
    state.orderUntil = now + (motionQuery.matches ? 2100 : 1500);
    renderCell(index);
    setStatus(`Заказ в клетке ${index + 1} — ${CELL_NAMES[index]}.`, "warn");
  }

  function catchOrder(now) {
    if (state.active === null) return;
    const index = state.active;
    state.active = null;
    renderCell(index);
    state.score += 1;
    state.nextSpawnAt = now + 260;
    renderStats();
    const seconds = Math.ceil(Math.max(0, state.endsAt - now) / 1000);
    setStatus(`Поймано! Счёт ${state.score}. Осталось ${seconds} с.`, "success");
  }

  function missOrder(now) {
    if (state.active === null) return;
    const index = state.active;
    state.active = null;
    renderCell(index);
    state.misses += 1;
    state.nextSpawnAt = now + GAP_MS;
    renderStats();
    setStatus(`Заказ в клетке ${index + 1} ушёл. Поймано ${state.score}, упущено ${state.misses}.`);
  }

  function tick() {
    if (state.phase !== "running") return;
    const now = Date.now();
    state.remainingMs = Math.max(0, state.endsAt - now);
    const second = Math.ceil(state.remainingMs / 1000);
    if (second !== state.shownSecond) {
      state.shownSecond = second;
      renderStats();
    }
    if (state.remainingMs === 0) {
      finish();
      return;
    }
    if (state.active !== null && now >= state.orderUntil) missOrder(now);
    if (state.active === null && now >= state.nextSpawnAt) spawnOrder(now);
  }

  function begin() {
    window.clearInterval(state.timer);
    const now = Date.now();
    state.phase = "running";
    state.score = 0;
    state.misses = 0;
    state.lastOrder = null;
    state.remainingMs = DURATION_MS;
    state.shownSecond = 30;
    state.endsAt = now + DURATION_MS;
    state.nextSpawnAt = now + 420;
    state.orderLeftMs = 0;
    resetCells();
    renderStats();
    startButton.hidden = true;
    startButton.textContent = "Начать игру";
    pauseButton.hidden = false;
    restartButton.hidden = true;
    board.classList.add("is-live");
    setActiveCell(4);
    cells[4].focus({preventScroll: true});
    setStatus("Игра началась. Тридцать секунд. Заказы будут появляться на поле.", "success");
    state.timer = window.setInterval(tick, 120);
  }

  function pause() {
    if (state.phase !== "running") return;
    const now = Date.now();
    state.remainingMs = Math.max(0, state.endsAt - now);
    state.orderLeftMs = state.active === null ? 0 : Math.max(0, state.orderUntil - now);
    state.phase = "paused";
    window.clearInterval(state.timer);
    board.classList.remove("is-live");
    cells.forEach((cell) => { cell.tabIndex = -1; });
    startButton.hidden = false;
    startButton.textContent = "Продолжить";
    pauseButton.hidden = true;
    startButton.focus();
    setStatus("Пауза. Заказ заморожен — продолжайте, когда будете готовы.");
  }

  function resume() {
    const now = Date.now();
    state.phase = "running";
    state.endsAt = now + state.remainingMs;
    if (state.active !== null) state.orderUntil = now + state.orderLeftMs;
    startButton.hidden = true;
    pauseButton.hidden = false;
    board.classList.add("is-live");
    setActiveCell(state.activeIndex);
    cells[state.activeIndex].focus({preventScroll: true});
    state.shownSecond = Math.ceil(state.remainingMs / 1000);
    renderStats();
    setStatus(`Продолжаем. Осталось ${Math.ceil(state.remainingMs / 1000)} с.`);
    state.timer = window.setInterval(tick, 120);
  }

  function finish() {
    window.clearInterval(state.timer);
    state.phase = "over";
    state.remainingMs = 0;
    resetCells();
    renderStats();
    board.classList.remove("is-live");
    startButton.hidden = true;
    pauseButton.hidden = true;
    restartButton.hidden = false;
    restartButton.focus();
    const result = state.score > 0
      ? `Поймано ${state.score}, упущено ${state.misses}.`
      : `Пока ноль, упущено ${state.misses}.`;
    setStatus(`Время. ${result} Ещё раз?`, state.score > 0 ? "success" : "warn");
  }

  startButton.addEventListener("click", () => {
    if (state.phase === "paused") resume();
    else begin();
  });
  pauseButton.addEventListener("click", pause);
  restartButton.addEventListener("click", begin);

  cells.forEach((cell) => {
    cell.addEventListener("click", () => {
      if (state.phase !== "running") return;
      const index = Number(cell.dataset.cell);
      setActiveCell(index);
      if (state.active === index) catchOrder(Date.now());
    });
  });

  board.addEventListener("keydown", (event) => {
    if (state.phase !== "running") return;
    const row = Math.floor(state.activeIndex / 3);
    const column = state.activeIndex % 3;
    let next = null;
    if (event.key === "ArrowLeft") next = row * 3 + (column + 2) % 3;
    else if (event.key === "ArrowRight") next = row * 3 + (column + 1) % 3;
    else if (event.key === "ArrowUp") next = ((row + 2) % 3) * 3 + column;
    else if (event.key === "ArrowDown") next = ((row + 1) % 3) * 3 + column;
    if (next === null) return;
    event.preventDefault();
    setActiveCell(next);
    cells[next].focus();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.phase === "running") pause();
  });

  function updateConnection() {
    const online = navigator.onLine;
    connection.dataset.state = online ? "online" : "offline";
    connection.textContent = online
      ? "Соединение восстановлено. Повторите загрузку, когда будете готовы."
      : "Нет соединения. Всё нужное для этой страницы сохранено на устройстве.";
  }

  window.addEventListener("online", updateConnection);
  window.addEventListener("offline", updateConnection);
  updateConnection();

  try {
    const current = new URL(window.location.href);
    retry.href = current.pathname === "/static/offline.html" ? "/" : current.href;
  } catch {
    retry.href = "/";
  }

  resetCells();
  renderStats();
})();
