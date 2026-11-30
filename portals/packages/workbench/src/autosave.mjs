/**
 * @package @bidproposal/workbench
 * @layer Presentation
 * @category Business
 * @author AI-Generated
 * @date 2026-11-25
 */
/** Serializes snapshots: edits arriving during a write are saved in the next turn. */
export function autoSave(save, { onState = () => {}, delay = 450 } = {}) {
  const saveId = Symbol('autosave');
  const notify = (state, error) => {
    onState(state, error);
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('bid.save-state', { detail: { id: saveId, state } }));
  };
  let timer,
    chain = Promise.resolve(),
    changed = 0,
    saved = 0,
    failed = null;
  const flush = () => {
    clearTimeout(timer);
    timer = null;
    chain = chain
      .catch(() => {})
      .then(async () => {
        if (failed) throw failed;
        while (changed !== saved) {
          const version = changed;
          notify('saving');
          try {
            await save();
            saved = version;
            notify(changed === saved ? 'saved' : 'pending');
          } catch (e) {
            failed = e;
            notify('error', e);
            throw e;
          }
        }
      });
    return chain;
  };
  const saver = {
    change() {
      changed++;
      notify('pending');
      clearTimeout(timer);
      timer = setTimeout(() => void flush().catch(() => {}), delay);
    },
    flush,
    retry() {
      failed = null;
      return flush();
    },
    get pending() {
      return changed !== saved;
    },
  };
  if (typeof window !== 'undefined') {
    const retry = () => { if (failed) void saver.retry().catch(() => {}); };
    window.addEventListener('bid.retry-save', retry);
    window.addEventListener('pagehide', () => window.removeEventListener('bid.retry-save', retry), { once: true });
  }
  return saver;
}
