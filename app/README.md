# Bricktime on a phone

The game itself is the web app one folder up. This wraps it, unchanged, so it can
go to TestFlight and the App Store. Nothing is fetched at run time: the whole game
travels inside the app as one file, so it plays with no connection.

The app is `io.github.dgcohen.bricktime`, on Expo SDK 58. Dependencies are
installed and pinned, and `npx expo-doctor` passes all 20 checks.

## What is left to do

Only the steps that need your accounts. You need an [Expo](https://expo.dev)
account and, for TestFlight, an Apple Developer account.

```sh
cd app
eas login
eas init            # creates the EAS project and writes its id into app.json
```

## Whenever the game changes

Run this from the repository root, then commit what it writes. It rebuilds
`app/assets/web/index.html`, the one file the app carries. **It has to be
committed**: EAS builds from what git has, not from what is on your disk.

```sh
npm run app:html
```

## Send it to TestFlight

```sh
cd app
eas build --platform ios --profile production
eas submit --platform ios
```

The first `eas submit` asks for your Apple ID and offers to create the app record
in App Store Connect. Once it exists, put its numeric id in `eas.json` under
`submit.production.ios.ascAppId`, so later submissions need no questions.

The build takes a few minutes, and App Store Connect about another ten to process
it before it reaches TestFlight. `eas build --platform ios --auto-submit` does
both in one go.

## Seeing it before you spend a build

`eas build --platform ios --profile preview` makes an internal-distribution build
you can install on your own device without going through TestFlight.

Running it in the iOS Simulator on this machine needs Xcode's iOS platform
component, which is not installed (`xcodebuild -downloadPlatform iOS`, several
gigabytes). Nothing about TestFlight needs it: EAS builds in the cloud.

## What has been checked here

| | |
| --- | --- |
| `npx expo-doctor` | 20 of 20 checks pass |
| `npx expo export --platform ios` | bundles, and carries the 773 kB game as an asset |
| `npx expo prebuild --platform ios` | generates the project, CocoaPods installs |
| Generated `Info.plist` | status bar hidden, all four orientations, iPad multitasking |
| App icon | 1024x1024, no alpha, which Apple would otherwise reject |
| The game itself | loads and runs clean from a `file://` URL, which is how the app serves it |

Not checked: the app actually running. That needs either the simulator component
above or the first EAS build.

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
