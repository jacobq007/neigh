// neigh in Expo Go: a full-screen WebView around the neigh web app.
//
// In development it loads the Vite dev server on the same computer that runs
// `npx expo start` (Expo tells the phone that computer's address). Set
// EXPO_PUBLIC_WEB_URL to point it somewhere else, such as a deployed server.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

const DEV_PORT = 5173; // vite.config.js → server.port

function webUrl() {
  const fromEnv = process.env.EXPO_PUBLIC_WEB_URL;
  if (fromEnv) return fromEnv.replace(/\/+$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:${DEV_PORT}` : null;
}

const URL = webUrl();
const ORIGIN = URL?.match(/^https?:\/\/[^/]+/)?.[0];

// Keeps the native background and status bar in step with the page's light/dark theme.
const WATCH_THEME = `(function () {
  var send = function () {
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) window.ReactNativeWebView.postMessage(JSON.stringify({ themeColor: m.getAttribute('content') }));
  };
  send();
  new MutationObserver(send).observe(document.head, { subtree: true, attributes: true, attributeFilter: ['content'] });
})(); true;`;

const isDark = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return false;
  const n = parseInt(m[1], 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 128;
};

function Neigh() {
  const insets = useSafeAreaInsets();
  const web = useRef(null);
  const canGoBack = useRef(false);
  const [bg, setBg] = useState('#ffffff');
  const [failed, setFailed] = useState(null);
  const [attempt, setAttempt] = useState(0);

  // Android back button walks back through the app's pages before leaving it.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!canGoBack.current) return false;
      web.current?.goBack();
      return true;
    });
    return () => sub.remove();
  }, []);

  // WhatsApp, phone calls and other sites open in their own apps.
  const openOutside = useCallback((url) => {
    Linking.openURL(url).catch(() => {});
  }, []);

  const onShouldStart = useCallback(
    (req) => {
      if (req.isTopFrame === false) return true;
      const { url } = req;
      if (url.startsWith(ORIGIN) || url.startsWith('about:') || url.startsWith('blob:') || url.startsWith('data:')) return true;
      openOutside(url);
      return false;
    },
    [openOutside],
  );

  const onMessage = useCallback((e) => {
    try {
      const { themeColor } = JSON.parse(e.nativeEvent.data);
      if (themeColor) setBg(themeColor);
    } catch {}
  }, []);

  const retry = () => {
    setFailed(null);
    setAttempt((n) => n + 1);
  };

  const dark = isDark(bg);
  // iOS hands the safe-area insets to the page (viewport-fit=cover), which pads itself.
  // Android's WebView doesn't, so pad around it here.
  const pad = Platform.OS === 'android' ? { paddingTop: insets.top, paddingBottom: insets.bottom } : null;

  if (!URL) {
    return (
      <Notice
        title="Where is neigh running?"
        body={'Start the app with `npx expo start` from the mobile folder, or set EXPO_PUBLIC_WEB_URL to the address of a neigh server.'}
      />
    );
  }

  if (failed) {
    return (
      <Notice
        title="Can't reach neigh"
        body={`Tried ${URL}\n\nMake sure \`npm run dev\` is running on your computer and your phone is on the same Wi-Fi.\n\n(${failed})`}
        action="Try again"
        onAction={retry}
      />
    );
  }

  return (
    <View style={[styles.fill, { backgroundColor: bg }, pad]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <WebView
        key={attempt}
        ref={web}
        source={{ uri: URL }}
        style={[styles.fill, { backgroundColor: bg }]}
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={onShouldStart}
        onOpenWindow={(e) => openOutside(e.nativeEvent.targetUrl)}
        onNavigationStateChange={(s) => (canGoBack.current = s.canGoBack)}
        onMessage={onMessage}
        injectedJavaScript={WATCH_THEME}
        onError={(e) => setFailed(e.nativeEvent.description || 'network error')}
        startInLoadingState
        renderLoading={() => (
          <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: bg }]}>
            <ActivityIndicator color="#ff5a36" />
          </View>
        )}
        contentInsetAdjustmentBehavior="never"
        allowsBackForwardNavigationGestures
        allowsInlineMediaPlayback
        setSupportMultipleWindows
        bounces={false}
      />
    </View>
  );
}

function Notice({ title, body, action, onAction }) {
  return (
    <View style={[styles.fill, styles.center, styles.notice]}>
      <StatusBar style="dark" />
      <Text style={styles.logo}>
        neigh<Text style={styles.dot}>.</Text>
      </Text>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      {action ? (
        <Pressable style={styles.button} onPress={onAction}>
          <Text style={styles.buttonText}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Neigh />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  notice: { backgroundColor: '#ffffff', padding: 32 },
  logo: { fontSize: 40, fontWeight: '800', letterSpacing: -1.5, color: '#0e0e10', marginBottom: 24 },
  dot: { color: '#ff5a36' },
  title: { fontSize: 20, fontWeight: '700', color: '#0e0e10', marginBottom: 10, textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 22, color: '#6b6b70', textAlign: 'center' },
  button: { marginTop: 24, backgroundColor: '#0e0e10', borderRadius: 999, paddingHorizontal: 28, paddingVertical: 14 },
  buttonText: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
});
