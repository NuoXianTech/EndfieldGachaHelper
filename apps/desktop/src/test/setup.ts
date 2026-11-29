// jsdom has no scrolling layout; Radix scrolls the focused option in real browsers.
if (typeof HTMLElement !== 'undefined' && !HTMLElement.prototype.scrollIntoView) {
  HTMLElement.prototype.scrollIntoView = () => {};
}
