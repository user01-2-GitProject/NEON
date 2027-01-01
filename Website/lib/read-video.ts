// Reads the length and grabs a frame for the picture, in the browser.

const event = (video: HTMLVideoElement, name: string) => new Promise<void>((resolve, reject) => {
  video.addEventListener(name, () => resolve(), { once: true });
  video.addEventListener("error", () => reject(new Error("unreadable")), { once: true });
  setTimeout(() => reject(new Error("slow")), 15000);
});

/** All one colour: the browser had no frame to draw yet. */
function blank(c: CanvasRenderingContext2D, width: number, height: number): boolean {
  const { data } = c.getImageData(0, 0, width, height);
  for (let i = 4; i < data.length; i += 4) {
    if (Math.abs(data[i] - data[0]) + Math.abs(data[i + 1] - data[1]) + Math.abs(data[i + 2] - data[2]) > 24) return false;
  }
  return true;
}

/** `at`: the second to take the picture from. Left out, a tenth of the way in. */
export async function readVideo(file: File, at?: number): Promise<{ duration: number | null; poster: Blob | null }> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  // "metadata" can leave a browser with no picture to draw: the still came out black.
  video.preload = "auto";
  const ready = event(video, "loadedmetadata");
  video.src = url;
  try {
    await ready;
    const duration = Number.isFinite(video.duration) ? Math.round(video.duration) : null;
    let poster: Blob | null = null;
    try {
      const seeked = event(video, "seeked");
      video.currentTime = at ?? Math.min(duration ? duration * 0.1 : 5, 60);
      await seeked;
      if (video.readyState < 2) await event(video, "loadeddata");
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 960 / (video.videoWidth || 960));
      canvas.width = Math.round((video.videoWidth || 960) * scale);
      canvas.height = Math.round((video.videoHeight || 540) * scale);
      const c = canvas.getContext("2d", { willReadFrequently: true });
      // The frame can come a moment after "seeked". Never one that is all one colour: no picture is better.
      for (let tries = 0; c && !poster && tries < 20; tries++) {
        if (tries) await new Promise((done) => setTimeout(done, 100));
        c.drawImage(video, 0, 0, canvas.width, canvas.height);
        if (!blank(c, canvas.width, canvas.height)) poster = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
      }
    } catch {
      poster = null;
    }
    return { duration, poster };
  } catch {
    return { duration: null, poster: null };
  } finally {
    URL.revokeObjectURL(url);
  }
}
