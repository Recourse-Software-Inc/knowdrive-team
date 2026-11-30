# team.knowdrive.ai

Contact cards for the KnowDrive team, served by GitHub Pages at
[team.knowdrive.ai](https://team.knowdrive.ai/joelauge).

Each person gets two pages:

- `team.knowdrive.ai/<slug>` is the card: portrait, role, contact details, a
  "Save contact" vCard, and a QR code.
- `team.knowdrive.ai/<slug>/meet` is the booking page: their Google Calendar
  appointment schedule, embedded (or an email request, until they have one).
  The QR code on the card opens this page.

## How it is put together

| Path | What it is |
|---|---|
| `staff/<slug>.json`, `staff/<slug>.jpg` | One person's details and portrait. The source. |
| `src/` | Stylesheet and brand assets shared by every card. |
| `scripts/build.mjs` | Writes the site into `docs/`. No dependencies; Node 20 or later. |
| `scripts/qr.mjs` | The QR encoder the build uses. |
| `program/cohorts.json` | The Architect Program's cohorts, upcoming and past. |
| `program/media/` | The welcome video, its poster and its hover-preview strip. |
| `docs/verify/` | One public record per credential. |
| `docs/` | The built site. GitHub Pages serves this folder from `main`. |

`docs/` is committed, so publishing a change is: edit, build, commit, push.

```sh
node scripts/build.mjs               # rebuild docs/
node --test scripts/build.test.mjs   # run the tests
node scripts/build.mjs --check       # fails if docs/ is out of date
```

## Changing a card

Edit `staff/<slug>.json`, rebuild, commit and push. Fields:

- `name`, `givenName`, `familyName`, `title`, `org`, `legalOrg`, `bio`
- `email`, `phone` (optional, international format such as `+1 416 555 0100`),
  `linkedin` (optional)
- `portrait`: a square JPEG in `staff/`, about 256 px
- `booking.url`: the booking-page link of a Google Calendar appointment
  schedule (Google Calendar, Create, Appointment schedule, then "Open booking
  page"). Replacing the schedule only means changing this link; the QR code
  stays the same. Leave it empty for someone who has no schedule yet: their
  `/meet` page then asks for a meeting by email, and starts booking as soon
  as the link is filled in.

Optional fields for partners and certified people:

- `orgUrl`: the person's company site. Shows as the card's Website row, and
  the company name is shown in bold and links there.
- `booking.page`: a booking page that cannot be embedded (Microsoft Bookings,
  Calendly and the like). `/meet` links to it instead of embedding it.
- `credentials`: a list of `{ name, id, issued, program }` issued by KnowDrive.
  Each gets a badge and a Certifications entry on the card, and a public record
  at `/verify/<id in lowercase>/`. That URL and the ID are what a certificate
  and the holder's LinkedIn certification point to; the record has an
  "Add to LinkedIn" button with the form filled in.

### Share images for credentials

`python3 scripts/og_cards.py` renders two images per credential into
`staff/og/`: `<id>.png` (1200×627), which becomes the link preview of the
verify page when it is pasted into LinkedIn, Slack and the like, and
`<id>-square.png` (1200×1200), offered on the verify page as "Download share
image" for posts and the certification's Media. It needs Playwright and Chrome;
the site build itself still has no dependencies. Re-run it when a credential,
name or portrait changes, then rebuild.

## The Architect Program page

`team.knowdrive.ai/architect` explains the KnowDrive Architect Program: the
welcome video, what a certified architect can do, how the program runs,
pricing, cohorts and the certified architects. Every card, booking page and
verify page ends with a "Become a Certified KnowDrive Architect" link to it.

Prices and copy live in `scripts/build.mjs` (`PROGRAM`, `OUTCOMES`, `STEPS` and
`programPage`).

The welcome video plays in KnowDrive's own player (`src/player.js`, styled in
`src/program.css`): chapter markers on the seek bar, a frame preview on hover,
a chapter list, speed, picture-in-picture, fullscreen and keyboard shortcuts
(space or K, J and L for 10 seconds, arrows for 5, N and P for chapters, M, F,
0 to 9). Without JavaScript the browser's own player shows. `#t=79` in the URL
starts the video at that second.

The video and its images are in `program/media/`. To replace the video, keep
it H.264 MP4 with fast start, update `PROGRAM.video` (duration and chapters),
and remake the poster and preview strip:

```sh
ffmpeg -i new.mp4 -c copy -movflags +faststart program/media/architect-welcome.mp4
ffmpeg -ss 13 -i program/media/architect-welcome.mp4 -frames:v 1 -vf scale=1600:-1 -q:v 4 program/media/poster.jpg
ffmpeg -i program/media/architect-welcome.mp4 -vf "fps=1/2,scale=192:108,tile=10x9" -frames:v 1 -q:v 5 program/media/thumbs.jpg
```

`sprite.count` in `PROGRAM.video` is the number of frames in the strip: the
length in seconds divided by 2, rounded up. Cohorts live in `program/cohorts.json`; with no
upcoming cohort the page offers "Notify me" and a private cohort instead. To
announce one, add an entry, rebuild and push:

```json
{
  "name": "Cohort 2",
  "status": "open",
  "format": "Public cohort",
  "timezone": "Eastern Time",
  "start": "2027-02-01",
  "end": "2027-02-19",
  "seats": 8,
  "seatsLeft": 8,
  "registerUrl": "https://buy.stripe.com/...",
  "sessions": [
    { "date": "2027-02-01", "title": "VORAS, atoms and stores", "time": "9 AM – 12 PM ET" }
  ]
}
```

`status` is `open`, `waitlist`, `full` or `completed`; completed cohorts are
listed under "Past cohorts". `registerUrl` is optional: without it, "Reserve a
seat" opens an email to Joel. `seats`, `seatsLeft`, `sessions`, `timezone` and
`note` are optional too.

### Cohort sign-ups

The page collects emails from people who want to hear when the next cohort
opens: a short form in the hero while no cohort is `open` or `waitlist` (once
one is, the hero offers "Reserve a seat" instead), and a full form (name, email,
company) near the bottom, always. The cohorts section's "Notify me" jumps to it.

`src/interest.js` posts them to the inbound Worker (`PROGRAM.interestApi`,
`POST /api/interest` in Recourse-Software-Inc/kd-inbound), which stores them,
sends one confirmation email and tells Joel. The list and a CSV are on the
inbound `/admin/` page. If the Worker can't be reached, the form offers an email
to Joel instead, so no one is turned away. A browser that has signed up sees
"You're already on the list" rather than the form.

## Adding a person

Add `staff/<slug>.json` and `staff/<slug>.jpg`, rebuild, commit and push. The
slug becomes the URL.

A print-ready copy of each QR code is published next to the card, at
`/<slug>/meet-qr.png` and `/<slug>/meet-qr.svg`.
