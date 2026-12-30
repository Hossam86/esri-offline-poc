import {watch} from '@arcgis/core/core/reactiveUtils.js';
import Point from '@arcgis/core/geometry/Point.js';

export function addStreetLabels(view, streets) {
  const labels = document.createElement('div');
  labels.className = 'street-labels';
  labels.setAttribute('aria-hidden', 'true');
  view.container.append(labels);

  const segments = [];
  for (const {attributes, geometry} of streets) {
    if (!attributes.name || attributes.name === 'Unnamed street') continue;
    for (const path of geometry.paths) {
      for (let i = 1; i < path.length; i++) {
        const [x, y] = path[i - 1];
        const [nextX, nextY] = path[i];
        segments.push({
          name: attributes.name,
          start: new Point({x, y, spatialReference: {wkid: 4326}}),
          end: new Point({x: nextX, y: nextY, spatialReference: {wkid: 4326}})
        });
      }
    }
  }

  let frame;
  const handle = watch(() => [view.extent, view.width, view.height], () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const candidates = new Map();
      for (const {name, start, end} of segments) {
        const a = view.toScreen(start);
        const b = view.toScreen(end);
        if (!a || !b) continue;
        const x = (a.x + b.x) / 2;
        const y = (a.y + b.y) / 2;
        const width = name.length * 6 + 12;
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        if (x < 50 + width / 2 || x > view.width - width / 2 || y < 24 || y > view.height - 34 ||
            length < 30 || length <= (candidates.get(name)?.length ?? 0)) continue;
        let angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
        if (angle > 90) angle -= 180;
        if (angle < -90) angle += 180;
        candidates.set(name, {name, x, y, angle, length, width});
      }

      const placed = [];
      const fragment = document.createDocumentFragment();
      for (const label of [...candidates.values()].sort((a, b) => b.length - a.length)) {
        const {name, x, y, angle, width} = label;
        const mostlyVertical = Math.abs(angle) > 55;
        const halfWidth = mostlyVertical ? 10 : width / 2;
        const halfHeight = mostlyVertical ? width / 2 : 10;
        const box = {left: x - halfWidth, right: x + halfWidth, top: y - halfHeight, bottom: y + halfHeight};
        if (placed.some(other => box.left < other.right && box.right > other.left &&
          box.top < other.bottom && box.bottom > other.top)) continue;
        placed.push(box);
        const text = document.createElement('span');
        text.textContent = name;
        text.style.left = x + 'px';
        text.style.top = y + 'px';
        text.style.transform = 'translate(-50%, -50%) rotate(' + angle + 'deg)';
        fragment.append(text);
      }
      labels.replaceChildren(fragment);
    });
  }, {initial: true});

  view.addHandles({remove() {
    handle.remove();
    cancelAnimationFrame(frame);
    labels.remove();
  }});
}
