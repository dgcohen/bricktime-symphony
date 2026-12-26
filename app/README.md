# Bricktime on a phone

The game itself is the web app one folder up. This wraps it, unchanged, so it can
go to TestFlight and the App Store. Nothing is fetched at run time: the whole game
travels inside the app as one file, so it plays with no connection.

## Before anything else

Two things in [app.json](app.json) are placeholders and must be yours:

| Key | Now | Make it |
| --- | --- | --- |
| `expo.ios.bundleIdentifier` | `com.example.bricktime` | a reverse-domain id you own |
| `expo.android.package` | `com.example.bricktime` | the same |

and in [eas.json](eas.json), `submit.production.ios.ascAppId` is the numeric app
id from App Store Connect, once the app record exists.

## Set up, once

You need [Node](https://nodejs.org) 22.13 or newer, an [Expo](https://expo.dev)
account, and for TestFlight an Apple Developer account.

```sh
cd app
npm install
npx expo install --fix     # pins every package to what this Expo SDK wants
npm install --global eas-cli
eas login
eas build:configure --platform ios
```

## Build the game into the app

Do this from the repository root whenever the game changes. It writes
`app/assets/web/index.html`, the one file the app carries, and that file is
committed, because EAS uploads this folder and builds from it.

```sh
npm run app:html
```

## Try it on your own phone

```sh
cd app
npx expo start          # Expo Go, for a quick look
eas build --platform ios --profile preview    # a real build you can install
```

## Send it to TestFlight

```sh
npm run app:html                                 # from the repository root
cd app
eas build --platform ios --profile production
eas submit --platform ios
```

The build takes a few minutes, and App Store Connect takes about another ten to
process it before it shows up in TestFlight. `eas build --platform ios
--auto-submit` does both in one go.

## What this wrapper adds

Everything else is the web game exactly as it runs in a browser.

- **Sound over the silent switch.** `setAudioModeAsync({ playsInSilentMode: true })`.
  Without it, iOS treats the game like a notification and the ring switch mutes it.
- **Settings and the best score are kept.** A page loaded from a file has nowhere
  of its own to save anything, so [App.js](App.js) puts a stand-in for
  `localStorage` into the page and keeps what it holds on the phone instead. The
  game's own code is untouched: it still just calls `localStorage`.
- **No bouncing, no zooming, no status bar.**

## A word about review

This is a web view in an app, and Apple's guideline 4.2 turns down apps that are
only a repackaged website. What helps here: it plays offline, it is a game rather
than a site, and it uses the phone's audio session. If it is turned down, the
usual answer is to add something only the app can do, such as Game Center scores,
haptics or a home screen widget.
