# Alias for Android

From the home screen, start a case or open the fictional invoice report. Scan a case on the device, review the release copy, and hide anything the scan missed. Draft locally or explicitly approve a masked cloud brief. The response is restored locally. The app keeps case text and aliases in memory.

## Build and install

Use JDK 21, Gradle 8.13, Android SDK Platform 36, and an arm64 Android device.

For Firebase features, register `app.aliashybrid.android` in a Firebase project with AI Logic enabled, then save its `google-services.json` in `android/app/`. A debug build needs its device-specific [App Check debug token](https://firebase.google.com/docs/app-check/android/debug-provider) registered. Release builds use Play Integrity and need the Firebase and Google Play setup for that provider. The configuration file is ignored by Git.

Run from the repository root.

```sh
gradle -p android :app:testDebugUnitTest :app:assembleDebug
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

## Device models

- **Firebase Nano.** Alias checks Android AICore on launch and prefers a ready Gemini Nano 4. If AICore offers a Nano 4 download, the app shows a **Download model** button and progress. The model picker also allows a manual choice. Firebase AI Logic uses `ONLY_ON_DEVICE` for detection and local briefs. If your phone exposes Nano 4 through Preview, enable the [AICore developer preview](https://developers.google.com/ml-kit/genai/aicore-dev-preview) and check the models again.
- **Gemma 4.** Download [Gemma 4 E2B for LiteRT-LM](https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/blob/6e5c4f1/gemma-4-E2B-it.litertlm) onto the phone, choose **Gemma 4 · LiteRT-LM**, and import the file. Import verifies its SHA-256 before storing an app-private copy. Allow room for the 2.6 GB file and its imported copy. This mode runs on the CPU and also supports local briefs without Firebase configuration.
- **Cloud.** The app runs another identifier check on the approved copy, verifies App Check, then calls Firebase AI Logic in `ONLY_IN_CLOUD` mode. The prototype uses the same cloud model as Alias on the web.

Use **Try the sample case** on the home screen or **Load sample** in the case editor for the fictional invoice case. Review every copy before releasing it. A case flagged for health information or identifying context is held on-device. The LiteRT-LM path is for standalone Android testing. The hackathon Android category requires Gemini Nano 4 through Firebase AI Logic.

## Device check

On the Galaxy S24 FE (SM-S721B, Android 16), the debug build scanned the sample with Gemma, blocked release while two first names were still visible, drafted a local brief, and restored names from a Firebase cloud brief after approval. Firebase Nano Stable, Preview, and Preview Fast reported unavailable on this phone.
