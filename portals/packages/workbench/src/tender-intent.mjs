/** Only explicit goal commands are executable. Source text and quoted snippets remain data. */
export function tenderIntent(message) {
  if(typeof message!=='string')return undefined;
  const s=message.trim().replace(/[\u3002\uff01!]+$/,'');
  if(/^(?:\u8bf7|\u5e2e\u6211|\u8bf7\u5e2e\u6211)?(?:\u5f00\u59cb|\u5b8c\u6210|\u81ea\u52a8\u5b8c\u6210)(?:\u672c\u7248)?(?:\u62db\u6807\u6587\u4ef6\u89e3\u8bfb|\u62db\u6807\u89e3\u8bfb|\u89e3\u8bfb)(?:(?:\u53ca|\u4e0e|\u5e76|\u548c)\u9700\u6c42\u6574\u7406)?$/.test(s))return 'start';
  if(/^(?:\u8bf7)?\u6682\u505c(?:\u672c\u7248)?(?:\u62db\u6807)?\u89e3\u8bfb$/.test(s))return 'pause';
  if(/^(?:\u8bf7)?\u7ee7\u7eed(?:\u672c\u7248)?(?:\u62db\u6807)?\u89e3\u8bfb$/.test(s))return 'resume';
  if(/^(?:\u8bf7)?\u53d6\u6d88(?:\u672c\u7248)?(?:\u62db\u6807)?\u89e3\u8bfb$/.test(s))return 'cancel';
  return undefined;
}
