(() => {
  const cards = document.querySelectorAll(".art-preview");
  let current = null;

  function show(card) {
    if (card === current) return;
    current?.removeAttribute("data-preview-open");
    current = card;
    current?.setAttribute("data-preview-open", "");
  }

  for (const card of cards) {
    card.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse") show(card);
    });
    card.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "mouse" && current === card) show(null);
    });
    card.addEventListener("focus", () => {
      if (card.matches(":focus-visible")) show(card);
    });
    card.addEventListener("blur", () => {
      if (current === card) show(null);
    });
    card.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const workLink = event.detail === 0 ? card.getAttribute("href") : null;
      if (workLink || history.state?.workLink) {
        history.replaceState({ ...history.state, workLink }, "");
      }
    });
  }

  window.addEventListener("pageshow", (event) => {
    const returning = event.persisted || performance.getEntriesByType("navigation")[0]?.type === "back_forward";
    if (!returning || !history.state?.workLink || document.activeElement !== document.body) return;
    const card = [...cards].find(link => link.getAttribute("href") === history.state.workLink);
    card?.focus({ preventScroll: true });
  });

  document.addEventListener("pointerdown", (event) => {
    if (current && !current.contains(event.target)) show(null);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") show(null);
  });
})();
