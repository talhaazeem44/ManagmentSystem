// Rotates a data URL 90° clockwise or counter-clockwise via canvas — used for ID photos that
// come in sideways or upside-down. Pure client-side, same as the auto-crop/manual-crop paths.

function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
    });
}

export async function rotateImage90(src: string, direction: 'cw' | 'ccw'): Promise<string> {
    const img = await loadImage(src);
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;

    const canvas = document.createElement('canvas');
    // Width/height swap on a 90° turn.
    canvas.width = h;
    canvas.height = w;
    const ctx = canvas.getContext('2d');
    if (!ctx) return src;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, h, w);
    ctx.translate(h / 2, w / 2);
    ctx.rotate((direction === 'cw' ? 90 : -90) * (Math.PI / 180));
    ctx.drawImage(img, -w / 2, -h / 2, w, h);

    return canvas.toDataURL('image/jpeg', 0.92);
}
