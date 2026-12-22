import sharp from "sharp";

const pageWidth = 1700;
const darkThreshold = 170;
const lineThreshold = 190;

async function rawGrey(pipeline) {
  const { data, info } = await pipeline.greyscale().raw().toBuffer({ resolveWithObject: true });
  if (info.channels === 1) return { data, width: info.width, height: info.height };
  const single = Buffer.alloc(info.width * info.height);
  for (let index = 0; index < single.length; index += 1) single[index] = data[index * info.channels];
  return { data: single, width: info.width, height: info.height };
}

const fromRaw = (page) => sharp(page.data, { raw: { width: page.width, height: page.height, channels: 1 } });

async function flattenLighting(page) {
  const background = await rawGrey(sharp(await fromRaw(page).resize({ width: 106 }).blur(4).png().toBuffer()).resize(page.width, page.height, { fit: "fill", kernel: "cubic" }));
  const data = Buffer.alloc(page.data.length);
  for (let index = 0; index < data.length; index += 1) data[index] = Math.min(255, (page.data[index] * 245) / Math.max(60, background.data[index]));
  return { ...page, data };
}

async function estimateSkew(page) {
  const small = await rawGrey(sharp(await fromRaw(page).resize({ width: 850 }).png().toBuffer()));
  const points = [];
  for (let y = 0; y < small.height; y += 1) for (let x = 0; x < small.width; x += 2) if (small.data[y * small.width + x] < 150) points.push(x, y);
  const score = (degrees) => {
    const slope = Math.tan((degrees * Math.PI) / 180);
    const rows = new Float64Array(small.height + 200);
    for (let index = 0; index < points.length; index += 2) {
      const row = Math.round(points[index + 1] - points[index] * slope) + 100;
      if (row >= 0 && row < rows.length) rows[row] += 1;
    }
    return rows.reduce((sum, value) => sum + value * value, 0);
  };
  const search = (center, range, step) => {
    let best = center;
    let bestScore = score(center);
    for (let angle = center - range; angle <= center + range + 1e-9; angle += step) {
      const value = score(angle);
      if (value > bestScore) { bestScore = value; best = angle; }
    }
    return best;
  };
  return search(search(0, 5, 0.5), 0.5, 0.1);
}

export async function preparePage(buffer, { deskew = true } = {}) {
  const base = sharp(buffer).rotate().flatten({ background: "#ffffff" }).resize({ width: pageWidth });
  let page = await flattenLighting(await rawGrey(base));
  const angle = deskew ? await estimateSkew(page) : 0;
  if (Math.abs(angle) >= 0.15) page = await rawGrey(fromRaw(page).rotate(-angle, { background: { r: 255, g: 255, b: 255 } }));
  page.skew = angle;
  page.lines = lineMask(page);
  page.cells = findCells({ ...page, lines: thicken(page.lines, page.width, page.height, 2) });
  page.lineZone = widen(page);
  return page;
}

function lineMask({ data, width, height }) {
  const mask = new Uint8Array(width * height);
  const scan = (outer, inner, minimum, offset) => {
    for (let line = 0; line < outer; line += 1) {
      const before = Math.max(0, line - 1);
      const after = Math.min(outer - 1, line + 1);
      let start = -1;
      let lastDark = -1;
      for (let position = 0; position <= inner; position += 1) {
        const dark = position < inner && (data[offset(line, position)] < lineThreshold
          || data[offset(before, position)] < lineThreshold || data[offset(after, position)] < lineThreshold);
        if (dark) { if (start < 0) start = position; lastDark = position; }
        else if (start >= 0 && (position === inner || position - lastDark > 3)) {
          if (lastDark - start + 1 >= minimum) {
            for (let mark = Math.max(0, start - 5); mark <= Math.min(inner - 1, lastDark + 5); mark += 1) mask[offset(line, mark)] = 1;
          }
          start = -1;
        }
      }
    }
  };
  scan(height, width, Math.round(width * 0.05), (line, position) => line * width + position);
  scan(width, height, Math.round(width * 0.021), (line, position) => position * width + line);
  return mask;
}

function thicken(lines, width, height, radius) {
  const across = new Uint8Array(lines.length);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      if (!lines[row + x]) continue;
      for (let shift = Math.max(0, x - radius); shift <= Math.min(width - 1, x + radius); shift += 1) across[row + shift] = 1;
    }
  }
  const result = new Uint8Array(lines.length);
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      if (!across[y * width + x]) continue;
      for (let shift = Math.max(0, y - radius); shift <= Math.min(height - 1, y + radius); shift += 1) result[shift * width + x] = 1;
    }
  }
  return result;
}

function widen({ lines, width, height }) {
  const margin = 3;
  const zone = new Uint8Array(lines);
  for (let y = margin; y < height - margin; y += 1) {
    for (let x = margin; x < width - margin; x += 1) {
      if (!lines[y * width + x]) continue;
      for (let shift = -margin; shift <= margin; shift += 1) { zone[y * width + x + shift] = 1; zone[(y + shift) * width + x] = 1; }
    }
  }
  return zone;
}

function findCells({ lines, width, height }) {
  const visited = new Uint8Array(lines);
  const stack = new Int32Array(width * height);
  const cells = [];
  for (let seed = 0; seed < visited.length; seed += 1) {
    if (visited[seed]) continue;
    let size = 0;
    let area = 0;
    let left = width, right = 0, top = height, bottom = 0;
    stack[size] = seed; size += 1;
    visited[seed] = 1;
    while (size) {
      size -= 1;
      const index = stack[size];
      const x = index % width;
      const y = (index - x) / width;
      area += 1;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      if (x > 0 && !visited[index - 1]) { visited[index - 1] = 1; stack[size] = index - 1; size += 1; }
      if (x < width - 1 && !visited[index + 1]) { visited[index + 1] = 1; stack[size] = index + 1; size += 1; }
      if (y > 0 && !visited[index - width]) { visited[index - width] = 1; stack[size] = index - width; size += 1; }
      if (y < height - 1 && !visited[index + width]) { visited[index + width] = 1; stack[size] = index + width; size += 1; }
    }
    const boxWidth = right - left + 1;
    const boxHeight = bottom - top + 1;
    const touchesEdge = left === 0 || top === 0 || right === width - 1 || bottom === height - 1;
    if (touchesEdge || boxWidth < 70 || boxHeight < 20) continue;
    cells.push({ left, top, right: right + 1, bottom: bottom + 1, area });
  }
  const contains = (outer, inner) => outer !== inner && inner.left >= outer.left && inner.right <= outer.right && inner.top >= outer.top && inner.bottom <= outer.bottom;
  const size = (cell) => (cell.right - cell.left) * (cell.bottom - cell.top);
  return cells
    .filter((cell) => (cell.area + cells.filter((inner) => contains(cell, inner)).reduce((sum, inner) => sum + size(inner), 0)) / size(cell) >= 0.5)
    .filter((cell, _index, kept) => !kept.some((other) => contains(other, cell)));
}

export function groupRows(cells) {
  const rows = [];
  for (const cell of [...cells].sort((first, second) => first.top - second.top || first.left - second.left)) {
    const row = rows.find((item) => Math.abs(item.top - cell.top) <= 14);
    if (row) row.cells.push(cell);
    else rows.push({ top: cell.top, cells: [cell] });
  }
  return rows.map((row) => row.cells.sort((first, second) => first.left - second.left));
}

// Repeated hatching produces nearly equally spaced strokes on many scan lines.
export function hasRegularHatching(page, cell, masks) {
  let rows = 0;
  for (let y = Math.max(0, Math.ceil(cell.top)); y < Math.min(page.height, cell.bottom); y += 2) {
    const starts = [];
    let previous = false;
    for (let x = Math.max(0, Math.ceil(cell.left)); x < Math.min(page.width, cell.right); x++) {
      const index = y * page.width + x;
      const dark = page.data[index] < darkThreshold && !page.lineZone[index]
        && !masks.some(b => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom);
      if (dark && !previous) starts.push(x);
      previous = dark;
    }
    if (starts.length < 8) continue;
    const gaps = starts.slice(1).map((x, i) => x - starts[i]).sort((a, b) => a - b);
    const median = gaps[Math.floor(gaps.length / 2)];
    if (median >= 5 && gaps.filter(g => Math.abs(g - median) <= 2).length >= gaps.length * 0.8) rows++;
    if (rows >= 6) return true;
  }
  return false;
}

export function inkRatio(page, region, masks = []) {
  const left = Math.max(0, Math.round(region.left));
  const right = Math.min(page.width, Math.round(region.right));
  const top = Math.max(0, Math.round(region.top));
  const bottom = Math.min(page.height, Math.round(region.bottom));
  if (right <= left || bottom <= top) return 0;
  let ink = 0;
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const index = y * page.width + x;
      if (page.data[index] >= darkThreshold || page.lineZone[index]) continue;
      if (masks.some((box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom)) continue;
      ink += 1;
    }
  }
  return ink / ((right - left) * (bottom - top));
}

export async function cropCell(page, cell, { scale = 2 } = {}) {
  let left = cell.right, right = cell.left, top = cell.bottom, bottom = cell.top, count = 0;
  for (let y = cell.top + 3; y < cell.bottom - 3; y += 1) {
    for (let x = cell.left + 3; x < cell.right - 3; x += 1) {
      const index = y * page.width + x;
      if (page.data[index] >= darkThreshold || page.lineZone[index]) continue;
      count += 1;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (count < 12 || right <= left || bottom <= top) return null;
  const area = {
    left: Math.max(cell.left + 2, left - 4), top: Math.max(cell.top + 2, top - 4),
  };
  area.width = Math.min(cell.right - 2, right + 5) - area.left;
  area.height = Math.min(cell.bottom - 2, bottom + 5) - area.top;
  const padding = 24;
  const image = await fromRaw(page).extract(area).resize({ width: Math.round(area.width * scale), kernel: "cubic" })
    .extend({ top: padding, bottom: padding, left: padding, right: padding, background: { r: 255, g: 255, b: 255 } }).withMetadata({ density: 300 }).png().toBuffer();
  return { image, toPage: (box) => ({ left: area.left + (box.x0 - padding) / scale, right: area.left + (box.x1 - padding) / scale, top: area.top + (box.y0 - padding) / scale, bottom: area.top + (box.y1 - padding) / scale }) };
}

export const pageToPng = (page) => fromRaw(page).withMetadata({ density: 200 }).png().toBuffer();

export function readCheckedBox(page, cell) {
  const visited = new Set();
  const boxes = [];
  const candidates = [];
  const isDark = (x, y) => page.data[y * page.width + x] < darkThreshold;
  const isEdge = (x, y) => page.data[y * page.width + x] < lineThreshold;
  for (let y = cell.top + 2; y < cell.bottom - 2; y += 1) {
    for (let x = cell.left + 2; x < cell.right - 2; x += 1) {
      const seed = y * page.width + x;
      if (!isEdge(x, y) || visited.has(seed)) continue;
      const stack = [seed];
      visited.add(seed);
      let left = x, right = x, top = y, bottom = y;
      while (stack.length) {
        const index = stack.pop();
        const px = index % page.width;
        const py = (index - px) / page.width;
        left = Math.min(left, px); right = Math.max(right, px); top = Math.min(top, py); bottom = Math.max(bottom, py);
        for (const [nx, ny] of [[px - 1, py], [px + 1, py], [px, py - 1], [px, py + 1]]) {
          const next = ny * page.width + nx;
          if (nx <= cell.left || nx >= cell.right || ny <= cell.top || ny >= cell.bottom || visited.has(next) || !isEdge(nx, ny)) continue;
          visited.add(next);
          stack.push(next);
        }
      }
      const box = { left, right, top, bottom, width: right - left + 1, height: bottom - top + 1 };
      if (box.width >= 12 && box.width <= 80 && box.height >= 12 && box.height <= 80) candidates.push(box);
      if (box.width >= 12 && box.width <= 60 && box.height >= 12 && box.height <= 60 && box.width / box.height > 0.7 && box.width / box.height < 1.45 && hasSquareOutline(page, box, isEdge)) boxes.push(box);
    }
  }
  // A check mark can extend beyond its outline. Use five intact neighbours
  // to size the sixth border, but still require all four edges and interior ink.
  if (boxes.length === 5) {
    const median = key => boxes.map(b => b[key]).sort((a, b) => a - b)[2];
    const width = median("width"), height = median("height"), column = median("left");
    if (boxes.every(b => Math.abs(b.left - column) <= 5)) {
      for (const b of candidates) {
        if (boxes.includes(b) || b.width < width || b.height < height
          || b.width > width * 1.8 || b.height > height * 1.8 || Math.abs(b.left - column) > width) continue;
        const left = Math.max(b.left, Math.min(column, b.right - width + 1));
        for (let top = b.top; top <= b.bottom - height + 1; top++) {
          const outline = { left, top, width, height, right: left + width - 1, bottom: top + height - 1 };
          if (hasSquareOutline(page, outline, isEdge)) { boxes.push(outline); break; }
        }
      }
    }
  }
  if (boxes.length !== 6) return null;
  const size = boxes.map((box) => box.height).sort((first, second) => first - second)[3];
  const rows = [];
  for (const box of boxes.sort((first, second) => first.top - second.top)) {
    const row = rows.find((item) => Math.abs(item[0].top - box.top) < size * 0.7);
    if (row) row.push(box); else rows.push([box]);
  }
  const ordered = rows.flatMap((row) => row.sort((first, second) => first.left - second.left));
  const fills = ordered.map((box) => {
    const inset = Math.max(3, Math.round(Math.min(box.width, box.height) * 0.22));
    let dark = 0, total = 0;
    for (let y = box.top + inset; y <= box.bottom - inset; y += 1) for (let x = box.left + inset; x <= box.right - inset; x += 1) { total += 1; if (isDark(x, y)) dark += 1; }
    return total ? dark / total : 0;
  });
  const ranked = [...fills].sort((first, second) => second - first);
  if (ranked[0] < 0.12 || ranked[1] > ranked[0] * 0.5) return null;
  return fills.indexOf(ranked[0]) + 1;
}

function hasSquareOutline(page, box, isDark) {
  const depth = Math.max(3, Math.round(box.width * 0.18));
  const coverage = (length, probe) => {
    let covered = 0;
    for (let position = 0; position < length; position += 1) {
      for (let inner = 0; inner < depth; inner += 1) if (probe(position, inner)) { covered += 1; break; }
    }
    return covered / length;
  };
  return coverage(box.width, (position, inner) => isDark(box.left + position, box.top + inner)) > 0.85
    && coverage(box.width, (position, inner) => isDark(box.left + position, box.bottom - inner)) > 0.85
    && coverage(box.height, (position, inner) => isDark(box.left + inner, box.top + position)) > 0.85
    && coverage(box.height, (position, inner) => isDark(box.right - inner, box.top + position)) > 0.85;
}
