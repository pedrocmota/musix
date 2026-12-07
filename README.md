# Musix

The Realtek Audio Console karaoke, on any sound card.

<p align="center">
  <img src="readme/banner.png" alt="Musix" width="520">
</p>

The Realtek Audio Console has a karaoke mode that removes the vocals from a song and lets you change its key. It only exists on PCs with a Realtek chip. Musix brings the same effect to any output on Windows, like a USB headset, Bluetooth headphones or your monitor's speakers.

It works on everything you play on that output, whether it's Spotify, YouTube or a game.

## Features

- Remove the vocals from the song
- Raise or lower the key by up to 4 semitones, without changing the speed
- Separate settings for each output
- Volume and balance control

Vocal removal works best on studio recordings. On live songs, or vocals with a lot of reverb, some of the voice may remain.

## Installation

Download the installer from [Releases](https://github.com/pedrocmota/musix/releases) and run it. Open Musix, choose your output at the top, click **Install** and turn on **Enabled**. Windows will ask for administrator permission.

Requires Windows 10 or 11, 64-bit.

## Things to know

- *Audio enhancements* must be turned on for that output in the Windows sound settings.
- Bluetooth headsets lose the effect while they are in call mode.
- Updating the sound driver removes Musix from the output. Just install it again.
- Before uninstalling the app, click **Uninstall** on each output.
- If you lose sound after installing, restart the PC.

## How it works

Musix is an APO, a plugin that Windows loads into its audio engine. The audio processing was ported from Realtek's driver.

To build it you need Rust, Node and the Visual Studio Build Tools:

```bat
scripts\build-apo.cmd
npm install
npm run tauri build
```
