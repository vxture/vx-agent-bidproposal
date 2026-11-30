/** Popstate cannot be cancelled. Retain the current Next history entry before its router observes it. */
export function retainDraftOnHistoryNavigation(target, history, href, blocked, notify) {
  const state = history.state;
  const guard = (event) => {
    if (!blocked()) return;
    event.stopImmediatePropagation();
    // Preserve Next's own entry state; an empty replacement would lose its router tree.
    history.pushState(state, "", href);
    notify();
  };
  const options = { capture: true };
  target.addEventListener("popstate", guard, options);
  return () => target.removeEventListener("popstate", guard, options);
}
