// Bricktime, in a window of its own on a phone.
//
// The game itself is untouched web code: `npm run app:html` builds the whole
// thing into one self-contained index.html, which travels inside the app and is
// handed to a WebView. Nothing is fetched at run time, so it plays offline.
//
// Three things the web page cannot do for itself on a phone, done here:
//   - sound keeps playing when the ring/silent switch is on
//   - settings and the best score survive, saved on the phone rather than in the
//     page, because a page loaded from a file has nowhere of its own to put them
//   - the padlock keeps the screen from turning (modules/rotation-lock, iOS 26 and up)

import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StatusBar, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { Asset } from 'expo-asset';
import { setAudioModeAsync } from 'expo-audio';
import { WebView } from 'react-native-webview';

const PAGE = require('./assets/web/index.html');
const SAVED = 'bricktime.webstorage';
const RotationLock = requireOptionalNativeModule('RotationLock');
/** The page saves its padlock like any other setting; this makes it so. */
const applyLock = (saved) => RotationLock?.set(saved['bricktime.locked'] === 'true');
const BACKDROP = '#ececea'; // the page's own colour, so there is never a white flash

/**
 * Stand in for localStorage inside the page, holding what the phone saved and
 * sending anything new back out. This runs before the game's own scripts, so by
 * the time it reads its settings they are already there.
 */
const storageShim = (saved) => `
  window.canLockRotation = ${Boolean(RotationLock?.supported)};
  (function () {
    var data = ${JSON.stringify(saved)};
    var send = function () {
      try { window.ReactNativeWebView.postMessage(JSON.stringify(data)); } catch (e) {}
    };
    var store = {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[k] = String(v); send(); },
      removeItem: function (k) { delete data[k]; send(); },
      clear: function () { data = {}; send(); },
      key: function (i) { var keys = Object.keys(data); return i < keys.length ? keys[i] : null; },
    };
    Object.defineProperty(store, 'length', { get: function () { return Object.keys(data).length; } });
    try {
      Object.defineProperty(window, 'localStorage', { value: store, configurable: true });
    } catch (e) { /* the real one works here after all; leave it be */ }
  })();
  true;
`;

export default function App() {
  const [page, setPage] = useState(null);
  const [saved, setSaved] = useState(null);
  const latest = useRef({});

  useEffect(() => {
    (async () => {
      // Sound over the silent switch: a game is not a notification.
      await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
      const [asset] = await Asset.loadAsync(PAGE);
      let held = {};
      try {
        held = JSON.parse((await AsyncStorage.getItem(SAVED)) ?? '{}');
      } catch { /* first run, or nothing worth keeping */ }
      latest.current = held;
      applyLock(held);
      setSaved(held);
      setPage(asset);
    })();
  }, []);

  if (!page || !saved) {
    return (
      <View style={styles.waiting}>
        <StatusBar hidden />
        <ActivityIndicator />
      </View>
    );
  }

  const folder = page.localUri.slice(0, page.localUri.lastIndexOf('/'));
  return (
    <View style={styles.full}>
      <StatusBar hidden />
      <WebView
        source={{ uri: page.localUri }}
        originWhitelist={['*']}
        // The page is a local file and may only read its own folder.
        allowFileAccess
        allowFileAccessFromFileURLs
        allowingReadAccessToURL={folder}
        injectedJavaScriptBeforeContentLoaded={storageShim(saved)}
        onMessage={(e) => {
          try {
            latest.current = JSON.parse(e.nativeEvent.data);
            applyLock(latest.current);
            AsyncStorage.setItem(SAVED, e.nativeEvent.data).catch(() => {});
          } catch { /* not ours */ }
        }}
        // A game, not a document: no bouncing, no zooming, no text selection, and
        // sound may start without a separate tap.
        scrollEnabled={false}
        bounces={false}
        // Let the page itself reach the screen edges and deal with the notch and
        // the home indicator in CSS, rather than iOS insetting the whole view.
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        mediaPlaybackRequiresUserAction={false}
        allowsInlineMediaPlayback
        setBuiltInZoomControls={false}
        javaScriptEnabled
        domStorageEnabled
        style={styles.full}
        containerStyle={styles.full}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1, backgroundColor: BACKDROP },
  waiting: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: BACKDROP },
});
