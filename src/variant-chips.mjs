// Progressive enhancement: the named textarea remains the form's source of truth.
const raw = document.getElementById('variant-raw');
const editor = document.getElementById('variant-chips');
const input = document.getElementById('variant-input');
const list = document.getElementById('variant-list');
const note = document.getElementById('variant-note');
const label = document.getElementById('variants-label');
if (raw && editor && input && list && note && label) {
  const variants = raw.value.split(/\r?\n/u).map(value => value.trim()).filter(Boolean);
  function sync() {
    raw.value = variants.join('\n');
    list.replaceChildren();
    for (const [index, value] of variants.entries()) {
      const chip = document.createElement('span');
      chip.className = 'variant-chip';
      const text = document.createElement('span');
      text.textContent = value;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'chip-remove';
      remove.setAttribute('aria-label', `Quitar variante ${value}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        variants.splice(index, 1);
        sync();
        input.focus();
      });
      chip.append(text, remove);
      list.append(chip);
    }
  }
  function add(text) {
    const proposed = text.split(/\r?\n/u).map(value => value.trim()).filter(Boolean);
    if (!proposed.length) { input.value = ''; return true; }
    const next = [...variants];
    for (const value of proposed) {
      if (value.length > 128) { note.textContent = 'Cada variante admite hasta 128 caracteres.'; return false; }
      if (!next.some(existing => existing.toLocaleLowerCase() === value.toLocaleLowerCase())) next.push(value);
    }
    if (next.length > 50 || next.join('\n').length > 2000) {
      note.textContent = 'Máximo 50 variantes y 2000 caracteres en total.';
      return false;
    }
    variants.splice(0, variants.length, ...next);
    note.textContent = 'Introduce una variante y pulsa Intro. Quita una con ×.';
    input.value = '';
    sync();
    return true;
  }
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); add(input.value); }
    else if (event.key === 'Backspace' && !input.value && variants.length) {
      event.preventDefault();
      input.value = variants.pop(); sync();
    }
  });
  input.addEventListener('paste', event => {
    const text = event.clipboardData?.getData('text') ?? '';
    if (/[\r\n]/u.test(text)) { event.preventDefault(); add(text); }
  });
  input.addEventListener('blur', () => { if (input.value.trim()) add(input.value); });
  raw.form?.addEventListener('submit', event => {
    if (input.value.trim() && !add(input.value)) { event.preventDefault(); input.focus(); }
  });
  sync();
  raw.hidden = true;
  editor.hidden = false;
  label.htmlFor = input.id;
}
