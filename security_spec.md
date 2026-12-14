# Security Specification for Firestore Rules

## 1. Data Invariants
- Site content (`/site_content/main`) must be publicly readable via direct `get` so visitors on desktop and mobile devices can view films, promos, artworks, journal posts, and brand info.
- Site content write access (`create`, `update`) must be strictly restricted to the verified administrator (`itsuen@gmail.com`, `email_verified == true`) or registered admin UIDs in `/admins/{uid}`.
- Direct deletion of site content documents is forbidden.
- Blanket collection listing on `/site_content` and `/site_analytics` is denied (`allow list: if false;`).
- Analytics summary (`/site_analytics/{analyticsId}`) reads and resets are restricted to the verified administrator (`isAdmin()`).

## 2. The Dirty Dozen Payloads (Target: /site_content/main & /site_analytics/summary)
1. **Unauthenticated Write**: Anonymous visitor attempts to overwrite `/site_content/main` -> PERMISSION_DENIED.
2. **Unverified Email Write**: Authenticated user with email `itsuen@gmail.com` but `email_verified: false` attempts update -> PERMISSION_DENIED.
3. **Non-Admin Write**: Authenticated user with email `attacker@example.com` attempts update -> PERMISSION_DENIED.
4. **Delete Attempt**: Admin attempts to delete `/site_content/main` -> PERMISSION_DENIED.
5. **Collection List Scraping**: Visitor attempts `list` query on `/site_content` -> PERMISSION_DENIED.
6. **Unbounded Films Array**: Attacker/malformed client attempts to inject 500+ film entries -> PERMISSION_DENIED.
7. **Unbounded Promos Array**: Attacker attempts to inject 500+ promo items -> PERMISSION_DENIED.
8. **Invalid Featured Type**: Payload sends `featured: "invalid_string"` instead of a list -> PERMISSION_DENIED.
9. **Missing Required Fields**: Update payload missing `featured`, `films`, `promos`, or `updatedAt` -> PERMISSION_DENIED.
10. **Arbitrary Collection Write**: Attacker attempts to write to `/other_collection/data` -> PERMISSION_DENIED (Catch-all default deny).
11. **Analytics Snooping**: Non-admin user attempts to `get` or `list` `/site_analytics/summary` -> PERMISSION_DENIED.
12. **Malformed Document ID Path**: Path injection with invalid or oversized document ID -> PERMISSION_DENIED.
