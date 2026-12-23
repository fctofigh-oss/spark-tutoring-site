# Keeping family details private

Visitors never read the `bookings` collection. The pages ask the server (`src/family.js`), which answers with
spot counts or with one family's own booking. `firestore.rules` makes the database refuse everything else.

Do these in order. Publishing the rules first would stop the booking page from loading.

1. **Give the server its key.** Firebase console > Project settings > Service accounts > Generate new private key.
   Add the file's whole contents to Cloudflare as a *secret* named `FIREBASE_SERVICE_ACCOUNT`
   (Workers & Pages > the site's Worker > Settings > Variables and Secrets). Never put this file in the repo.
2. **Deploy this version of the site**, then check `/api/availability?date=2027-01-09` shows numbers.
3. **Publish the rules.** Firebase console > Firestore Database > Rules: paste `firestore.rules`, then Publish.
4. **Check it.** Logged out, `/book` shows spots. A parent sees only their own bookings. An admin sees the board.

If something breaks, the Rules page keeps the earlier versions, but the old rules make every booking public again.
