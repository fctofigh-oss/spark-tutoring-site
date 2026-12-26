# HOCO STEM Tutoring

Seven pages, a custom 404 page, local photos, and a live public impact dashboard. Edit website content in `public/`; the small server component supplies the impact totals.

## Program information

- Students: Kindergarten through 8th grade.
- Subjects: math, science, technology, engineering and problem solving.
- Schedule: Saturdays, 1:00–5:00 PM.
- Sessions: 30 minutes. Families may book two consecutive sessions for 60 minutes total.
- Location: Central Branch Library, 10375 Little Patuxent Parkway, Columbia, MD 21044.
- Email list signup: [Join through the Google Form](https://forms.gle/iGoVz4782qsb9BJr7). The form joins the email list; it does not reserve a tutoring session.
- Contact and volunteering: [Fctofigh@gmail.com](mailto:Fctofigh@gmail.com).

The [previous website](https://hocostemtutoring.netlify.app/) was a background reference. The current details above supersede its older schedule and signup information.

## Live impact totals

The impact section on the Tutoring page shows only four aggregate totals: sessions, students, student hours and tutor hours. It checks `/api/impact` every 60 seconds while the page is visible, with a manual refresh button. Google updates and spreadsheet calculations can add a short delay.

`public/impact.js` calls that endpoint. The Google source URL stays in the server-only `worker/impact-api.js`, which returns the four approved metrics, a check time and a stale flag. The full spreadsheet ID and source rows are absent from the browser code.

The server reuses successful totals for up to 60 seconds. If Google is temporarily unavailable, the API can return a cached result up to five minutes old, marked stale. Without a usable cached result it returns an unavailable message.

This integration is read-only and does not change Google sharing permissions. The source tracker was already available to anyone with its link. If that feed becomes private or its layout changes, reconfigure the server integration; a private feed requires authenticated access.

No additional paid service was added. Static Pages requests are free and unlimited; API requests use the account's Workers allowance. Workers Free currently includes 100,000 requests per day, shared with other Workers/Pages Functions usage. Actual costs depend on the account plan, usage and applicable pricing. See [Pages pricing](https://developers.cloudflare.com/pages/functions/pricing/) and [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/). If switching to the authenticated Sheets API, check its [current pricing and quotas](https://developers.google.com/workspace/sheets/api/limits).

## Build, preview and deploy

Wrangler **4.177.0** is pinned in `package.json` and `package-lock.json`. On another computer, install Node.js 22.19 or newer and run `npm ci`.

For the normal Cloudflare development workflow:

```sh
./cloudflare dev
```

For a full local preview using the bundled server:

```sh
npm run build
NODE_USE_ENV_PROXY=1 node scripts/local-preview.mjs
```

Open [localhost:8787](http://localhost:8787). Live totals require an internet connection. A static file server alone does not provide `/api/impact`.

To deploy to your Cloudflare account:

```sh
./cloudflare login
./cloudflare deploy
```

The launcher uses Node.js from PATH or the bundled runtime on this Mac. Both `./cloudflare dev` and `./cloudflare deploy` build automatically; standard `npm run dev` and `npm run deploy` commands do the same.

`scripts/build-worker.mjs` combines `worker/index.js`, the impact API and fallback assets into `dist/server/index.js`. Do not edit that generated bundle. Wrangler uses `public/` for static assets and invokes the Worker first only for `/api/*`.

### Cloudflare Pages Direct Upload

The supplied **Pages upload ZIP** is already built. In the [Cloudflare dashboard](https://dash.cloudflare.com/), choose **Workers & Pages → Create application → Pages → Drag and drop**, upload that ZIP, and deploy.

The ZIP contains the static website, a prebundled `_worker.js` and `_routes.json` scoped to `/api/*`. Normal static assets bypass the Worker. No dashboard build command is needed. Future Pages upload ZIPs must include the updated server bundle and routes as well as the edited public files. See [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/).

## Accounts, bookings and access rules

`public/account.html` and `public/account.js` run the family portal on Firebase. `firestore.rules` decides who can read or change data; hiding things in the page does not protect them.

- `users`: private to each family and admins. The admin role can only be set by hand in the Firebase console.
- `bookings`: private to the family that made the booking and admins.
- `occupancy`: schedule-only copy of each booking (no names or emails) used to count open spots. An admin sign-in repairs it automatically.
- `sessions`: Saturdays, locations and workshops. Do not put personal information here.

**Deploying the site does not publish the rules.** After changing `firestore.rules`, paste it into Firebase console → Firestore Database → Rules and select Publish, then sign in to the site once as an admin.

Security headers live in `public/_headers`. If a page needs a new outside script, embed or API, add its address to `Content-Security-Policy` there or the browser will block it.

## Donations

The Donate page embeds the Spark Tutoring HCB donation form with a responsive width and a direct link fallback. The destination is https://hcb.hackclub.com/donations/start/spark-tutoring.

## Files to edit

- `public/index.html`, `tutoring.html`, `team.html`, `photos.html`, `contact.html`, `donate.html`, `impact.html`: the seven pages.
- `public/404.html`: custom missing-page content.
- `public/styles.css`, `public/script.js`: shared layout and interactions.
- `public/impact.js`: dashboard display and refresh behavior.
- `public/site-config.js`: donation payment-page URL.
- `public/assets/`: local photos and the primary `spark-logo.png`. Its artwork and transparent background are preserved; `.spark-logo-frame` controls framing and sizing without painting a background.
- `worker/impact-api.js`: server-only aggregate data integration.
- `public/account.html`, `public/account.js`: family portal and admin panel.
- `firestore.rules`: database access rules (published separately, see above).
- `worker/index.js`: API routing and static asset fallback.

The HTML files are edited directly. Shared navigation and footer markup appears in each page; update each copy when changing links. Rebuild and republish after source changes. Contact links open the visitor's email app; email list submissions go to Google Forms.

## Contact form
The contact form posts to FormSubmit and delivers to Fctofigh@gmail.com. On first submission, the mailbox owner must confirm the activation email from FormSubmit. CAPTCHA remains enabled. Visitor email is used for Reply-To. A successful submission returns to /thanks.html. End-to-end inbox delivery requires mailbox activation.

Contact form now uses FormSubmit’s native POST endpoint with the activated public form identifier. It opens verification in a separate tab; CAPTCHA stays enabled. There is no AJAX handler or server relay. The original page preserves the visitor’s input.

The contact form now submits inline via the activated FormSubmit AJAX endpoint. It does not open a new tab or redirect on submission. Provider failures preserve the entered message; delivery is not claimed until the provider confirms success.

## Web3Forms contact delivery
The contact form uses Web3Forms with its public form access key, inline JSON submission, botcheck honeypot, and success/error feedback. There is no redirect or new tab. Only confirmed successful requests clear the visitor’s message.

## Team headshots
Each profile on public/team.html has a stable data-headshot identifier and an initials placeholder. To add supplied portraits, replace the contents of the matching .team-portrait with an img and remove its role/aria-label in favor of the image alt text. Use local assets in public/assets; the existing CSS crops at 4:5.
