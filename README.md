# Doodle Pair

Two paired people leave drawings on each other's home screens, on any mix of iPhone and Android.
Draw in the app, tap Send, and it replaces the drawing in the other person's widget.

| Phone | When a new drawing shows up |
| --- | --- |
| Android | Pushed as soon as it is sent. Also checks every 30 minutes |
| iPhone | Right after sending with the ntfy set-up below (iOS 27). Otherwise checks about every 30 minutes (iOS decides the exact moment), on the widget's Refresh button, or when the app is opened |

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
   npx supabase functions deploy super-endpoint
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

No Mac? Use AltStore, below.

Then open the app once, and add the **Doodle Pair** widget from the home screen's widget list.

**iPhone on a free Apple account:** the app stops opening after 7 days until you run the command again, and it
installs only on your own devices. A partner's iPhone needs the paid Apple Developer Program, or AltStore with their
own Apple ID.

### Android without Android Studio, with updates

GitHub builds a signed APK and publishes it under Releases each time the app's code changes on `main`. The app checks when
it opens, and shows **Update Doodle Pair** when there is a newer one. This needs the repository to be public.

1. Add the two variables from step 1 of the AltStore section below.
2. Next to them, under **Secrets**, add `ANDROID_SIGNING_KEY`: a PKCS12 key as base64 text, with the password `doodle-pair`.
   Keep a private copy. Android refuses updates signed with a different key, so losing it means reinstalling and pairing again.

   ```bash
   keytool -genkeypair -storetype PKCS12 -keystore key.p12 -storepass doodle-pair -alias doodle -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Doodle Pair"
   base64 -w0 key.p12
   ```

3. For instant drawings, also add a variable `GOOGLE_SERVICES_JSON` holding the contents of that file.
4. Under Actions > Android build, click **Run workflow**, then open the new release on the phone and install the APK.

### iPhone without a Mac (AltStore)

GitHub builds the app, and [AltStore](https://faq.altstore.io) signs it with a free Apple ID.

1. On GitHub, under Settings > Secrets and variables > Actions > **Variables**, add `EXPO_PUBLIC_SUPABASE_URL` and
   `EXPO_PUBLIC_SUPABASE_KEY` (the publishable key, never the secret one).
2. Under Actions > iPhone build, click **Run workflow**. When it finishes, download **doodle-pair-altstore** and unzip it.
3. Install AltServer on a computer and AltStore on the iPhone.
4. Send `doodle-pair.ipa` to the iPhone. In AltStore, open My Apps, tap **+** and choose it.
   If it asks about app extensions, **keep** them: the widget is one.

AltStore has to refresh the app every 7 days, with AltServer running on the same Wi-Fi.

### Instant iPhone updates without a paid Apple account (iOS 27)

Tap **Instant updates** under Send and follow the steps. The sender's phone then posts "New doodle" to a private topic on
[ntfy.sh](https://ntfy.sh), the ntfy app shows it, and a Shortcuts automation refreshes the widget. The drawing itself
never goes to ntfy. iOS can miss some notifications; the 30-minute check catches those.

If the other phone runs a build older than build-5, it can't post to ntfy. Telegram works with any build, because the
server sends the message. Make a bot with @BotFather, press Start in its chat, then add two Supabase function secrets:
`TELEGRAM_BOT_TOKEN`, and `TELEGRAM_TO` set to the topic from **Instant updates**, a space, and your Telegram user ID.
Point the automation at Telegram instead of ntfy.

### Web page

The same app also runs as a web page, for a phone that can't install a newer build. Under Settings > Pages, set Source to
**GitHub Actions**, then run Actions > **Web page**. To let a browser act as a phone that is already paired, run this in
Supabase's SQL editor and send that person `https://YOU.github.io/doodle-pair/#KEY`. Links last 7 days, and a new one
cuts off the old one and any browser that used it:

```sql
select public.create_web_link('THEIR-USER-ID');
```

## Tests

`npm test` needs Docker: it runs the server tests on a throwaway Postgres.

## Where things are

- `screens/`, `lib/`: the shared app
- `targets/widget/`: iPhone widget (Swift)
- `modules/doodle-widget/`: Android widget and push (Kotlin)
- `supabase/`: database rules and the send function

`android/` and `ios/` are generated. Change `app.config.js` instead, then run `npx expo prebuild --clean`.
