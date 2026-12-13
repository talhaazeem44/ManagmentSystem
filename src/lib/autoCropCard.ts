// Best-effort automatic crop: trims the background surrounding a photographed ID card down
// to just the card itself. Works by flood-filling inward from the image borders wherever
// neighboring pixels stay close in color (tolerates smooth lighting/shadow gradients across
// a table/desk background) — whatever the fill can't reach is the foreground. The largest
// connected foreground blob is taken as the card, since stray background specks the fill
// couldn't quite reach otherwise would inflate the box. Pure canvas pixel math, no
// model/network dependency — everything stays in the browser, nothing is uploaded.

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

// Sum of abs per-channel difference — a genuine card edge (different material/color) jumps
// by far more than pixel-to-pixel noise or a soft lighting gradient ever does.
const COLOR_TOLERANCE = 34;

function floodFillBackgroundMask(data: Uint8ClampedArray, width: number, height: number): Uint8Array {
    const n = width * height;
    const isBackground = new Uint8Array(n);
    const queue = new Int32Array(n);
    let qHead = 0;
    let qTail = 0;

    const seed = (x: number, y: number) => {
        const i = y * width + x;
        if (!isBackground[i]) {
            isBackground[i] = 1;
            queue[qTail++] = i;
        }
    };

    for (let x = 0; x < width; x++) {
        seed(x, 0);
        seed(x, height - 1);
    }
    for (let y = 0; y < height; y++) {
        seed(0, y);
        seed(width - 1, y);
    }

    while (qHead < qTail) {
        const cur = queue[qHead++];
        const cx = cur % width;
        const cy = (cur - cx) / width;
        const r = data[cur * 4];
        const g = data[cur * 4 + 1];
        const b = data[cur * 4 + 2];

        for (const [nx, ny] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]] as [number, number][]) {
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const ni = ny * width + nx;
            if (isBackground[ni]) continue;
            const dist = Math.abs(data[ni * 4] - r) + Math.abs(data[ni * 4 + 1] - g) + Math.abs(data[ni * 4 + 2] - b);
            if (dist <= COLOR_TOLERANCE) {
                isBackground[ni] = 1;
                queue[qTail++] = ni;
            }
        }
    }

    return isBackground;
}

// Bounding box of ALL foreground pixels via row/column density profiling — not restricted to
// one connected blob. A real card's own high-contrast content (header text, a QR code, a
// signature, a footer line) is naturally scattered and disconnected, so requiring a single
// connected component threw all of it away as individually "too small" whenever the card's
// own background happened to blend into the surrounding surface (very common: a light card on
// a light table under real lighting/JPEG compression — the plain parts of the card then flood-
// fill as background right along with the table, leaving only the scattered printed marks as
// "foreground"). A row/column still needs more than a token number of foreground pixels to
// count, which keeps a lone fabric speck near the border from skewing the box.
function profileForegroundBox(mask: Uint8Array, width: number, height: number): Box | null {
    const rowCounts = new Array(height).fill(0);
    const colCounts = new Array(width).fill(0);
    let total = 0;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (!mask[y * width + x]) {
                rowCounts[y]++;
                colCounts[x]++;
                total++;
            }
        }
    }
    if (total < width * height * 0.01) return null; // essentially nothing detected

    const minRowHits = Math.max(2, Math.floor(width * 0.015));
    const minColHits = Math.max(2, Math.floor(height * 0.015));

    let top = 0;
    while (top < height && rowCounts[top] < minRowHits) top++;
    let bottom = height - 1;
    while (bottom > top && rowCounts[bottom] < minRowHits) bottom--;
    let left = 0;
    while (left < width && colCounts[left] < minColHits) left++;
    let right = width - 1;
    while (right > left && colCounts[right] < minColHits) right--;

    if (top >= bottom || left >= right) return null;
    return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

export async function autoCropCardImage(src: string): Promise<string> {
    const img = await loadImage(src);
    // naturalWidth/naturalHeight are the image's real pixel dimensions — unlike .width/.height,
    // they can't be thrown off by any CSS or layout the element happens to pick up, and using
    // them consistently for both the downscale and the upscale-back keeps the two in exact sync.
    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;
    const maxDim = 600;
    const scale = Math.min(1, maxDim / Math.max(naturalWidth, naturalHeight));
    const dw = Math.max(1, Math.round(naturalWidth * scale));
    const dh = Math.max(1, Math.round(naturalHeight * scale));

    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = dw;
    probeCanvas.height = dh;
    const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });
    if (!probeCtx) return src;
    probeCtx.drawImage(img, 0, 0, dw, dh);
    const data = probeCtx.getImageData(0, 0, dw, dh).data;

    const backgroundMask = floodFillBackgroundMask(data, dw, dh);
    const box = profileForegroundBox(backgroundMask, dw, dh);
    if (!box) return src;

    // Nothing meaningful to trim — the foreground already fills basically the whole frame.
    if (box.width > dw * 0.97 && box.height > dh * 0.97) return src;

    const padX = Math.round(box.width * 0.025);
    const padY = Math.round(box.height * 0.025);
    const left = Math.max(0, box.left - padX);
    const top = Math.max(0, box.top - padY);
    const right = Math.min(dw - 1, box.left + box.width - 1 + padX);
    const bottom = Math.min(dh - 1, box.top + box.height - 1 + padY);

    const scaleBack = 1 / scale;
    // Hard-clamp against the image's actual pixel bounds no matter what the math above produced —
    // a source rectangle that overruns the image leaves the uncovered part of the destination
    // canvas transparent, and canvas-to-JPEG export flattens transparency to solid BLACK, which
    // is exactly the broken half-black card this guards against.
    const sx = Math.min(naturalWidth - 1, Math.max(0, Math.round(left * scaleBack)));
    const sy = Math.min(naturalHeight - 1, Math.max(0, Math.round(top * scaleBack)));
    const sw = Math.max(1, Math.min(naturalWidth - sx, Math.round((right - left + 1) * scaleBack)));
    const sh = Math.max(1, Math.min(naturalHeight - sy, Math.round((bottom - top + 1) * scaleBack)));

    const outCanvas = document.createElement('canvas');
    outCanvas.width = sw;
    outCanvas.height = sh;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) return src;
    // Belt-and-braces: paint white first so any sliver the draw below doesn't cover (rounding at
    // the very edge of the image) exports as a harmless white margin, never black.
    outCtx.fillStyle = '#ffffff';
    outCtx.fillRect(0, 0, sw, sh);
    outCtx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    return outCanvas.toDataURL('image/jpeg', 0.92);
}
