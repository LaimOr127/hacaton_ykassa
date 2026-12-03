"use strict";

(() => {
  const progress = document.querySelector("#navigation-progress");
  const activity = document.querySelector("#activity");
  const label = document.querySelector("#activity-label");
  const play = document.querySelector("#play-while-waiting");
  const dialog = document.querySelector("#waiting-game");
  let idleTimer;
  let current;

  function clear(operation) {
    if (current !== operation) return;
    current = undefined;
    clearTimeout(idleTimer);
    progress.hidden = activity.hidden = true;
    if (play) play.hidden = true;
    label.textContent = "";
  }

  function begin(message) {
    const operation = {};
    current = operation;
    clearTimeout(idleTimer);
    label.textContent = message;
    if (play) play.hidden = true;
    progress.hidden = activity.hidden = false;
    idleTimer = setTimeout(() => { if (play) play.hidden = false; }, 5500);
    return ({interrupted = false} = {}) => {
      if (interrupted && play && current === operation) {
        clearTimeout(idleTimer);
        progress.hidden = true;
        label.textContent = "Соединение прервалось";
        play.hidden = false;
        idleTimer = setTimeout(() => clear(operation), 12000);
      } else {
        clear(operation);
      }
    };
  }

  window.orderActivity = {begin};

  window.addEventListener("pageshow", () => clear(current));
  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest("a[href]");
    if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
    const target = new URL(link.href);
    if (target.origin !== location.origin || (target.pathname === location.pathname && target.search === location.search)) return;
    begin("Открываем страницу…");
  });
  document.addEventListener("submit", event => {
    const form = event.target;
    if (event.defaultPrevented || form.method === "dialog" || (form.target && form.target !== "_self")) return;
    if (new URL(form.action).origin === location.origin) begin("Отправляем форму…");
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
    document.querySelector("#privacy-dismiss").addEventListener("click", () => {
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

  async function configureOffline(settings) {
    const button = settings.querySelector("#offline-toggle");
    const status = settings.querySelector("#offline-status");
    const workers = navigator.serviceWorker;
    const script = new URL("/navigation-worker.js", location.origin).href;
    const registration = await workers.getRegistration("/");
    const registered = candidate => candidate && [candidate.installing, candidate.waiting, candidate.active]
      .some(worker => worker?.scriptURL === script);
    if (registration && !registered(registration)) return;
    let active = registered(registration);
    function showState() {
      settings.hidden = false;
      button.textContent = active ? "Выключить офлайн-экран" : "Включить офлайн-экран";
    }
    showState();
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        if (active) {
          const currentRegistration = await workers.getRegistration("/");
          if (registered(currentRegistration)) await currentRegistration.unregister();
          const names = await caches.keys();
          await Promise.all(names.filter(name => name.startsWith("offline-fallback-")).map(name => caches.delete(name)));
          active = false;
          status.textContent = "Офлайн-экран отключён.";
        } else {
          await workers.register(script, {scope: "/"});
          active = true;
          status.textContent = "Браузер готовит офлайн-экран. Он доступен после установки файлов.";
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
