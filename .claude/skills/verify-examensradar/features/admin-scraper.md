# Admin scraper and results mail

The admin logs in at `/admin/login` and sees every JPA with its subscriber count and scraper status. "Jetzt prüfen" runs the same compare-and-swap-guarded check as the scheduler. If the watched section changed since the baseline, every confirmed subscriber of that office gets "Neue Ergebnisse: <office>", `/ergebnisse` shows the new release, and a second check of the same content notifies nobody.

## Sub-features

- `admin-login`: the password `verify-admin` reaches `/admin`, and a wrong password shows an error.
- `scrape-unchanged`: "Jetzt prüfen" on unchanged content shows `Keine Änderung.`
- `scrape-notify`: after a content change, it shows `Änderung erkannt — N Mails in Zustellung.` and N mails go out, one per confirmed subscriber.
- `scrape-once`: a second "Jetzt prüfen" on the same changed content shows `Keine Änderung.` with no new mail.
- `scrape-paused`: with notifications paused for the JPA (the bell icon button on its card), it shows `Änderung erkannt, aber Benachrichtigungen sind pausiert.` and no mail.
- `results-link`: the mail's `Ergebnisse ansehen` button points at `/r/<office>` (the same link for every subscriber), which 302-redirects to the office page and reports a `mail_click` event to Rybbit. HEAD probes and unknown or tampered links are not reported, and the latter two redirect home. Legacy `/r/<mailId>/results` links still redirect but are never reported.
- `scrape-missing`: a selector that matches nothing is "nothing published": no error, no mail, and the card shows when the element was last found.

## How to get to it (user POV)

- `/admin/login`, then `/admin`, then the JPA card, then the `Jetzt prüfen` button under "Scraper".
- The scheduler does the same thing on its own every `SCRAPE_INTERVAL_MS`. The verify instance sets that to 24 h, so only the boot check runs.

## Driving it with pw.ts

Preconditions: at least one confirmed `example.test` subscriber on `JPA Verifikation (Test)` (run [subscribe-confirm](./subscribe-confirm.md) first). `verify.sh doctor` passes, which guarantees that only the test JPA can scrape.

- **Wrong password.** Fill `Passwort` with anything else and click `Anmelden`. `Falsches Passwort` appears and no `admin_session` cookie is set.
- **Log in.** `visit(base + "/admin/login")`, then `page.getByLabel("Passwort").fill("verify-admin")`, then click the `Anmelden` button. The URL becomes `/admin` and the heading `JPA Verifikation (Test)` is visible.
- **Unchanged check.** On the test JPA card (`v.card("JPA Verifikation (Test)")`), click `Jetzt prüfen`. `Keine Änderung.` appears next to the button.
- **Publish results.** In a shell, run `$V/verify.sh fixture <run> '<p>Ergebnisse <something new></p>'`.
- **Notify.** Click `Jetzt prüfen` again. `Änderung erkannt — N Mails in Zustellung.` appears, with N equal to the number of confirmed subscribers on the test JPA that are neither unsubscribed nor bounced. The journey reads N from the DB.
- **Side effects.** `waitForMail(run, email, /Neue Ergebnisse: JPA Verifikation/)` arrives for each subscriber and for nobody else. `verify.sh sql <run> "select * from notification_log where jpa_id='jpa-verify-test'"` has one new row with `subscriber_count` = N. The row is written in the same transaction as the claim, also when N is 0 (driven on 2026-11-11). Each recipient has a `mail_outbox` row that ends as `sent`; `src/server/mail-outbox.ts` sends them right after the claim.
- **Exactly once.** Click `Jetzt prüfen` a third time. It shows `Keine Änderung.` and `verify.sh mail` has no new line.
- **Log out.** Click `Abmelden`. The URL becomes `/admin/login`, the cookie is cleared, and visiting `/admin` redirects back to login.
- **Proof.** Run `bun $V/journeys/admin-scraper.ts <run>` after `subscribe-confirm`. It covers everything above, sets unique fixture content, and works on a reused instance. Its output is `evidence/admin-scraper/01..06*.png` + `result.json`.
- **Results link.** In the results mail, the link containing `/r/` is `<base>/r/verify-test`, and the fixture URL does not appear. `page.goto` that link (not `visit`: it lands on the fixture, which has no React) and it ends on `$FIXTURE_URL`. `verify.sh rybbit <run>` then has one line: `authorization: "Bearer verify-rybbit-key"`, body `type: custom_event`, `event_name: mail_click`, `pathname: /r/results`, `properties: {"link":"results","jpa":"verify-test"}`, the browser's `user_agent`, and nothing about the subscriber. A HEAD request gets the same 302 and records nothing. `/r/no-such-office`, `/r/https:evil.example` and a legacy `/r/<random uuid>/results` redirect to `<base>` and record nothing. Run `bun $V/journeys/tracked-link.ts <run>` after `subscribe-confirm` (driven on 2026-12-01); it works on a reused instance.
- **Pause.** On the test JPA card, click the icon button named `Benachrichtigungen pausieren` (its `title`; it has no text). The card shows the badge `Pausiert` and the button becomes `Benachrichtigungen aktivieren`. Publish new fixture content and click `Jetzt prüfen`. It shows `Änderung erkannt, aber Benachrichtigungen sind pausiert.`, no mail is captured and `notification_log` gains no row. Click `Benachrichtigungen aktivieren` to undo it; the pause persists in the run DB otherwise. The paused change is consumed: the next `Jetzt prüfen` on the same content shows `Keine Änderung.` and still sends no mail (driven on 2026-11-05).
- **Missing element.** A selector that matches nothing means "nothing published", for every office. Click `Bearbeiten`, set `CSS-Selektor (optional)` to a selector the fixture lacks and click `Speichern`. Saving a changed scrape URL or selector drops the baseline and re-checks at once, so `scrape_state.content_hash` becomes `absent`, `error_count` stays 0 and the card shows `Element noch nie gefunden.` `Jetzt prüfen` shows `Keine Änderung.` while the element is missing, mails once when it appears (the card then shows `Element zuletzt gefunden: … (heute)`), and neither errors nor mails when it vanishes or identical content comes back. A broken selector therefore shows up only as an old `Element zuletzt gefunden` date. Run `bun $V/journeys/missing-element.ts <run>` after `subscribe-confirm`. It leaves the test JPA on the missing-element selector, so run it last or on a fresh instance. To restore by hand, edit the selector back to `article#results` and save.

## Gotchas

- Pause was driven on 2026-10-19 but is not in the journey.
- Use `getByText("Pausiert", { exact: true })`. Without `exact`, it also matches the paused outcome text.
- Never point a seeded (real) JPA at the fixture or re-enable its scrape URL. `doctor` fails if any JPA other than the test JPA has a scrape URL.
- The app's `RYBBIT_HOST` points at the sidecar's `/rybbit` path (doctor checks it), so link clicks never reach production analytics, even though `.env.local` may hold a real `RYBBIT_API_KEY`.
- A fixture change is reported only once per content hash. To notify again, set different content.
