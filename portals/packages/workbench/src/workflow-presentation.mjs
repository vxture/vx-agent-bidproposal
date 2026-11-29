import { inspectWorkflow, WORKFLOW_STAGES } from './workflow-status.mjs';

const actions = {
  analysis: ['batch-start', 'batch-pause', 'batch-resume', 'batch-refresh'],
  requirements: ['matrix-all', 'matrix-save'],
  planning: ['workflow-plan-generate', 'workflow-plan-confirm'],
  chapters: ['workflow-writing-start', 'workflow-writing-pause', 'workflow-writing-refresh'],
  review: ['workflow-review-start', 'workflow-review-pause', 'workflow-review-refresh'],
  export: ['delivery-create', 'workflow-delivery-refresh'],
};

/** Mirror actual controls, never their business behavior, into the DS host frame. */
export function attachWorkflowPresentation(runtime, workflow) {
  let section = 'analysis', status, stopped = false, timer, observer, last = '', inspecting = false, rerun = false;
  const hosted = typeof runtime.publishPresentation === 'function';
  const originalRequest = runtime.request.bind(runtime);
  const seen = new Map();
  const saves = new Map();
  const publish = () => {
    if (!hosted || stopped) return;
    const controls = (actions[section] || []).flatMap((id) => {
      const button = document.getElementById(id);
      if (!button || button.hidden || button.closest('[hidden]:not([data-workflow-action])')) return [];
      button.dataset.workflowAction = 'true';
      return [{ id, label: button.textContent.trim(), disabled: button.disabled, primary: button.classList.contains('primary') }];
    });
    const saveStates = [...saves.values()];
    const saveState = ['error', 'saving', 'pending'].find((state) => saveStates.includes(state)) || 'saved';
    const value = { section, status, controls, saveState, unsaved: document.documentElement.dataset.unsaved === 'true' };
    const signature = JSON.stringify(value);
    if (signature === last) return;
    last = signature;
    runtime.publishPresentation(value);
  };
  const refresh = async () => {
    if (stopped) return;
    if (inspecting) { rerun = true; return; }
    inspecting = true;
    try {
      status = await inspectWorkflow({ request: originalRequest });
      workflow.current = status;
      workflow.emit();
    } catch {
      // Never present old green verdicts as current after a failed inspection.
      status = undefined;
      workflow.current = undefined;
      runtime.publishNavigation(WORKFLOW_STAGES.map(({ id, label }) => ({ id, label, state: 'blocked' })));
    } finally {
      inspecting = false;
      publish();
      if (rerun) { rerun = false; schedule(); }
    }
  };
  const schedule = () => { clearTimeout(timer); if (!stopped) timer = setTimeout(refresh, 500); };
  runtime.request = async (method, path, body) => {
    const result = await originalRequest(method, path, body);
    if (method !== 'GET' && result.ok) schedule();
    else if (method === 'GET' && /^\/(?:jobs|renders|readings)(?:\/|$)/.test(path)) {
      const value = JSON.stringify(result.body);
      if (seen.get(path) !== value) { seen.set(path, value); schedule(); }
    }
    return result;
  };
  runtime.onStage((id) => { section = id; publish(); schedule(); });
  runtime.onPresentationAction?.((id) => {
    if (id === 'workflow-shell-ready') {
      if (document.body.classList.contains('workflow-hosted')) return;
      document.body.classList.add('workflow-hosted');
      last = ''; publish(); return;
    }
    if (id === 'workflow-status-refresh') { void refresh(); return; }
    if (id === 'workflow-save-retry') { window.dispatchEvent(new Event('bid.retry-save')); return; }
    if (!(actions[section] || []).includes(id)) return;
    const button = document.getElementById(id);
    if (button && !button.disabled && !button.hidden && !button.closest('[hidden]')) button.click();
  });
  if (hosted) {
    observer = new MutationObserver(publish);
    observer.observe(document.querySelector('main'), { subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'class'], childList: true, characterData: true });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-unsaved'] });
  }
  window.addEventListener('focus', schedule);
  const saveState = (event) => {
    saves.set(event.detail.id, event.detail.state);
    publish();
  };
  window.addEventListener('bid.save-state', saveState);
  window.addEventListener('pagehide', () => { stopped = true; clearTimeout(timer); observer?.disconnect(); window.removeEventListener('focus', schedule); window.removeEventListener('bid.save-state', saveState); });
  return { refresh, publish };
}
