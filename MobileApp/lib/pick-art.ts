// Picks a picture from the phone for episode art and turns it into what the
// server accepts (lib/cover-upload.ts on the website): a square JPEG, 1400 px.
// The user crops to a square in the picker; we centre-crop again in case a
// platform ignores the aspect, then resize (up or down) to exactly 1400 px.
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { ART_PX, squareCrop } from "./episode-art";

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
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  return saved.uri;
}
