// Reads the length and grabs a frame for the picture, in the browser.
export async function readVideo(file: File): Promise<{ duration: number | null; poster: Blob | null }> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "metadata";
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("unreadable"));
      setTimeout(() => reject(new Error("slow")), 15000);
    });
    const duration = Number.isFinite(video.duration) ? Math.round(video.duration) : null;
    let poster: Blob | null = null;
    try {
      video.currentTime = Math.min(duration ? duration * 0.1 : 5, 60);
      await new Promise<void>((resolve, reject) => {
        video.onseeked = () => resolve();
        setTimeout(() => reject(new Error("slow")), 15000);
      });
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 960 / (video.videoWidth || 960));
      canvas.width = Math.round((video.videoWidth || 960) * scale);
      canvas.height = Math.round((video.videoHeight || 540) * scale);
      canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
      poster = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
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
