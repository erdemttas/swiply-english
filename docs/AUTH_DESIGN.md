# Swiply English — Auth design

## Direction

The authentication flow uses a calm, friendly learning-app style: Swiply blue as the primary action color, soft light surfaces, rounded cards, short copy, and subtle elevation. The screen is intentionally content-first rather than decorative so the form remains comfortable on small phones.

## Screens

- `login`: email + password, password visibility toggle, password reset link, Google sign-in, and account creation link.
- `register`: first name + surname + email + password, password guidance, Google sign-in, and return-to-login link.
- `forgot`: email request form, inline validation, and a success state that explains inbox/spam follow-up.

All three states share one layout and one visual language. Each state fits the phone viewport without vertical scrolling; the form uses keyboard avoidance instead of a nested scroll container.

## Tokens

- Primary: `#4F80F7`
- Primary dark/text link: `#315FC1`
- Background: `#F5F7FF`
- Ink: `#17233F`
- Muted text: `#6D7B94`
- Border: `#DCE3F0`
- Success: `#20A36A`
- Radius scale: 14 / 16 / 22 / 28
- Main controls: minimum 50dp height; icon hit areas: minimum 44dp
- Password minimum: 6 characters

## Asset slots

The auth screen currently uses the existing brand symbol at `assets/brand/logo-symbol.png`. Future generated visuals should be added under `assets/brand/auth/` and referenced only from the auth screen:

- `assets/brand/auth/auth-hero.png` — transparent optional hero illustration above the card.
- `assets/brand/auth/auth-success.png` — transparent optional reset-success illustration.

No new raster asset is required for the current implementation. This keeps the first UI pass fast and makes later AI-generated assets drop-in replacements.

## Implementation notes

- UI lives in `src/Account.tsx` and uses `lucide-react-native` for consistent vector icons.
- Google sign-in remains the existing native flow and continues to use `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`.
- Password reset UI calls `/api/auth/forgot-password`. The backend uses Brevo SMTP; configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, and `PASSWORD_RESET_URL_BASE` on the VPS before calling the feature live.
- This pass changes JavaScript UI only; it does not require a new native APK build.
