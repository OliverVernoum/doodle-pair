# Doodle Pair

Two paired people leave drawings on each other's home screens, on any mix of iPhone and Android.
Draw in the app, tap Send, and it replaces the drawing in the other person's widget.

| Phone | When a new drawing shows up |
| --- | --- |
| Android | Pushed as soon as it is sent. Also checks every 30 minutes |
| iPhone | Checks about every 30 minutes (iOS decides the exact moment), on the widget's Refresh button, or when the app is opened |

## Set up

You need Node 22+, a free [Supabase](https://supabase.com) project, and Android Studio and/or a Mac with Xcode 16+.
Expo Go will not work, because the widgets are native code.

### 1. Server

1. In Supabase, under Authentication > Sign In / Providers, turn on **anonymous sign-ins**.
2. Create the database and upload the send function:

   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR-PROJECT-REF
   npx supabase db push
   npx supabase functions deploy send
   ```

### 2. App settings

```bash
npm install
cp .env.example .env
```

Fill in `.env`. Everyone who pairs must use a build with the same Supabase project.

### 3. Android push (optional, free)

Without this, Android still updates every 30 minutes.

1. Make a [Firebase](https://console.firebase.google.com) project and add an Android app with your `EXPO_PUBLIC_APP_ID`.
2. Save its `google-services.json` in this folder.
3. Under Project settings > Service accounts, generate a private key, then give it to the server:

   ```bash
   npx supabase secrets set FCM_SERVICE_ACCOUNT="$(cat your-service-account.json)"
   ```

   Never commit that file.

### 4. Run it on a phone

```bash
npx expo run:android --device --variant release
```

```bash
npx expo run:ios --device --configuration Release
```

Then open the app once, and add the **Doodle Pair** widget from the home screen's widget list.

**iPhone on a free Apple account:** the app stops opening after 7 days until you run the command again, and it
installs only on your own devices. A partner's iPhone needs the paid Apple Developer Program.

## Tests

`npm test` needs Docker: it runs the server tests on a throwaway Postgres.

## Where things are

- `screens/`, `lib/`: the shared app
- `targets/widget/`: iPhone widget (Swift)
- `modules/doodle-widget/`: Android widget and push (Kotlin)
- `supabase/`: database rules and the send function

`android/` and `ios/` are generated. Change `app.config.js` instead, then run `npx expo prebuild --clean`.
