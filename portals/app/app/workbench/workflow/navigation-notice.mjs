/** Keep read/mutation protection without telling a read-only user to save. */
export function navigationNotice(snapshot) {
  if(snapshot.dirty) return '\u8bf7\u5148\u4fdd\u5b58\u6216\u53d6\u6d88\u5f53\u524d\u4fee\u6539';
  if(snapshot.loading) return '\u6b63\u5728\u8bfb\u53d6\u672c\u7248\u5185\u5bb9\uff0c\u8bf7\u7a0d\u5019\u518d\u5207\u6362';
  return '\u5f53\u524d\u64cd\u4f5c\u6b63\u5728\u786e\u8ba4\uff0c\u8bf7\u7a0d\u5019\u518d\u5207\u6362';
}
