# Bricktime on a phone

The game itself is the web app one folder up. This wraps it, unchanged, so it can
go to TestFlight and the App Store. Nothing is fetched at run time: the whole game
travels inside the app as one file, so it plays with no connection.

The app is `io.github.dgcohen.bricktime`, on Expo SDK 58. Dependencies are
installed and pinned, and `npx expo-doctor` passes all 20 checks.

## What is already set up

The Expo project is `@flierevents/bricktime`, owned by the `flierevents`
organization rather than a person, and its id is in [app.json](app.json) under
`extra.eas.projectId`. The App Store Connect record exists as **Bricktime
Symphony**, Apple ID `6852307263`, which [eas.json](eas.json) carries as
`ascAppId` so submissions ask no questions.

Signing needs nothing by hand: the App ID is registered, and `eas build` creates
and then reuses the distribution certificate and provisioning profile itself.

## The padlock

[modules/rotation-lock](modules/rotation-lock) is a small native module that keeps the
screen from turning. It uses `prefersInterfaceOrientationLocked` (iOS 26 and up),
because `expo-screen-orientation` needs `UIRequiresFullScreen` on an iPad, which iOS 27
ignores. On older versions the page hides the button. After changing it, run
`npx pod-install` before a local build; a cloud build does that itself.

## Whenever the game changes

For a cloud build, nothing. The `eas-build-post-install` hook in
[package.json](package.json) installs the root project and rebuilds
`app/assets/web/index.html` on the build machine, so the app cannot carry a stale
game however long ago the committed copy was made.

To refresh that committed copy for a local run, from the repository root:

```sh
npm run app:html
```

Two things that are easy to get wrong here. EAS uploads a shallow clone of the
repository with the working directory copied over it, so **uncommitted and
untracked files are included** in the default workflow; committing is good
practice, not a condition of the build. And because the upload starts at the git
root rather than this folder, the hook above can reach `..` at all.

## Send it to TestFlight

```sh
cd app
eas build --platform ios --profile production
eas submit --platform ios
```

The build takes a few minutes, and App Store Connect about another ten to process
it before it reaches TestFlight. `eas build --platform ios --auto-submit` does
both in one go.

TestFlight and App Review are separate gates. A build reaches testers on its own,
but review also wants the category, age ratings, content rights and privacy
answers filled in on App Store Connect, screenshots at 6.9 inches and 13 inches,
and `https://bricktime.net/privacy.html` resolving.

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
