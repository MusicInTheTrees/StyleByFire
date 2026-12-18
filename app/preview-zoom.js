export function zoomablePreview(src, alt, escape) {
  return `<button type="button" class="preview-zoom-open" data-action="zoom-preview" aria-label="Zoom mannequin preview" aria-haspopup="dialog">
    <img src="${escape(src)}" alt="${escape(alt)}">
    <span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M7 10h6M10 7v6"/></svg>Zoom</span>
  </button>`;
}

export function openPreviewZoom(trigger) {
  const source = trigger.querySelector('img');
  const dialog = document.createElement('dialog');
  dialog.id = 'preview-zoom';
  dialog.setAttribute('aria-label', 'Mannequin preview zoom');
  dialog.innerHTML = `<div class="zoom-toolbar">
    <button class="btn secondary" data-zoom="out" aria-label="Zoom out" title="Zoom out (−)">−</button>
    <output aria-label="Zoom level">100%</output>
    <button class="btn secondary" data-zoom="in" aria-label="Zoom in" title="Zoom in (+)" autofocus>+</button>
    <button class="btn secondary" data-zoom="fit" title="Fit entire outfit (0)">Fit</button>
    <button class="btn secondary" data-zoom="close" aria-label="Close zoom" title="Close zoom (Esc)">×</button>
  </div>
  <div class="zoom-stage"><img draggable="false" hidden><span role="status">Loading preview…</span></div>
  <p class="zoom-hint">Click or pinch to zoom. Drag or use arrow keys to move.</p>`;
  const stage = dialog.querySelector('.zoom-stage');
  const photo = stage.querySelector('img');
  const status = stage.querySelector('[role=status]');
  const level = dialog.querySelector('output');
  const button = action => dialog.querySelector(`[data-zoom="${action}"]`);
  let scale = 1, x = 0, y = 0;
  const limit = (value, extent) => Math.min(extent, Math.max(-extent, value));

  function paint() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!photo.hidden) {
      const fit = Math.min(w / photo.naturalWidth, h / photo.naturalHeight);
      const width = photo.naturalWidth * fit, height = photo.naturalHeight * fit;
      x = limit(x, Math.max(0, (width * scale - w) / 2));
      y = limit(y, Math.max(0, (height * scale - h) / 2));
      photo.style.width = width + 'px';
      photo.style.height = height + 'px';
      photo.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
    }
    level.value = Math.round(scale * 100) + '%';
    const focused = document.activeElement;
    button('out').disabled = button('fit').disabled = photo.hidden || scale === 1;
    button('in').disabled = photo.hidden || scale === 5;
    if (dialog.contains(focused) && focused.disabled) {
      button(photo.hidden ? 'close' : scale === 5 ? 'out' : 'in').focus({preventScroll:true});
    }
    stage.classList.toggle('magnified', scale > 1);
  }

  // Preserve the point under the cursor or between the fingers as the image grows.
  function zoom(next, anchorX = 0, anchorY = 0) {
    if (photo.hidden) return;
    next = Math.max(1, Math.min(5, next));
    x = anchorX - (anchorX - x) * next / scale;
    y = anchorY - (anchorY - y) * next / scale;
    scale = next;
    paint();
  }
  button('in').onclick = () => zoom(scale + .5);
  button('out').onclick = () => zoom(scale - .5);
  button('fit').onclick = () => zoom(1);
  button('close').onclick = () => dialog.close();
  dialog.onkeydown = event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.key) {
      case '+': case '=': zoom(scale + .5); break;
      case '-': zoom(scale - .5); break;
      case '0': zoom(1); break;
      case 'ArrowLeft': x += 50; paint(); break;
      case 'ArrowRight': x -= 50; paint(); break;
      case 'ArrowUp': y += 50; paint(); break;
      case 'ArrowDown': y -= 50; paint(); break;
      default: return;
    }
    event.preventDefault();
  };

  function point(event) {
    const box = stage.getBoundingClientRect();
    return [event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2];
  }
  stage.addEventListener('wheel', event => {
    event.preventDefault();
    zoom(scale * Math.exp(-event.deltaY * (event.deltaMode ? .05 : .002)), ...point(event));
  }, {passive:false});
  const pointers = new Map();
  let tap = false;
  const distance = (a,b) => Math.hypot(a[0]-b[0], a[1]-b[1]);
  stage.onpointerdown = event => {
    if (event.button !== 0 || photo.hidden || pointers.size >= 2) return;
    stage.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, point(event));
    tap = pointers.size === 1;
  };
  stage.onpointermove = event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const next = point(event);
    if (tap && distance(previous, next) < 5) return;
    tap = false;
    pointers.set(event.pointerId, next);
    if (pointers.size === 2) {
      const other = [...pointers.values()].find(p => p !== next);
      zoom(scale * distance(next, other) / Math.max(1, distance(previous, other)), ...other);
    } else {
      x += next[0] - previous[0];
      y += next[1] - previous[1];
      paint();
    }
  };
  stage.onpointerup = event => {
    if (pointers.delete(event.pointerId) && tap) zoom(scale > 1 ? 1 : 2.5, ...point(event));
    tap = false;
  };
  stage.onlostpointercapture = event => pointers.delete(event.pointerId);
  let backdrop = false;
  dialog.onpointerdown = event => { backdrop = event.target === dialog; };
  dialog.onclick = event => { if (backdrop && event.target === dialog) dialog.close(); };
  const observer = new ResizeObserver(paint);
  dialog.onclose = () => {
    observer.disconnect();
    dialog.remove();
    if (trigger.isConnected) trigger.focus({preventScroll:true});
  };
  photo.onload = () => {
    status.hidden = true;
    photo.hidden = false;
    paint();
    if (dialog.open && document.activeElement === button('close')) button('in').focus({preventScroll:true});
  };
  photo.onerror = () => { status.textContent = 'Could not load the image. Close zoom and refresh the preview.'; };
  photo.alt = source.alt;
  document.body.append(dialog);
  dialog.showModal();
  observer.observe(stage);
  paint();
  photo.src = source.currentSrc || source.src;
}
