// Picks a picture from the phone for a show cover or episode art and turns it
// into what Apple and the server (lib/cover-upload.ts on the website) want: a
// square 3000 × 3000 JPEG. The phone's own crop box lets the user drag and
// zoom the picture inside a square; we centre-crop again in case a platform
// ignores the aspect, then resize (up or down) to exactly 3000 px.
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { ART_MAX_BYTES, ART_PX, ART_QUALITIES, base64Bytes, squareCrop } from "./episode-art";

export async function pickEpisodeArt(): Promise<string | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  if (picked.canceled || !picked.assets?.[0]) return null;
  const asset = picked.assets[0];
  const ctx = ImageManipulator.manipulate(asset.uri);
  if (asset.width && asset.height && asset.width !== asset.height) ctx.crop(squareCrop(asset.width, asset.height));
  ctx.resize({ width: ART_PX, height: ART_PX });
  const image = await ctx.renderAsync();
  // A busy photo can be big at 3000 px, so lower the quality until it fits.
  let uri = "";
  for (const compress of ART_QUALITIES) {
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
    uri = saved.uri;
    if (!saved.base64 || base64Bytes(saved.base64) <= ART_MAX_BYTES) break;
  }
  return uri;
}
