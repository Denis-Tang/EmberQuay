// Install before app.ready, including for secondary and update smoke processes.
export function guardSmokeAudio(app, args) {
  if (!args.hidden) return;
  app.commandLine.appendSwitch('mute-audio');
  if (!app.commandLine.hasSwitch('mute-audio')) throw new Error('Smoke audio guard unavailable');
  app.on('web-contents-created', (_, contents) => {
    const verify = () => {
      if (!contents.isAudioMuted()) {
        contents.setAudioMuted(true);
        app.exit(1);
      }
    };
    contents.setAudioMuted(true);
    verify();
    contents.on('audio-state-changed', verify);
    contents.on('did-start-navigation', verify);
  });
}
