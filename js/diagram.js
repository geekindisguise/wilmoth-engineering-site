// Step buttons for the system drawing on /projects/. Without this script every
// step's text is simply visible and the drawing shows the car switched off.
(() => {
  const root = document.getElementById('system');
  if (!root) return;
  const buttons = [...root.querySelectorAll('button[data-step]')];
  const has = (el, attr, step) => el.dataset[attr].split(' ').includes(step);
  const show = step => {
    root.dataset.step = step;
    root.querySelectorAll('[data-on]').forEach(el => el.classList.toggle('on', has(el, 'on', step)));
    root.querySelectorAll('[data-focus]').forEach(el => el.classList.toggle('focus', has(el, 'focus', step)));
    buttons.forEach(b => {
      const open = b.dataset.step === step;
      b.setAttribute('aria-expanded', open);
      document.getElementById(b.getAttribute('aria-controls')).hidden = !open;
    });
  };
  buttons.forEach(b => b.addEventListener('click', () => show(b.dataset.step)));
  root.classList.add('is-ready');
  show('off');
})();
