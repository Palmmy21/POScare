/**
 * Compress an image in the browser to WebP ≤ maxBytes (default 100KB) before upload.
 * Downscales to maxDim and steps quality down until it fits.
 */
export async function compressToWebp(file: File, maxBytes = 100 * 1024, maxDim = 800): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));

  for (let attempt = 0; attempt < 4; attempt++) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    for (let q = 0.85; q >= 0.4; q -= 0.1) {
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", q));
      if (blob && blob.size <= maxBytes) return blob;
    }
    scale *= 0.75; // still too big → shrink dimensions and retry
  }
  throw new Error("บีบอัดรูปให้ต่ำกว่า 100KB ไม่สำเร็จ ลองใช้รูปที่เล็กลง");
}

/** Downscale a receipt photo to JPEG (long edge ≤ maxDim) and return base64 without the data: prefix. */
export async function receiptToJpegBase64(file: File, maxDim = 1568, quality = 0.8): Promise<{ data: string; mediaType: "image/jpeg"; preview: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL("image/jpeg", quality);
  return { data: url.slice(url.indexOf(",") + 1), mediaType: "image/jpeg", preview: url };
}
