"use client";
// The public LIVE page: the studio desk saved in the studio editor, shown as a
// still picture above the player. The screens on the desk follow the player
// (on-air badge, episode title, cover art); nothing on it can be moved here.
import { useState } from "react";
import LiveChannelPlayer from "@/components/LiveChannelPlayer";
import type { Studio } from "@/lib/live-studio";
import { StudioStage, type Signal } from "./StudioStage";
import styles from "./live-desk-prototype.module.css";

export default function LiveDeskView({
  studio,
  signedIn,
  isOwner,
  title,
  art,
}: {
  studio: Studio;
  signedIn: boolean;
  isOwner: boolean;
  title?: string;
  art?: string;
}) {
  const [signal, setSignal] = useState<Signal>({ badge: "STANDBY", active: false });
  return (
    <>
      <div className={`${styles.prototype} live-desk-still`} aria-hidden inert>
        <StudioStage
          set={studio}
          selected={-1}
          select={() => {}}
          preview
          snap={false}
          move={() => {}}
          signal={{ ...signal, title: signal.title || title, art: signal.art || art }}
        />
      </div>
      <LiveChannelPlayer signedIn={signedIn} isOwner={isOwner} onSignal={setSignal} />
    </>
  );
}
