import { randomUUID } from 'node:crypto';
import type { BidRuntime } from './service';
import type { Principal } from './identity';
import { WorkbenchError } from './identity';

/** An exact chat command continues one saved goal, never invents business decisions. */
export function isContinueCommand(message: string) {
  return /^(?:\u8bf7)?\u7ee7\u7eed(?:\u6267\u884c|\u5904\u7406)[\u3002!\uff01]*$/.test(message.trim());
}
export async function continueGoal(service: BidRuntime, pid: string, principal: Principal) {
  return service.projectMutation(pid, async () => {
    const choices = [
      { key:'bid_production_execution',name:'\u81ea\u52a8\u7f16\u5236',controller:service.production },
      { key:'bid_tender_execution',name:'\u62db\u6807\u89e3\u8bfb',controller:service.tender },
      { key:'bid_planning_execution',name:'\u7f16\u5199\u89c4\u5212',controller:service.planning },
      { key:'bid_manuscript_execution',name:'\u6807\u4e66\u7f16\u5199',controller:service.manuscript },
    ].filter(goal => {
      const doc = service.documents.get(pid,'bidproposal',goal.key);
      return !!doc && !['completed','cancelled','failed'].includes(JSON.parse(doc.markdown).state);
    });
    const goal = choices[0]?.key === 'bid_production_execution' ? choices[0] : choices.length === 1 ? choices[0] : undefined;
    if (!goal) return choices.length ? '\u5f53\u524d\u6709\u591a\u4e2a\u672a\u5b8c\u6210\u76ee\u6807\uff0c\u8bf7\u5728\u76f8\u5e94\u9636\u6bb5\u70b9\u51fb\u7ee7\u7eed\uff0c\u4ee5\u514d\u542f\u52a8\u9519\u8bef\u4efb\u52a1' : '\u672c\u7248\u6ca1\u6709\u53ef\u7ee7\u7eed\u7684\u5f53\u524d\u76ee\u6807\uff0c\u5df2\u6709\u6210\u679c\u4fdd\u7559\uff1b\u8bf7\u9009\u62e9\u9700\u8981\u5f00\u59cb\u7684\u9636\u6bb5';
    const view = await goal.controller.view(pid);
    try {
      const result = await goal.controller.command(pid,{action:'resume',revision:view.revision,requestId:randomUUID()},principal);
      return '\u5df2\u63d0\u4ea4\u7ee7\u7eed'+goal.name+'\u7684\u6307\u4ee4\u3002\u5f53\u524d\u72b6\u6001\uff1a'+(result.run?.state === 'running' ? '\u7b49\u5f85\u540e\u53f0\u63a8\u8fdb\uff1b\u5df2\u5b8c\u6210\u7ed3\u679c\u4fdd\u7559' : '\u9700\u8981\u6838\u5bf9\u5f85\u529e\uff0c\u4e0d\u4f1a\u81ea\u52a8\u786e\u8ba4\u539f\u6587\u7591\u70b9');
    } catch(error) {
      if (error instanceof WorkbenchError && /[\u3400-\u9fff]/.test(error.message)) return error.message;
      throw error;
    }
  });
}
