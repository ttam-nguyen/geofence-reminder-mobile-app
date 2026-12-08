# Privacy Policy — PinPing

**Last updated: <DATE>**

Plain-language version for the store listing and the AdMob console. Written for a general US reader:
short sentences, everyday words, no legal jargon. The technical version in
`docs/STORE_PUBLISHING_KIT.md` §7 covers the same facts in more detail; this one is what you publish
if you want people to actually read it.

**Fill these three blanks before publishing:** `<DATE>`, `<LEGAL ENTITY AND ADDRESS>`,
`<SUPPORT EMAIL>`.

---

## The short version

PinPing reminds you when you arrive at a place you saved.

- We do not have accounts. We do not have a server. We never see your reminders.
- Your reminders, places, and settings stay on your phone.
- The only time your location leaves your phone is when you search for an address, and then it goes
  straight to OpenStreetMap, not to us.
- We show ads. Google's ad service collects some device information to pick and measure those ads.
- You can delete everything by deleting your reminders or uninstalling the app.

If you want the details, keep reading. They are written plainly on purpose.

---

## 1. Who we are

PinPing is made by `<LEGAL ENTITY AND ADDRESS>`. That company is responsible for the app.

You can reach us at `<SUPPORT EMAIL>`. A person reads that address.

## 2. What stays on your phone

These things are stored inside the app's private storage on your device. They are not uploaded. We
have no way to read them.

| What | Examples | Why the app keeps it |
|---|---|---|
| Reminders | Title, note, the place's coordinates, the address text, a 200 m radius, status, dates | So your reminder exists tomorrow |
| Saved places | A name you choose ("Home", "Gym"), coordinates, dates | So you can reuse a place and see a friendly name on your cards |
| Your notification choices | On/off, sound on/off, vibration on/off | So the app behaves the way you set it |
| A troubleshooting log | Event names, distances, permission states, error messages, and the coordinates the app was checking at the time | So a missing reminder can be investigated |

Two limits on that log, because it is the most sensitive thing the app itself stores: it keeps **at
most 14 days** or **5,000 entries**, whichever comes first, and older entries are deleted
automatically. It only leaves your phone if **you** choose to export it.

Deleting a reminder deletes it. Deleting the app deletes all of it. There is no copy anywhere else,
so we cannot restore it for you.

## 3. When your device's location is used

PinPing needs your location to do its one job: notice that you have arrived somewhere.

- The app compares your current position with the places you saved.
- When you are inside a 200 m circle and stay for about two minutes, your phone shows a notification.
- To work while the app is closed, it needs the "Allow all the time" location setting.
- Location is compared on your phone. It is not sent to us.

You can turn this off at any time in Android Settings. If you set location to "While using the app",
PinPing can only notice arrivals while the app is open. If you turn location off, reminders cannot
work, but the rest of the app still does.

## 4. The two times something leaves your phone

**a) Address search.** When you type an address, or when the app turns a pin into a street address, the
text you typed or the coordinates you picked are sent over an encrypted connection to OpenStreetMap's
free geocoding service (`nominatim.openstreetmap.org`). Like any web request, that service also sees
your IP address. OpenStreetMap returns an address and does not keep it for advertising. Their
handling is described in the OpenStreetMap Foundation privacy policy.

We never receive a copy of that search.

**b) Map tiles.** The map is drawn by Google Maps on Android. Google receives the map area you are
looking at and your IP address, which is how every online map works.

## 5. Ads

PinPing shows one banner ad at the top of the home screen, and it offers an optional video you can
watch to support development (Settings → Support PinPing).

Ads are served by Google AdMob. To choose and measure ads, Google collects your device's advertising
ID and technical information such as device type, and it may use your approximate location. **We do
not receive that data.** We only see anonymous totals, like how many times a banner was shown.

Things you should know:

- **We do not use your data to build a profile, and we do not personalize ads ourselves.** The only
  reason PinPing asks Google for an ad is to display it.
- **We do not run analytics, crash reporting, or tracking SDKs.** There is no third-party tool
  watching how you use the app.
- **We ask Google to cap ad content at a "G" rating**, which excludes alcohol, gambling, and dating
  ads.
- If you are in the EEA, the UK, or Switzerland, you will see a consent form before ads load. You can
  change your choice later from that form. Outside those regions, Android settings let you reset or
  delete your advertising ID, which stops personalized ads across all your apps.
- Watching the optional video is your choice. Nothing in the app is locked behind it.

Google's handling of ad data is described in Google's own privacy policy.

## 6. What we do NOT collect

So there is no confusion, here is the list:

- No name, email, phone number, or postal address.
- No account, password, or login of any kind.
- No contacts, photos, files, microphone, camera, or SMS.
- No browsing history.
- No analytics or usage tracking.
- No crash reports sent anywhere automatically.
- No location history sent to us or to anyone else.
- No selling of personal information to anyone, ever.

## 7. Why we are allowed to do this (for readers in the EU and UK)

If you are in the EU or UK, data protection law asks us to name a legal reason for each thing we do.
Here they are, in plain words.

| What we do | Our reason | What it means for you |
|---|---|---|
| Compare your location with your saved places, and store your reminders on your phone | **To provide the service you asked for** | You asked the app to remind you when you arrive. This is the whole point of it. |
| Keep a 14-day troubleshooting log on your phone | **Our legitimate interest in a working app** | We cannot fix a missed reminder without evidence of what happened. The log is short-lived, stays on your phone, and only leaves if you export it. |
| Show ads | **Your consent**, where consent is required; otherwise our legitimate interest in offering the app free | In the EEA, UK, and Switzerland you are asked first, and you can say no. |
| Share your search text with OpenStreetMap | **To provide the feature you used** | Address search cannot work offline. |

You can object to the legitimate-interest items at any time by emailing `<SUPPORT EMAIL>`, and you can
withdraw consent using the ad consent form.

## 8. How long things are kept

| Data | How long |
|---|---|
| Reminders and saved places | Until you delete them. Nobody else has a copy. |
| Notification preferences | Until you change them or uninstall the app. |
| Troubleshooting log | 14 days, or 5,000 entries, whichever comes first. You can clear it earlier in Settings. |
| Search text sent to OpenStreetMap | Not kept by us. OpenStreetMap's own retention applies. |
| Ad data | Held by Google, not by us. See Google's privacy policy. |

## 9. Your rights

Wherever you live, you can:

- **See what the app holds.** Everything is in the app. Open it and look.
- **Fix it.** Edit any reminder or saved place.
- **Delete it.** Delete a reminder, delete a saved place, clear the log in Settings → Diagnostics, or
  uninstall the app. Uninstalling removes everything, permanently.
- **Export it.** Settings → Diagnostics → Export gives you the log as text you can send to us.

Most of these you can do without asking us. In the app, open **Settings → Privacy & security**. It
shows exactly what is stored, lets you change your ad choices, and deletes your reminders, your saved
places, the troubleshooting log, or all of it at once.

If you are in the EU or UK, you also have the right to object, to restrict processing, and to complain
to your local data protection authority. If you are in California, you have the right to know, delete,
and correct your information, and the right not to be discriminated against for asking — and we do not
sell or share personal information for cross-context behavioral advertising on our own behalf.

Because we hold no copy of your data, most requests are something you do in the app rather than
something you wait for us to do. If you have trouble, email us and we will help.

## 10. Children

PinPing is not for children under 13, and we do not knowingly collect anything from them. The app has
no accounts, so we cannot identify a child even in principle. If you believe a child has used the app,
uninstalling it removes everything.

## 11. Security

Your data sits in the app's private storage, which Android protects from other apps. Network requests
use HTTPS. No system is perfect, but the usual risk of a data breach does not apply here in the normal
way, because we do not hold your data on any server we control.

## 12. Changes to this policy

If the app starts doing something new with data, this page changes and the date at the top changes. We
will not quietly widen what we collect.

## 13. Contact

`<SUPPORT EMAIL>`
`<LEGAL ENTITY AND ADDRESS>`
