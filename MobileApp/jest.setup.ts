// Native audio and file modules don't exist under Jest; give screens inert stand-ins.
jest.mock("expo-audio", () => {
  const player = {
    replace: jest.fn(),
    play: jest.fn(),
    pause: jest.fn(),
    seekTo: jest.fn(async () => {}),
    setPlaybackRate: jest.fn(),
    setActiveForLockScreen: jest.fn(),
    updateLockScreenMetadata: jest.fn(),
  };
  return {
    setAudioModeAsync: jest.fn(async () => {}),
    useAudioPlayer: () => player,
    useAudioPlayerStatus: () => ({ playing: false, currentTime: 0, duration: 0, didJustFinish: false }),
  };
});
jest.mock("expo-file-system", () => {
  class FakeFile {
    exists = false;
    textSync() {
      return "{}";
    }
    writeSync() {}
    delete() {}
  }
  class FakeDirectory {
    exists = false;
    create() {}
  }
  return { File: FakeFile, Directory: FakeDirectory, Paths: { document: "/doc" } };
});
