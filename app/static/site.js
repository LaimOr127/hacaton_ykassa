"use strict";

(() => {
  const progress = document.querySelector("#navigation-progress");
  const activity = document.querySelector("#activity");
  const label = document.querySelector("#activity-label");
  const status = document.querySelector("#activity-status");
  const play = document.querySelector("#play-while-waiting");
  const dialog = document.querySelector("#waiting-game");
  let idleTimer;
  let current;
  let finishNavigation;

  function clear(operation) {
    if (current !== operation) return;
    current = undefined;
    clearTimeout(idleTimer);
    progress.hidden = activity.hidden = true;
    if (play) play.hidden = true;
    label.textContent = status.textContent = "";
  }

  function begin(message) {
    const operation = {};
    current = operation;
    clearTimeout(idleTimer);
    label.textContent = status.textContent = message;
    if (play) play.hidden = true;
    progress.hidden = activity.hidden = false;
    if (play) idleTimer = setTimeout(() => {
      play.hidden = false;
      status.textContent = `${message} Пока ждёте, можно сыграть.`;
    }, 5500);
    return ({interrupted = false} = {}) => {
      if (interrupted && play && current === operation) {
        clearTimeout(idleTimer);
        progress.hidden = true;
        label.textContent = "Соединение прервалось";
        status.textContent = "Соединение прервалось. Можно открыть игру.";
        play.hidden = false;
        idleTimer = setTimeout(() => clear(operation), 12000);
      } else {
        clear(operation);
      }
    };
  }

  window.orderActivity = {begin};

  window.addEventListener("pageshow", () => {
    finishNavigation?.();
    finishNavigation = undefined;
  });
  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest("a[href]");
    if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
    const target = new URL(link.href);
    if (target.origin !== location.origin || (target.pathname === location.pathname && target.search === location.search)) return;
    finishNavigation = begin("Открываем страницу…");
  });
  document.addEventListener("submit", event => {
    const form = event.target;
    if (event.defaultPrevented || form.method === "dialog" || (form.target && form.target !== "_self")) return;
    if (new URL(form.action).origin === location.origin) finishNavigation = begin("Отправляем форму…");
  });

  if (dialog && play) {
    const frame = dialog.querySelector("iframe");
    play.addEventListener("click", () => {
      dialog.showModal();
      frame.src = "/static/offline.html?embedded=1";
    });
    dialog.addEventListener("close", () => frame.removeAttribute("src"));
  }

  const notice = document.querySelector("#privacy-notice");
  if (notice) {
    try {
      notice.hidden = localStorage.getItem("data-notice-v1") === "seen";
    } catch {
      notice.hidden = false;
    }
    document.querySelector("#privacy-dismiss").addEventListener("click", event => {
      if (notice.contains(document.activeElement)) {
        document.querySelector("#privacy-link").focus({preventScroll: event.detail > 0});
      }
      notice.hidden = true;
      try { localStorage.setItem("data-notice-v1", "seen"); } catch { /* Ссылка остаётся в подвале. */ }
    });
  }
  const settings = document.querySelector("#offline-settings");
  if (settings && "serviceWorker" in navigator) configureOffline(settings).catch(() => {
    settings.hidden = false;
    settings.querySelector("#offline-toggle").disabled = true;
    settings.querySelector("#offline-status").textContent = "Браузер ограничил офлайн-режим.";
  });

  function waitUntilActive(worker) {
    return new Promise((resolve, reject) => {
      if (!worker) {
        reject(new Error("Missing offline worker"));
        return;
      }
      const timeout = setTimeout(() => finish(new Error("Offline activation timed out")), 15000);
      function finish(error) {
        clearTimeout(timeout);
        worker.removeEventListener("statechange", check);
        if (error) reject(error);
        else resolve();
      }
      function check() {
        if (worker.state === "activated") finish();
        if (worker.state === "redundant") finish(new Error("Offline installation failed"));
      }
      worker.addEventListener("statechange", check);
      check();
    });
  }

  async function configureOffline(settings) {
    const button = settings.querySelector("#offline-toggle");
    const status = settings.querySelector("#offline-status");
    const workers = navigator.serviceWorker;
    const script = new URL("/navigation-worker.js", location.origin).href;
    const ownWorker = registration => [registration?.active, registration?.waiting, registration?.installing]
      .find(worker => worker?.scriptURL === script);
    async function getRegistration() {
      const registration = await workers.getRegistration("/");
      if (registration && !ownWorker(registration)) throw new Error("Another service worker is registered");
      return registration;
    }
    async function clearOfflineCache() {
      const names = await caches.keys();
      await Promise.all(names.filter(name => name.startsWith("offline-fallback-")).map(name => caches.delete(name)));
    }
    let active = ownWorker(await getRegistration())?.state === "activated";
    function showState() {
      settings.hidden = false;
      button.textContent = active ? "Выключить офлайн-экран" : "Включить офлайн-экран";
    }
    showState();
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        if (active) {
          const registration = await getRegistration();
          await registration?.unregister();
          await clearOfflineCache();
          active = false;
          status.textContent = "Офлайн-экран отключён.";
        } else {
          status.textContent = "Готовим офлайн-экран…";
          const registration = await getRegistration() ?? await workers.register(script, {scope: "/"});
          try {
            await waitUntilActive(ownWorker(registration));
          } catch (error) {
            await registration.unregister();
            await clearOfflineCache();
            throw error;
          }
          active = true;
          status.textContent = "Офлайн-экран включён.";
        }
      } catch {
        status.textContent = "Не удалось изменить режим. Проверьте настройки браузера.";
      } finally {
        showState();
        button.disabled = false;
      }
    });
  }
})();
