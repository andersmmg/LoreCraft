let pressedButton = 0;
let watching = false;

function watchPresses() {
  if (watching) return;
  watching = true;
  window.addEventListener("mousedown", (event) => (pressedButton = event.button), true);
  window.addEventListener("click", () => (pressedButton = 0));
}

export function isPrimaryClick(event: { button: number }): boolean {
  watchPresses();
  return event.button === 0 && pressedButton === 0;
}
