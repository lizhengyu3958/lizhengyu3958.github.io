(() => {
  "use strict";

  window.createPortfolioNavigation = function createPortfolioNavigation(header) {
    if (!header) return () => {};
    const menus = Array.from(header.querySelectorAll(".nav-group"), group => ({
      group,
      trigger: group.querySelector(".nav-parent"),
      dropdown: group.querySelector(".nav-dropdown"),
    }));
    const root = document.documentElement;
    let idleTimer;
    let watchActivity = false;
    let closeTimer;
    let openMenu = null;

    function clearRest() {
      clearTimeout(idleTimer);
      root.removeAttribute("data-rest");
    }
    function wakeUi() {
      if (!watchActivity) return;
      clearRest();
      if (document.hidden || openMenu || header.querySelector(":focus-visible")) return;
      const atTop = window.scrollY <= .5;
      idleTimer = setTimeout(() => {
        root.dataset.rest = atTop ? "viewing" : "reading";
      }, atTop ? 1200 : 3000);
    }
    for (const event of ["pointermove", "pointerdown", "click", "wheel", "touchstart", "touchmove", "keydown", "focusin"]) {
      window.addEventListener(event, wakeUi, {capture: true, passive: true});
    }
    // Native page scrolling wakes the UI; automatic reel scrolling does not.
    window.addEventListener("scroll", event => {
      if (event.target === window || event.target === document) wakeUi();
    }, {capture: true, passive: true});
    document.addEventListener("visibilitychange", wakeUi);

    function showMenu(next) {
      clearTimeout(closeTimer);
      if (openMenu === next) return;
      openMenu = next;
      for (const menu of menus) {
        menu.dropdown.hidden = menu !== next;
        menu.trigger.setAttribute("aria-expanded", String(menu === next));
      }
      wakeUi();
    }
    for (const menu of menus) {
      const { group, trigger, dropdown } = menu;
      let pointerType = "";
      group.addEventListener("pointerenter", event => {
        if (event.pointerType === "mouse") showMenu(menu);
      });
      group.addEventListener("pointerleave", event => {
        if (event.pointerType === "mouse" && openMenu === menu && !dropdown.contains(document.activeElement)) {
          closeTimer = setTimeout(() => showMenu(null), 180);
        }
      });
      // Some touch browsers report click as a MouseEvent after pointerdown.
      trigger.addEventListener("pointerdown", event => { pointerType = event.pointerType; });
      trigger.addEventListener("pointercancel", () => { pointerType = ""; });
      trigger.addEventListener("click", event => {
        const touch = (event.pointerType || (event.detail > 0 && pointerType)) === "touch";
        pointerType = "";
        if (touch && group.hasAttribute("data-touch-expand") && openMenu !== menu) {
          event.preventDefault();
          showMenu(menu);
          return;
        }
        showMenu(null);
      });
      trigger.addEventListener("keydown", event => {
        if (event.key === " ") {
          event.preventDefault();
          showMenu(openMenu === menu ? null : menu);
        } else if (event.key === "ArrowDown") {
          event.preventDefault();
          showMenu(menu);
          dropdown.querySelector("a")?.focus();
        }
      });
      group.addEventListener("focusout", event => {
        if (openMenu === menu && !group.contains(event.relatedTarget)) showMenu(null);
      });
      dropdown.addEventListener("click", event => {
        if (event.target.closest("a")) showMenu(null);
      });
    }
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !openMenu) return;
      if (openMenu.group.contains(document.activeElement)) openMenu.trigger.focus({preventScroll: true});
      showMenu(null);
    });
    document.addEventListener("pointerdown", event => {
      if (openMenu && !openMenu.group.contains(event.target)) showMenu(null);
    });
    header.addEventListener("focusout", () => setTimeout(wakeUi, 0));
    window.addEventListener("blur", () => showMenu(null));
    window.addEventListener("pagehide", () => showMenu(null));

    return function setNavigationActive(active) {
      if (watchActivity === active) return;
      watchActivity = active;
      if (active) wakeUi();
      else { showMenu(null); clearRest(); }
    };
  };

  const pageHeader = document.querySelector(".portfolio-page .intro-header");
  if (pageHeader) {
    const activate = window.createPortfolioNavigation(pageHeader);
    function fragmentTarget() {
      try { return document.getElementById(decodeURIComponent(location.hash.slice(1))); }
      catch { return null; }
    }
    function prepareFragment() {
      const target = fragmentTarget();
      if (target) target.style.scrollMarginTop = Math.ceil(pageHeader.getBoundingClientRect().bottom + 17) + "px";
      return target;
    }
    // Let native fragment navigation and history restoration keep their own positions.
    prepareFragment();
    window.addEventListener("hashchange", prepareFragment);
    document.addEventListener("click", event => {
      const link = event.target.closest?.("a[href]");
      if (!link) return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin || url.pathname !== location.pathname || !url.hash) return;
      let target;
      try { target = document.getElementById(decodeURIComponent(url.hash.slice(1))); } catch { return; }
      if (target) target.style.scrollMarginTop = Math.ceil(pageHeader.getBoundingClientRect().bottom + 17) + "px";
    }, true);
    if (performance.getEntriesByType("navigation")[0]?.type === "navigate" && !prepareFragment()) {
      const sheet = document.querySelector(".reading-sheet");
      if (sheet) {
        const clearance = sheet.hasAttribute("data-cover-first") ? Math.ceil(pageHeader.getBoundingClientRect().bottom) + 12 : 0;
        window.scrollTo({top: sheet.getBoundingClientRect().top + window.scrollY - clearance, behavior: "instant"});
      }
    }
    activate(true);
  } else {
    const legacyPages = new Map([
      ["#about", "about.html"], ["#contact", "contact.html"], ["#projects", "projects.html"],
      ["#2d-games", "projects.html#two-d"], ["#3d-games", "projects.html#three-d"], ["#miscellaneous", "projects.html"]
    ]);
    function followLegacyLink() {
      const page = legacyPages.get(location.hash);
      if (page) location.replace("./" + page);
    }
    followLegacyLink();
    window.addEventListener("hashchange", followLegacyLink);
  }
})();
