/** Open the host's dedicated version editor after preserving pending work. */
export function configurationButton(bridge, before = async () => {}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = "\u8c03\u6574\u7248\u672c\u914d\u7f6e";
  button.onclick = async () => {
    button.disabled = true;
    try {
      await before();
      await bridge.configure();
    } catch (error) {
      button.textContent = error.message;
    } finally { button.disabled = false; }
  };
  return button;
}
