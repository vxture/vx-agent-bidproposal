/**
 * @package @bidproposal/workbench
 * @layer Presentation
 * @category Workbench
 * @author AI-Generated
 * @date 2026-11-25
 */
import { mountDelivery } from './delivery-ui.mjs';
import { mountReview } from './review-ui.mjs';
import { mountWriting } from './writing-ui.mjs';
import { mountPlanning } from './plan-ui.mjs';
import { STAGES, WorkflowRecords } from './workflow.mjs';
import { mountRequirements } from './requirements-ui.mjs';
import { mountReading } from './reading-ui.mjs';
import { mountBatchAnalysis } from './batch-analysis-ui.mjs';
import { mountEvidence } from './evidence-ui.mjs';
import { DraftSession, DocumentError } from './draft.mjs';
import { attachWorkflowPresentation } from './workflow-presentation.mjs';

/** Mount the same business panels with an explicit environment adapter. */
export async function mountWorkbench(runtime) {
  const get = (id) => document.getElementById(id);
  const report = (error) => {
    get('error').textContent =
      error instanceof DocumentError
        ? error.message
        : '\u64cd\u4f5c\u672a\u5b8c\u6210\uff1a' + error.message;
    get('error').hidden = false;
  };
  const show = (id) => {
    const stage = STAGES.find((item) => item.id === id) || STAGES[0];
    const panels = {
      analysis: 'reading-panel',
      requirements: 'requirements-panel',
      planning: 'planning-panel',
      chapters: 'writing-panel',
      review: 'review-panel',
      export: 'delivery-panel',
    };
    for (const [section, panel] of Object.entries(panels)) {
      if (get(panel)) get(panel).hidden = section !== stage.id;
    }
  };
  runtime.onStage((section) => {
    document.body.classList.add('host-navigation');
    show(section);
  });
  const project = await runtime.request('GET', '/project');
  if (!project.ok) throw new DocumentError(project);
  const session = new DraftSession(runtime);
  const workflow = new WorkflowRecords(
    runtime,
    (items) => runtime.publishNavigation(items),
    undefined,
    report,
  );
  const presentation = attachWorkflowPresentation(runtime, workflow);
  const mount = async (id, fn) => {
    try { return await fn(); }
    catch (error) {
      const panelId = { analysis: 'reading-panel', requirements: 'requirements-panel', planning: 'planning-panel', chapters: 'writing-panel', review: 'review-panel', export: 'delivery-panel' }[id];
      let panel = get(panelId);
      if (!panel) { panel = document.createElement('section'); panel.id = panelId; document.querySelector('main').append(panel); }
      panel.replaceChildren();
      panel.className = 'workflow-load-error';
      const title = document.createElement('h2'), detail = document.createElement('p');
      title.textContent = '\u6b64\u73af\u8282\u52a0\u8f7d\u672a\u5b8c\u6210';
      detail.textContent = '\u5df2\u6709\u5185\u5bb9\u4fdd\u7559\uff0c\u5176\u4ed6\u73af\u8282\u4ecd\u53ef\u67e5\u770b\u3002\u8bf7\u4f7f\u7528\u9875\u9762\u5237\u65b0\u91cd\u8bd5\u3002';
      panel.append(title, detail);
      panel.setAttribute('role', 'alert');
      panel.hidden = true;
      return null;
    }
  };
  await workflow.load().catch(report);
  await session.load().catch(report);
  workflow.draft(session);
  await mount('planning', () => mountPlanning(runtime, workflow));
  await mount('chapters', () => mountWriting(runtime, workflow, {
    onDraftSaved: async () => {
      await session.load();
      workflow.draft(session);
    },
  }));
  const requirements = await mount('requirements', () => mountRequirements(runtime, {
    onState: (matrix) => workflow.matrix(matrix),
    onAnalysisStarted: () => workflow.analysisStarted(),
  }));
  if (requirements) await mountEvidence(runtime, { beforeStart: () => requirements.flush() }).catch(report);
  const reading = await mount('analysis', () => mountReading(runtime));
  if (reading && requirements) await mount('analysis', () => mountBatchAnalysis(runtime, {
    beforeStart: () => reading.flushSelection(),
    onStarted: () => workflow.analysisStarted(),
    onJob: (job) => {
      if (!requirements.model.rows.length) {
        workflow.states.analysis = 'active';
        workflow.emit();
        void workflow.mark('analysis', false, false, job.createdAt);
      }
    },
    beforeAdopt: () => requirements.flush(),
    onAdopted: () => requirements.reload(),
  }));
  await mount('review', () => mountReview(runtime, workflow));
  await mount('export', () => mountDelivery(runtime, workflow));
  runtime.replayNavigation();
  workflow.emit();
  await presentation.refresh();
  return { session, workflow };
}
