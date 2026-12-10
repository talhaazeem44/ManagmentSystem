// Best-effort automatic crop: trims the flat/uniform background surrounding a photographed
// ID card down to just the card itself. Works by finding where "busy" (high local-contrast)
// pixels start and stop on each axis — real background is usually much flatter than a card
// covered in printed text/photos, so the busy region approximates the card's bounding box.
// Pure canvas pixel math, no model/network dependency — everything stays in the browser.

function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
    });
}

interface Box {
    left: number;
    top: number;
    width: number;
    height: number;
}

function findContentBox(data: Uint8ClampedArray, width: number, height: number): Box | null {
    const gray = new Float32Array(width * height);
    for (let i = 0; i < width * height; i++) {
        gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    }

    const grad = new Float32Array(width * height);
    let sum = 0;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const idx = y * width + x;
            const gx = x + 1 < width ? Math.abs(gray[idx + 1] - gray[idx]) : 0;
            const gy = y + 1 < height ? Math.abs(gray[idx + width] - gray[idx]) : 0;
            const g = gx + gy;
            grad[idx] = g;
            sum += g;
        }
    }

    const mean = sum / grad.length;
    const thresh = Math.max(12, mean * 1.4);

    const rowHits = new Array(height).fill(0);
    const colHits = new Array(width).fill(0);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (grad[y * width + x] > thresh) {
                rowHits[y]++;
                colHits[x]++;
            }
        }
    }

    const minRowHits = Math.max(3, Math.floor(width * 0.04));
    const minColHits = Math.max(3, Math.floor(height * 0.04));

    let top = 0;
    while (top < height && rowHits[top] < minRowHits) top++;
    let bottom = height - 1;
    while (bottom > top && rowHits[bottom] < minRowHits) bottom--;
    let left = 0;
    while (left < width && colHits[left] < minColHits) left++;
    let right = width - 1;
    while (right > left && colHits[right] < minColHits) right--;

    const boxWidth = right - left + 1;
    const boxHeight = bottom - top + 1;
    // If the detected region is almost the whole image (no real background to trim) or
    // suspiciously small (detection likely failed on a low-contrast photo), bail out and
    // let the caller fall back to the original, uncropped image.
    if (boxWidth < width * 0.25 || boxHeight < height * 0.25) return null;
    if (boxWidth > width * 0.97 && boxHeight > height * 0.97) return null;

    const padX = Math.round(boxWidth * 0.03);
    const padY = Math.round(boxHeight * 0.03);
    return {
        left: Math.max(0, left - padX),
        top: Math.max(0, top - padY),
        width: Math.min(width - Math.max(0, left - padX), boxWidth + padX * 2),
        height: Math.min(height - Math.max(0, top - padY), boxHeight + padY * 2),
    };
}

export async function autoCropCardImage(src: string): Promise<string> {
    const img = await loadImage(src);
    const maxDim = 500;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const dw = Math.max(1, Math.round(img.width * scale));
    const dh = Math.max(1, Math.round(img.height * scale));

    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = dw;
    probeCanvas.height = dh;
    const probeCtx = probeCanvas.getContext('2d');
    if (!probeCtx) return src;
    probeCtx.drawImage(img, 0, 0, dw, dh);
    const data = probeCtx.getImageData(0, 0, dw, dh).data;

    const box = findContentBox(data, dw, dh);
    if (!box) return src;

    const scaleBack = 1 / scale;
    const sx = Math.round(box.left * scaleBack);
    const sy = Math.round(box.top * scaleBack);
    const sw = Math.round(box.width * scaleBack);
    const sh = Math.round(box.height * scaleBack);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = sw;
    outCanvas.height = sh;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) return src;
    outCtx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    return outCanvas.toDataURL('image/jpeg', 0.92);
}
