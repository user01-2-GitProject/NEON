"use client";
import { useRef, useState } from "react";
import LiveChannelPlayer from "@/components/LiveChannelPlayer";
import LiveDeskPrototype from "./LiveDeskPrototype";
import type { Signal } from "./StudioStage";

export default function StudioBroadcast({
  signedIn,
  isOwner,
  title,
  art,
}: {
  signedIn: boolean;
  isOwner: boolean;
  title?: string;
  art?: string;
}) {
  const transport = useRef<{ toggle: () => void }>(null);
  const [signal, setSignal] = useState<Signal>({ badge: "STANDBY", active: false });
  return (
    <>
      <LiveDeskPrototype
        toggle={() => transport.current?.toggle()}
        shared={isOwner}
        signal={{ ...signal, title: signal.title || title, art: signal.art || art }}
      />
      <LiveChannelPlayer signedIn={signedIn} isOwner={isOwner} onSignal={setSignal} transport={transport} />
    </>
  );
}
