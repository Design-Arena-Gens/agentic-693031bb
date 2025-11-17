'use strict';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const fileInput = $('#fileInput');
const dropzone = $('#dropzone');
const queueEl = $('#queue');
const cropImage = $('#cropImage');
const formatEl = $('#format');
const widthEl = $('#width');
const heightEl = $('#height');
const lockAspectEl = $('#lockAspect');
const qualityEl = $('#quality');
const qValEl = $('#qVal');
const enableCropBtn = $('#enableCrop');
const resetCropBtn = $('#resetCrop');
const processBtn = $('#process');
const downloadAllBtn = $('#downloadAll');
const clearBtn = $('#clear');
const resultsEl = $('#results');
const origMetaEl = $('#origMeta');
const outMetaEl = $('#outMeta');

let cropper = null;
let aspectRatio = null; // computed from first image unless lock disabled

/** @type {Array<{file: File, blob?: Blob, img?: HTMLImageElement, name: string, origW?: number, origH?: number}>} */
let items = [];

function readableBytes(bytes) {
  if (!Number.isFinite(bytes)) return '?';
  const units = ['B','KB','MB','GB'];
  let i = 0; while (bytes >= 1024 && i < units.length - 1) { bytes /= 1024; i++; }
  return `${bytes.toFixed( (i === 0) ? 0 : 2)} ${units[i]}`;
}

function extForMime(mime) {
  switch (mime) {
    case 'image/jpeg': return 'jpg';
    case 'image/png': return 'png';
    case 'image/webp': return 'webp';
    case 'application/pdf': return 'pdf';
    default: return 'bin';
  }
}

function setCropSource(src) {
  cropImage.src = src;
  cropImage.style.maxHeight = '420px';
}

function destroyCropper() {
  if (cropper) { cropper.destroy(); cropper = null; }
}

function ensureCropper() {
  if (!cropImage.src) return;
  if (cropper) return cropper;
  cropper = new Cropper(cropImage, {
    viewMode: 1,
    dragMode: 'move',
    autoCrop: true,
    aspectRatio: lockAspectEl.checked && aspectRatio ? aspectRatio : NaN,
    background: false,
    zoomOnWheel: true,
  });
  return cropper;
}

async function decodeFileToImage(file) {
  let working = file;
  const lower = file.name.toLowerCase();
  if (file.type === 'image/heic' || file.type === 'image/heif' || lower.endsWith('.heic') || lower.endsWith('.heif')) {
    try {
      // Convert HEIC/HEIF to JPEG for editing
      const out = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.95 });
      working = out instanceof Blob ? out : out[0];
    } catch (e) {
      console.warn('HEIC conversion failed:', e);
      throw new Error('Failed to convert HEIC/HEIF image');
    }
  }
  const img = new Image();
  img.decoding = 'async';
  img.crossOrigin = 'anonymous';
  const url = URL.createObjectURL(working);
  try {
    await new Promise((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = reject;
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
  return { blob: working, img };
}

function updateQueueUI() {
  queueEl.innerHTML = '';
  items.forEach((it, idx) => {
    const li = document.createElement('li');
    const left = document.createElement('div');
    const right = document.createElement('div');
    left.innerHTML = `<strong>${it.name}</strong><div class="meta">${it.origW || '?'}?${it.origH || '?'} ? ${readableBytes(it.file.size)}</div>`;
    const del = document.createElement('button');
    del.className = 'btn';
    del.textContent = 'Remove';
    del.addEventListener('click', () => { items.splice(idx, 1); updateQueueUI(); resultsEl.innerHTML=''; if (idx===0) { destroyCropper(); setCropSource(''); origMetaEl.textContent='?'; } });
    right.appendChild(del);
    li.appendChild(left);
    li.appendChild(right);
    queueEl.appendChild(li);
  });
}

async function handleFiles(fileList) {
  const files = Array.from(fileList);
  for (const file of files) {
    if (!file.type.startsWith('image/') && !/\.(heic|heif)$/i.test(file.name)) continue;
    const entry = { file, name: file.name };
    try {
      const { blob, img } = await decodeFileToImage(file);
      entry.blob = blob;
      entry.img = img;
      entry.origW = img.naturalWidth;
      entry.origH = img.naturalHeight;
      if (items.length === 0) {
        aspectRatio = img.naturalWidth / img.naturalHeight;
        setCropSource(img.src);
        origMetaEl.textContent = `${img.naturalWidth}?${img.naturalHeight} ? ${readableBytes(file.size)}`;
      }
      items.push(entry);
    } catch (e) {
      console.error(e);
      alert(`${file.name}: ${e.message || e}`);
    }
  }
  updateQueueUI();
}

fileInput.addEventListener('change', (e) => handleFiles(e.target.files));

// Drag & drop
['dragenter','dragover'].forEach(ev => dropzone.addEventListener(ev, (e) => {
  e.preventDefault(); e.stopPropagation(); dropzone.classList.add('drag');
}));
['dragleave','drop'].forEach(ev => dropzone.addEventListener(ev, (e) => {
  e.preventDefault(); e.stopPropagation(); dropzone.classList.remove('drag');
}));
dropzone.addEventListener('drop', (e) => {
  const dt = e.dataTransfer; if (dt && dt.files) handleFiles(dt.files);
});

// Controls
qualityEl.addEventListener('input', () => { qValEl.textContent = qualityEl.value; });
lockAspectEl.addEventListener('change', () => {
  if (cropper) { cropper.setAspectRatio(lockAspectEl.checked && aspectRatio ? aspectRatio : NaN); }
});

enableCropBtn.addEventListener('click', () => {
  ensureCropper();
});

resetCropBtn.addEventListener('click', () => {
  if (cropper) cropper.reset();
});

clearBtn.addEventListener('click', () => {
  items = [];
  resultsEl.innerHTML = '';
  updateQueueUI();
  destroyCropper();
  setCropSource('');
  origMetaEl.textContent = '?';
  outMetaEl.textContent = '?';
  fileInput.value = '';
});

function computeTargetSize(origW, origH) {
  const w = parseInt(widthEl.value, 10);
  const h = parseInt(heightEl.value, 10);
  if (Number.isFinite(w) && Number.isFinite(h)) return { w, h };
  if (Number.isFinite(w) && !Number.isFinite(h)) return { w, h: Math.round(w / (origW / origH)) };
  if (!Number.isFinite(w) && Number.isFinite(h)) return { w: Math.round(h * (origW / origH)), h };
  return { w: origW, h: origH };
}

async function renderToBlob(sourceImg, mime, quality) {
  // Prefer cropper canvas if active for first image
  let canvas;
  if (cropper && sourceImg === items[0].img) {
    canvas = cropper.getCroppedCanvas({
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
    });
  } else {
    canvas = document.createElement('canvas');
    canvas.width = sourceImg.naturalWidth;
    canvas.height = sourceImg.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(sourceImg, 0, 0);
  }

  // Resize if needed
  const { w: targetW, h: targetH } = computeTargetSize(canvas.width, canvas.height);
  let outCanvas = canvas;
  if (targetW !== canvas.width || targetH !== canvas.height) {
    outCanvas = document.createElement('canvas');
    outCanvas.width = Math.max(1, targetW);
    outCanvas.height = Math.max(1, targetH);
    const ctx2 = outCanvas.getContext('2d');
    ctx2.imageSmoothingEnabled = true;
    ctx2.imageSmoothingQuality = 'high';
    ctx2.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, outCanvas.width, outCanvas.height);
  }

  const blob = await new Promise((resolve) => outCanvas.toBlob(resolve, mime, quality));
  return { blob, width: outCanvas.width, height: outCanvas.height };
}

async function processItems() {
  if (items.length === 0) return;
  const mime = formatEl.value;
  const quality = parseFloat(qualityEl.value);
  resultsEl.innerHTML = '';

  // If PDF requested, bundle into single document
  if (mime === 'application/pdf') {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: 'px', compress: true });
    let first = true;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const { blob, width, height } = await renderToBlob(it.img, 'image/jpeg', quality);
      const dataUrl = await blobToDataURL(blob);

      const pageW = Math.min(1200, width);
      const scale = pageW / width;
      const pageH = Math.round(height * scale);

      if (!first) pdf.addPage([pageW, pageH]);
      else pdf.setPage(1);
      first = false;

      pdf.deletePage(pdf.getNumberOfPages()); // ensure current page matches size
      pdf.addPage([pageW, pageH]);
      pdf.addImage(dataUrl, 'JPEG', 0, 0, pageW, pageH);
    }

    const pdfBlob = pdf.output('blob');
    const url = URL.createObjectURL(pdfBlob);
    const card = document.createElement('div');
    card.className = 'card';
    const a = document.createElement('a');
    a.href = url;
    a.download = `images.pdf`;
    a.textContent = 'Download PDF';
    const note = document.createElement('div');
    note.className = 'meta';
    note.textContent = `PDF containing ${items.length} page(s)`;
    card.appendChild(a);
    card.appendChild(note);
    resultsEl.appendChild(card);
    outMetaEl.textContent = 'PDF ready';
    return;
  }

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const { blob, width, height } = await renderToBlob(it.img, mime, quality);
    const url = URL.createObjectURL(blob);
    const img = document.createElement('img');
    img.src = url;

    const card = document.createElement('div');
    card.className = 'card';
    card.appendChild(img);

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `${width}?${height} ? ${extForMime(mime).toUpperCase()} ? ${readableBytes(blob.size)}`;

    const a = document.createElement('a');
    a.href = url;
    a.download = `${stripExt(it.name)}.${extForMime(mime)}`;
    a.className = 'btn';
    a.textContent = 'Download';

    card.appendChild(meta);
    card.appendChild(a);
    resultsEl.appendChild(card);

    if (i === 0) {
      outMetaEl.textContent = `${width}?${height} ? ${readableBytes(blob.size)}`;
    }
  }
}

function stripExt(name) {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(0, i) : name;
}

function blobToDataURL(blob) {
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.readAsDataURL(blob);
  });
}

processBtn.addEventListener('click', () => { processItems(); });

downloadAllBtn.addEventListener('click', () => {
  const links = resultsEl.querySelectorAll('a[download]');
  links.forEach((a, idx) => setTimeout(() => a.click(), idx * 200));
});

// Initial state
qValEl.textContent = qualityEl.value;

// Expose for debugging
window.__app = { items };
