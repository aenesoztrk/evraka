import sharp from "sharp";

// Taranmış sayfayı OCR'a hazırlar: boyutu eşitler, eğikliği düzeltir, gölgeyi temizler ve tablo hücrelerini bulur.
const pageWidth = 1700;
const darkThreshold = 170;

async function rawGrey(pipeline) {
  const { data, info } = await pipeline.greyscale().raw().toBuffer({ resolveWithObject: true });
  if (info.channels === 1) return { data, width: info.width, height: info.height };
  const single = Buffer.alloc(info.width * info.height);
  for (let index = 0; index < single.length; index += 1) single[index] = data[index * info.channels];
  return { data: single, width: info.width, height: info.height };
}

const fromRaw = (page) => sharp(page.data, { raw: { width: page.width, height: page.height, channels: 1 } });

/** Her bölgeyi kendi arka plan parlaklığına bölerek telefon fotoğraflarındaki gölgeyi giderir. */
async function flattenLighting(page) {
  const background = await rawGrey(sharp(await fromRaw(page).resize({ width: 106 }).blur(4).png().toBuffer()).resize(page.width, page.height, { fit: "fill", kernel: "cubic" }));
  const data = Buffer.alloc(page.data.length);
  for (let index = 0; index < data.length; index += 1) data[index] = Math.min(255, (page.data[index] * 245) / Math.max(60, background.data[index]));
  return { ...page, data };
}

/** Satırların en belirgin göründüğü açıyı arar (yatay izdüşüm yöntemi). */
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
  page.cells = findCells(page);
  page.lineZone = widen(page);
  return page;
}

/** Uzun yatay ve dikey koyu çizgileri (tablo kenarları) işaretler. */
function lineMask({ data, width, height }) {
  const mask = new Uint8Array(width * height);
  const scan = (outer, inner, minimum, offset) => {
    for (let line = 0; line < outer; line += 1) {
      let start = -1;
      let lastDark = -1;
      for (let position = 0; position <= inner; position += 1) {
        const dark = position < inner && data[offset(line, position)] < darkThreshold;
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

/** Çizgi kenarlarındaki yumuşatılmış pikseller mürekkep sayılmasın diye maskeyi 3 piksel genişletir. */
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

/** Çizgilerle çevrili kapalı alanları (hücreleri) bulur; birleştirilmiş hücreler kendiliğinden tek alan olur. */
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
    if (touchesEdge || boxWidth < 70 || boxHeight < 28) continue;
    cells.push({ left, top, right: right + 1, bottom: bottom + 1, area });
  }
  const contains = (outer, inner) => outer !== inner && inner.left >= outer.left && inner.right <= outer.right && inner.top >= outer.top && inner.bottom <= outer.bottom;
  // Kaşe çerçevesi gibi başka bir hücrenin içindeki kutular ayrı hücre sayılmaz.
  const size = (cell) => (cell.right - cell.left) * (cell.bottom - cell.top);
  return cells
    .filter((cell) => (cell.area + cells.filter((inner) => contains(cell, inner)).reduce((sum, inner) => sum + size(inner), 0)) / size(cell) >= 0.5)
    .filter((cell, _index, kept) => !kept.some((other) => contains(other, cell)));
}

/** Hücreleri yukarıdan aşağıya satırlara, satır içinde soldan sağa dizer. */
export function groupRows(cells) {
  const rows = [];
  for (const cell of [...cells].sort((first, second) => first.top - second.top || first.left - second.left)) {
    const row = rows.find((item) => Math.abs(item.top - cell.top) <= 14);
    if (row) row.cells.push(cell);
    else rows.push({ top: cell.top, cells: [cell] });
  }
  return rows.map((row) => row.cells.sort((first, second) => first.left - second.left));
}

/** Bölgedeki koyu piksel oranı; tablo çizgileri ve maskelenen kutular sayılmaz. */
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

/** Hücredeki mürekkebi çevreleyen alanı kesip OCR için büyütür. Boş hücrede null döner. */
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

/** Numaralı küçük kareleri bulur ve içi en dolu olanın sırasını (1–6) döndürür; emin değilse null. */
export function readCheckedBox(page, cell) {
  const visited = new Set();
  const boxes = [];
  const isDark = (x, y) => page.data[y * page.width + x] < darkThreshold;
  for (let y = cell.top + 2; y < cell.bottom - 2; y += 1) {
    for (let x = cell.left + 2; x < cell.right - 2; x += 1) {
      const seed = y * page.width + x;
      if (!isDark(x, y) || visited.has(seed)) continue;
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
          if (nx <= cell.left || nx >= cell.right || ny <= cell.top || ny >= cell.bottom || visited.has(next) || !isDark(nx, ny)) continue;
          visited.add(next);
          stack.push(next);
        }
      }
      const box = { left, right, top, bottom, width: right - left + 1, height: bottom - top + 1 };
      if (box.width >= 12 && box.width <= 60 && box.height >= 12 && box.height <= 60 && box.width / box.height > 0.7 && box.width / box.height < 1.45 && hasSquareOutline(page, box, isDark)) boxes.push(box);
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
  // Tek bir kutu belirgin biçimde dolu olmalı; hiç ya da birden fazla işaret varsa tahmin yürütülmez.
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
