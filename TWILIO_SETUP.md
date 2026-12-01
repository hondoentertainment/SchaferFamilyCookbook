# Sharing photos with the Family Gallery

Texting a photo to a Twilio number is no longer part of the cookbook. Family members add photos and videos in the app:

- **Take a photo** or **Choose from library** on the Gallery tab.
- **Android:** install the cookbook, then share a photo or video to **Schafer Cookbook** from the camera roll. The photo opens in the Gallery upload form after you sign in.
- **iPhone:** Safari does not support the Web Share Target, so use **Take a photo** or **Choose from library**.

Every community upload stays **pending** until a custodian approves it in Admin → Gallery. Custodian uploads are approved immediately.

`TWILIO_AUTH_TOKEN`, `TWILIO_ACCOUNT_SID`, and `VITE_ARCHIVE_PHONE` are unused. They can be deleted from Vercel after this change is merged. Keep `FIREBASE_SERVICE_ACCOUNT` — custodian tools and push notifications still use it.

Recipe “text this to family” links (`sms:`) are unchanged. Those open the phone’s message app with a recipe, and they do not use Twilio.
