// Turns any JPG or PNG someone uploads into a cover Apple will take: a square
// RGB picture between 1400 and 3000 pixels wide. A picture that already meets
// the rules is stored exactly as uploaded. Anything else (not square, too
// small, too big, print colours) is cropped to the middle square, resized and
// saved as a JPG, so people never have to match Apple's numbers themselves.
import { encode as encodeJpeg } from "jpeg-js";
import { checkCover, imageInfo, COVER_MIN_PX, COVER_MAX_PX, type ImageInfo } from "@/lib/cover-upload";
import { resizeSquare, toRgba } from "@/lib/cover-generate";

/** Uploads can be larger than the stored cover; they're shrunk before storing. */
export const UPLOAD_MAX_BYTES = 15 * 1024 * 1024;
/** The side a fitted cover gets when the picture is smaller or larger than Apple allows. */
export const FITTED_PX = 2048;

export type FittedCover = { bytes: Buffer; contentType: ImageInfo["contentType"]; fitted: boolean };

export function fitCover(buf: Buffer): FittedCover | { error: string } {
  if (!buf.length) return { error: "That file is empty. Pick your cover picture again." };
  if (buf.length > UPLOAD_MAX_BYTES) {
    return { error: "That picture is over 15 MB. Pick a smaller one and try again." };
  }
  const info = imageInfo(buf);
  if (!info) return { error: "That isn't a JPG or PNG picture. Save it as one of those and try again." };
  const ok = checkCover(buf);
  if (!("error" in ok)) return { bytes: buf, contentType: ok.contentType, fitted: false };

  try {
    const src = toRgba(buf);
    const side = Math.min(src.width, src.height);
    // Keep the picture's own size when it's already inside Apple's range;
    // otherwise scale it into the range.
    const size = side >= COVER_MIN_PX && side <= COVER_MAX_PX ? side : side < COVER_MIN_PX ? COVER_MIN_PX : FITTED_PX;
    const crop = { x: (src.width - side) / 2, y: (src.height - side) / 2, side };
    const data = resizeSquare(src, size, crop);
    const bytes = Buffer.from(encodeJpeg({ width: size, height: size, data }, 90).data);
    return { bytes, contentType: "image/jpeg", fitted: true };
  } catch {
    return { error: "We couldn't read that picture. Save it as a JPG and try again." };
  }
}
