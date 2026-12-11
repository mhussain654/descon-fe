# iOS release (App Store)

The candidate app ships to iPhones from the same Expo project as Android.
iPhone only: `supportsTablet` is false.

The iPhone bundle ID is `com.descon.mpsconnect`, not Android's
`com.mps.connect`: Apple reports `com.mps.connect` as unavailable (held by
another Apple account or previously used), and bundle IDs are unique across
all Apple developers. Candidates never see either ID.

## Build in the cloud, not locally

App Store uploads need Xcode 26, which needs macOS 15.6 or later. Build with
EAS in the cloud:

```bash
cd mobile
eas build -p ios --profile production
```

The first build asks for an Apple login and lets EAS create the distribution
certificate, the provisioning profile and the push key it keeps on file.
`appVersionSource` is remote, so EAS counts the build number up by itself.

## Upload to TestFlight

```bash
eas submit -p ios --latest
```

The `production` submit profile uses the App Store Connect API key (team key
"EAS Submit", App Manager). Its `.p8` file is not in git: put it at
`mobile/credentials/ios/AuthKey_TQJPGUPL85.p8` (the folder and `*.p8` are
git-ignored). Create the app record in App Store Connect (Apps, New App, bundle
ID `com.descon.mpsconnect`) before the first upload: the API key cannot create apps.

Internal testers in TestFlight get each build without App Review. The App
Store release itself is sent for review from App Store Connect.

## Push notifications

iPhones get push through the SNS platform application for Apple (APNS, not
APNS_SANDBOX), set in the server's `SNS_IOS_PLATFORM_APPLICATION_ARN`. See the
backend's `docs/candidate-notifications.md`. Without it iPhones still get
every notification in the app's list.

## App Review

Reuse the store reviewer demo candidate (backend rake task
`store_review:create_candidate`): its CNIC and fixed OTP go in the App Review
notes. Encryption is already declared exempt
(`ITSAppUsesNonExemptEncryption: false`).
