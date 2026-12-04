# Mobile app: screenshot blocking and update prompt

Both are native features: they take effect only in a new store build, never through the JavaScript alone.

## Screenshot blocking

`usePreventScreenCapture()` in `mobile/src/app/_layout.jsx` blocks screenshots and screen recording on every
screen, for every build including development ones. On Android the app also appears blank in the recent-apps list.
It cannot stop someone photographing the screen with another device.

`expo-screen-capture` declares `READ_MEDIA_IMAGES`, which Google Play's photo and video permission policy would
question. The app does not need it to block capture, so `app.json` lists it under `android.blockedPermissions`.
Keep it there.

## Update prompt

`mobile/src/features/appUpdate/useAppUpdatePrompt.ts` uses Google Play In-App Updates (`expo-in-app-updates`).
When Play has a newer version for the phone, opening the app shows Play's own update screen with an Update button.
The candidate can close it; it is offered again the next time the app is started.

- Nothing to configure per release: Play compares version codes itself.
- Phones need a version that already contains this prompt. Versions 1.0.4 and earlier will never show it.
- Play can take some hours after a release to offer the update to a phone.
- It does nothing for a development build, a directly installed APK, or on iOS (the app is not on the App Store).

### Testing before a production release

1. Upload a build to Play's internal testing track (or internal app sharing) and install it from Play.
2. Upload a second build with a higher version code to the same place.
3. Open the installed app: the update screen should appear.
