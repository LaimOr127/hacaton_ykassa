"use strict";

const cabinetNav = document.querySelector(".cabinet-nav");
const cabinetLinks = [...cabinetNav.querySelectorAll("a")];
const cabinetPanels = [...document.querySelectorAll(".cabinet-content > section")];

// A form may render the dashboard directly or redirect with an update notice.
const update = new URLSearchParams(location.search).get("updated") || "";
const action = location.pathname.split("/")[2];
const result = action || update;
const resultSections = {"payment-review": "reviews", checkout: "checkout-settings"};
const responseSection = result.startsWith("model") ? "model" : resultSections[result] || result;
const defaultPanel = cabinetPanels.find(panel => panel.id === responseSection) ||
  document.getElementById("orders");
const feedback = document.querySelector(".cabinet-content > :is(.error, .notice)");
if (feedback) {
  const heading = defaultPanel.querySelector("h2");
  (heading.closest(".panel-heading") || heading).after(feedback);
}
// Keep links on a shareable GET URL while preserving the server-rendered form draft.
if (action) history.replaceState(history.state, "", "/merchant" + (location.hash || "#" + defaultPanel.id));

function showCabinetSection(navigated) {
  const target = document.getElementById(location.hash.slice(1));
  const panel = target?.closest(".cabinet-content > section") || defaultPanel;
  for (const section of cabinetPanels) section.hidden = section !== panel;

  for (const link of cabinetLinks) {
    if (link.hash === "#" + panel.id) {
      link.setAttribute("aria-current", "location");
      if (cabinetNav.scrollWidth > cabinetNav.clientWidth) {
        cabinetNav.scrollLeft = link.offsetLeft - (cabinetNav.clientWidth - link.offsetWidth) / 2;
      }
    } else {
      link.removeAttribute("aria-current");
    }
  }
  if (navigated && target && panel.contains(target)) {
    target.focus({preventScroll: true});
    target.scrollIntoView({block: "nearest"});
  }
}

showCabinetSection(false);
window.addEventListener("hashchange", () => showCabinetSection(true));
