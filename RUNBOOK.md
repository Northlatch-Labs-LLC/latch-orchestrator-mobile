# Latch Mobile — run on your phone TODAY

## Fastest (Expo Go, no build machine needed)
1. Install "Expo Go" from the Play Store / App Store on your phone.
2. On this Mac:  cd ~/latch-orchestrator/mobile && npx expo start
3. Phone: open the Camera/Expo Go scanner → scan the QR in the terminal
   (same Wi-Fi; or press `s` in the terminal to switch to Tunnel mode).
4. The app opens locked → endpoint is prefilled (https://latch.gridframes.app/api/v1)
   → paste the operator token → Sign in. Approvals use the REAL phone
   fingerprint/face (expo-local-authentication); no biometrics enrolled = denied.

## Real binaries (store / side-load distribution)
- Android APK/AAB:  npm i -g eas-cli && eas build -p android --profile production
- iOS:              eas build -p ios --profile production
- Over-the-air JS updates after first store release:  eas update

## Contract
Same REST contract as the web surface (product/docs/API.md): Bearer token,
/tasks, approve/reject (biometric-gated client-side), pause/resume/cancel,
/sync offline-queue replay. Polling 4–5s until the SSE client lands.

## Verified
- tsc --noEmit clean
- expo export --platform android EXIT=0 (dist/ bundle)
