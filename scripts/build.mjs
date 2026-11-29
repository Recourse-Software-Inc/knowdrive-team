#!/usr/bin/env node
// Build the team.knowdrive.ai contact cards into docs/ (GitHub Pages serves
// main:/docs). For each staff/<slug>.json:
//
//   /<slug>/        the card: portrait, role, contact rows, "Save contact"
//                   (a vCard file), and a QR code that opens the booking page
//   /verify/<id>/   one page per credential a person holds (credentials[]),
//                   the public record a certificate or LinkedIn entry links to
//   /<slug>/meet/   the booking page: the person's Google Calendar appointment
//                   schedule, embedded. This is the URL the QR encodes, so a
//                   printed code keeps working if the schedule is replaced.
//                   Until a person has a schedule (no booking.url) the same
//                   page asks for a meeting by email instead.
//
// The output is plain static files with no build-time dependencies: the QR is
// drawn by scripts/qr.mjs and inlined as SVG.
//
// Usage: node scripts/build.mjs           # rewrite docs/
//        node scripts/build.mjs --check   # exit 1 if docs/ is stale
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { qrEncode, qrSvgPath, qrSvg, qrPng } from './qr.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
export const DOMAIN = 'team.knowdrive.ai'
export const ORIGIN = `https://${DOMAIN}`
const PRODUCT = { name: 'KnowDrive', url: 'https://knowdrive.ai/', tagline: 'Shared memory and cited answers for AI agents' }
const FONTS = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap'
const QR_QUIET = 4

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const digits = (phone) => phone.replace(/[\s().-]/g, '')
const plainTitle = (p) => p.title.replace(/\s*·\s*/g, ', ')

// --- Source ------------------------------------------------------------------
export function loadStaff(dir = join(ROOT, 'staff')) {
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((file) => {
    const p = JSON.parse(readFileSync(join(dir, file), 'utf8'))
    const fail = (msg) => { throw new Error(`staff/${file}: ${msg}`) }
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug ?? '')) fail('slug must be lowercase letters, digits and single hyphens')
    if (file !== `${p.slug}.json`) fail(`slug "${p.slug}" must match the filename`)
    if (['assets', 'docs', 'favicon', 'verify'].includes(p.slug)) fail(`slug "${p.slug}" is reserved`)
    for (const key of ['name', 'givenName', 'familyName', 'title', 'org', 'email', 'portrait']) {
      if (!p[key]) fail(`"${key}" is required`)
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email)) fail('"email" is not an address')
    if (p.phone && !/^\+[1-9]\d{6,14}$/.test(digits(p.phone))) fail('"phone" must be international format, e.g. "+1 416 555 0100"')
    if (p.linkedin && !/^https:\/\/[^\s"<>]+$/.test(p.linkedin)) fail('"linkedin" must be an https URL')
    if (p.booking?.url && !/^https:\/\/[^\s"<>]+$/.test(p.booking.url)) fail('"booking.url" must be an https URL')
    if (p.booking?.page && !/^https:\/\/[^\s"<>]+$/.test(p.booking.page)) fail('"booking.page" must be an https URL')
    if (p.orgUrl && !/^https:\/\/[^\s"<>]+$/.test(p.orgUrl)) fail('"orgUrl" must be an https URL')
    for (const c of p.credentials ?? []) {
      if (!/^[A-Z0-9]+(-[A-Z0-9]+)+$/.test(c.id ?? '')) fail('credential "id" must be capitals, digits and hyphens, e.g. "KDA-2026-1127-01"')
      if (!c.name) fail(`credential ${c.id}: "name" is required`)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(c.issued ?? '')) fail(`credential ${c.id}: "issued" must be YYYY-MM-DD`)
    }
    // Share images rendered by scripts/og_cards.py, when present.
    const og = (name) => { const f = join(dir, 'og', name); return existsSync(f) ? readFileSync(f) : null }
    const credentials = (p.credentials ?? []).map((c) => ({ ...c, ogBytes: og(`${c.id.toLowerCase()}.png`), squareBytes: og(`${c.id.toLowerCase()}-square.png`) }))
    return { ...p, ...(p.credentials ? { credentials } : {}), portraitBytes: readFileSync(join(dir, p.portrait)) }
  })
}

/** Public URLs. GitHub Pages redirects the slash-less form to the directory. */
export const urls = (p) => ({ card: `${ORIGIN}/${p.slug}`, meet: `${ORIGIN}/${p.slug}/meet` })

// With a Google Calendar appointment schedule, /meet books a time. Until a
// person has one it asks for a meeting by email. The URL is the same either
// way, so a QR code already handed out starts booking the day the link is added.
// A person can instead have a booking page elsewhere (booking.page, such as
// Microsoft Bookings) that cannot be embedded: /meet then links to it.
export const embeds = (p) => Boolean(p.booking?.url)
export const books = (p) => Boolean(p.booking?.url || p.booking?.page)

// --- Credentials ---------------------------------------------------------------
// Issued by KnowDrive. Each has a public page at /verify/<id>/, which is the
// credential URL on a certificate and on the holder's LinkedIn profile.
export const ISSUER = { name: 'KnowDrive', legalName: 'Recourse Software Inc.', url: 'https://knowdrive.ai/', linkedinOrgId: '113021720' }
export const verifyUrl = (c) => `${ORIGIN}/verify/${c.id.toLowerCase()}/`
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const longDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${d}, ${y}` }
/** LinkedIn's "Add licence or certification" form, filled in for this credential. */
export const linkedinAdd = (c) => {
  const [y, m] = c.issued.split('-').map(Number)
  return 'https://www.linkedin.com/profile/add?' + new URLSearchParams({
    startTask: 'CERTIFICATION_NAME', name: c.name, organizationId: ISSUER.linkedinOrgId,
    issueYear: String(y), issueMonth: String(m), certUrl: verifyUrl(c), certId: c.id,
  })
}
const orgHome = (p) => p.orgUrl || PRODUCT.url
const verb = (p) => (books(p) ? 'Book' : 'Request')
const lower = (p) => verb(p).toLowerCase()

// --- vCard -------------------------------------------------------------------
const vEsc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')
// RFC 2426 line folding: 75 octets, continuation lines start with one space.
const fold = (line) => {
  const out = []
  let rest = Buffer.from(line, 'utf8')
  for (let limit = 75; rest.length > limit; limit = 74) {
    let cut = limit
    while ((rest[cut] & 0xc0) === 0x80) cut-- // never split a UTF-8 sequence
    out.push(rest.subarray(0, cut).toString('utf8'))
    rest = rest.subarray(cut)
  }
  out.push(rest.toString('utf8'))
  return out.join('\r\n ')
}
export function vcard(p) {
  const { card, meet } = urls(p)
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${vEsc(p.familyName)};${vEsc(p.givenName)};;;`,
    `FN:${vEsc(p.name)}`,
    `ORG:${vEsc(p.legalOrg ? `${p.org} (${p.legalOrg})` : p.org)}`,
    `TITLE:${vEsc(plainTitle(p))}`,
    `EMAIL;TYPE=INTERNET,WORK:${p.email}`,
    ...(p.phone ? [`TEL;TYPE=CELL,VOICE:${digits(p.phone)}`] : []),
    `URL:${card}`,
    ...(p.linkedin ? [`item1.URL:${p.linkedin}`, 'item1.X-ABLabel:LinkedIn'] : []),
    `NOTE:${vEsc([`${verb(p)} a meeting: ${meet}`, ...(p.credentials ?? []).map((c) => `${c.name} (${c.id}): ${verifyUrl(c)}`)].join('\n'))}`,
    `PHOTO;ENCODING=b;TYPE=JPEG:${p.portraitBytes.toString('base64')}`,
    'END:VCARD',
  ].map(fold).join('\r\n') + '\r\n'
}

// --- Markup ------------------------------------------------------------------
const ICON = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  save: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 8 8 5.5L20 8"/>',
  phone: '<path d="M6.6 3h2.2a1 1 0 0 1 1 .8l.7 3.3a1 1 0 0 1-.3.9L8.6 9.6a14 14 0 0 0 5.8 5.8l1.6-1.6a1 1 0 0 1 .9-.3l3.3.7a1 1 0 0 1 .8 1v2.2A2.6 2.6 0 0 1 18.4 20 15.4 15.4 0 0 1 4 5.6 2.6 2.6 0 0 1 6.6 3z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13.5 13.5 0 0 1 0 18 13.5 13.5 0 0 1 0-18z"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  seal: '<circle cx="12" cy="9" r="6"/><path d="m9.5 9 1.8 1.8L15 7.3M8.5 14l-1.5 7 5-2.5 5 2.5-1.5-7"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
}
const icon = (name, size = 20) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`
const LINKEDIN_ICON =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M5 3.5a2.25 2.25 0 1 1 0 4.5 2.25 2.25 0 0 1 0-4.5zM3.1 9.6h3.8v11H3.1zM9.3 9.6h3.65v1.5H13c.5-.95 1.75-1.8 3.6-1.8 3.85 0 4.4 2.4 4.4 5.6v5.7h-3.8v-5.05c0-1.2 0-2.75-1.7-2.75s-1.95 1.3-1.95 2.65v5.15H9.3z"/></svg>'

// `up` is the relative path from the page to the site root, so the same files
// work on the custom domain, on the github.io project URL and from a local folder.
function page({ title, description, canonical, image, imageSize, up, body }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="#fbfaff">
<meta property="og:type" content="${imageSize ? 'website' : 'profile'}">
<meta property="og:site_name" content="${esc(PRODUCT.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(image)}">${imageSize ? `
<meta property="og:image:width" content="${imageSize[0]}">
<meta property="og:image:height" content="${imageSize[1]}">
<meta property="og:image:alt" content="${esc(title)}">` : ''}
<meta name="twitter:card" content="${imageSize ? 'summary_large_image' : 'summary'}">
<link rel="icon" type="image/svg+xml" href="${up}favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="${up}assets/card.css">
</head>
<body>
${body}
</body>
</html>
`
}

// "in/joelauge": the profile path, decoded, without LinkedIn's numeric suffix.
const linkedinLabel = (p) =>
  decodeURIComponent(p.linkedin.replace(/^https:\/\/(www\.)?linkedin\.com\//, '').replace(/\/$/, '')).replace(/-(?=[0-9a-f]*\d)[0-9a-f]{8,}$/, '')

const foot = `<p class="kds-foot"><a href="${PRODUCT.url}">${PRODUCT.name}</a> · ${PRODUCT.tagline}</p>`

function qrMarkup(p) {
  const qr = qrEncode(urls(p).meet, { ecl: 'M' })
  const dim = qr.size + QR_QUIET * 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" role="img" aria-label="${esc(`QR code: ${lower(p)} a meeting with ${p.name}`)}"><rect width="${dim}" height="${dim}" fill="#fff"/><path fill="#15151f" d="${qrSvgPath(qr, QR_QUIET)}"/></svg>`
}

const credentialLd = (c) => ({
  '@type': 'EducationalOccupationalCredential',
  name: c.name,
  identifier: c.id,
  credentialCategory: 'certification',
  dateCreated: c.issued,
  url: verifyUrl(c),
  recognizedBy: { '@type': 'Organization', name: ISSUER.name, url: ISSUER.url },
})

function credentialSection(p) {
  const items = p.credentials.map((c) => [
    `<li class="kds-cred">`,
    `<span class="kds-ico">${icon('seal')}</span>`,
    `<div class="kds-cred-txt"><b>${esc(c.name)}</b><small>Issued by ${ISSUER.name} · ${esc(longDate(c.issued))}</small><small>Credential ID <code>${esc(c.id)}</code></small>`,
    `<a class="kds-cred-link" href="../verify/${esc(c.id.toLowerCase())}/">Verify credential${icon('chevron', 16)}</a></div>`,
    `</li>`,
  ].join(''))
  return `<section class="kds-creds" aria-labelledby="kds-creds-h"><h2 id="kds-creds-h">Certifications</h2><ul>${items.join('')}</ul></section>`
}

export function verifyPage(p, c) {
  const card = `../../${p.slug}/`
  const facts = [
    ['Holder', esc(p.name)],
    ['Organization', esc(p.org)],
    ['Credential', esc(c.name)],
    ['Credential ID', `<code>${esc(c.id)}</code>`],
    ...(c.program ? [['Program', esc(c.program)]] : []),
    ['Issued', esc(longDate(c.issued))],
    ['Expires', 'Does not expire'],
    ['Issuer', `<a href="${ISSUER.url}">${ISSUER.name}</a> · ${ISSUER.legalName}`],
  ]
  const ld = { '@context': 'https://schema.org', ...credentialLd(c), about: { '@type': 'Person', name: p.name, url: `${urls(p).card}/` } }
  const body = [
    `<main class="kds">`,
    `<article class="kds-card kds-verify">`,
    `<div class="kds-band"><a class="kds-brand" href="${PRODUCT.url}" aria-label="${PRODUCT.name} home"><img src="../../assets/kd-mark-white.svg" alt="" width="29" height="18">${PRODUCT.name}</a></div>`,
    `<div class="kds-body">`,
    `<img class="kds-photo" src="${card}portrait.jpg" alt="Portrait of ${esc(p.name)}" width="104" height="104">`,
    `<p class="kds-valid">${icon('seal', 18)}Valid credential</p>`,
    `<h1 class="kds-name">${esc(c.name)}</h1>`,
    `<p class="kds-role">${esc(p.name)} · ${esc(p.org)}</p>`,
    `<dl class="kds-facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`,
    `<p class="kds-bio">Holders completed the KnowDrive Architect Program: designing and loading KnowDrive stores, choosing hybrid, vector and full-text retrieval, building extraction flows and dashboards with server skills, and running team work with KD:Narrative.</p>`,
    `<div class="kds-actions">`,
    `<a class="kds-btn kds-btn-primary" href="${card}">${icon('save')}${esc(p.givenName)}'s contact card</a>`,
    `<a class="kds-btn" href="${esc(linkedinAdd(c))}" target="_blank" rel="noopener">${LINKEDIN_ICON}Add to LinkedIn</a>`,
    ...(c.squareBytes ? [`<a class="kds-btn" href="share.png" download="${esc(`${c.name} - ${p.name}.png`.replace(/[^\w .-]/g, ''))}">${icon('save')}Download share image</a>`] : []),
    `</div>`,
    `<p class="kds-alt">This page is the issuer's record of the credential. Questions: <a href="mailto:joel@recoursellm.com">joel@recoursellm.com</a>.</p>`,
    `</div>`,
    `</article>`,
    foot,
    `</main>`,
    `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
  ].join('\n')
  return page({
    title: `${c.name}: ${p.name}`,
    description: `${p.name} (${p.org}) holds the ${c.name} credential, ID ${c.id}, issued by ${ISSUER.name} on ${longDate(c.issued)}.`,
    canonical: verifyUrl(c),
    image: c.ogBytes ? `${verifyUrl(c)}og.png` : `${urls(p).card}/portrait.jpg`,
    imageSize: c.ogBytes ? [1200, 627] : undefined,
    up: '../../',
    body,
  })
}

export function cardPage(p) {
  const first = esc(p.givenName)
  const qr = qrMarkup(p)
  const ext = ' target="_blank" rel="noopener"'
  const row = (href, ico, label, value, attrs = '') =>
    `<li><a class="kds-row" href="${esc(href)}"${attrs}><span class="kds-ico">${ico}</span><span class="kds-txt"><small>${label}</small><b>${esc(value)}</b></span><span class="kds-chev">${icon('chevron', 18)}</span></a></li>`
  const rows = [
    row(`mailto:${p.email}`, icon('mail'), 'Email', p.email),
    ...(p.phone ? [row(`tel:${digits(p.phone)}`, icon('phone'), 'Phone', p.phone)] : []),
    ...(p.linkedin ? [row(p.linkedin, LINKEDIN_ICON, 'LinkedIn', linkedinLabel(p), ext)] : []),
    row(orgHome(p), icon('globe'), 'Website', new URL(orgHome(p)).host.replace(/^www\./, ''), p.orgUrl ? ext : ''),
  ]
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: p.name,
    jobTitle: plainTitle(p),
    worksFor: { '@type': 'Organization', name: p.org, url: orgHome(p) },
    url: `${urls(p).card}/`,
    image: `${urls(p).card}/portrait.jpg`,
    ...(p.linkedin ? { sameAs: p.linkedin } : {}),
    ...(p.credentials?.length ? { hasCredential: p.credentials.map(credentialLd) } : {}),
  }
  const vcfName = `${p.name.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, '-')}.vcf`
  const body = [
    `<main class="kds">`,
    `<article class="kds-card">`,
    `<div class="kds-band"><a class="kds-brand" href="${PRODUCT.url}" aria-label="${PRODUCT.name} home"><img src="../assets/kd-mark-white.svg" alt="" width="29" height="18">${PRODUCT.name}</a></div>`,
    `<div class="kds-body">`,
    `<img class="kds-photo" src="portrait.jpg" alt="Portrait of ${esc(p.name)}" width="104" height="104">`,
    `<h1 class="kds-name">${esc(p.name)}</h1>`,
    `<p class="kds-role">${esc(p.title)}</p>`,
    p.orgUrl
      ? `<p class="kds-org kds-org-partner"><a href="${esc(p.orgUrl)}"${ext}>${esc(p.org)}</a></p>`
      : `<p class="kds-org">${esc(p.legalOrg ? `${p.org} · ${p.legalOrg}` : p.org)}</p>`,
    ...(p.credentials ?? []).map((c) => `<a class="kds-badge" href="../verify/${esc(c.id.toLowerCase())}/">${icon('seal', 18)}${esc(c.name)}</a>`),
    ...(p.bio ? [`<p class="kds-bio">${esc(p.bio)}</p>`] : []),
    `<div class="kds-actions">`,
    `<a class="kds-btn kds-btn-primary" href="meet/">${icon('calendar')}${verb(p)} a meeting</a>`,
    `<a class="kds-btn" href="${esc(p.slug)}.vcf" download="${esc(vcfName)}">${icon('save')}Save contact</a>`,
    `</div>`,
    `<ul class="kds-list">`,
    ...rows,
    `</ul>`,
    ...(p.credentials?.length ? [credentialSection(p)] : []),
    `<section class="kds-qr" aria-labelledby="kds-qr-h">`,
    `<h2 id="kds-qr-h">Scan to ${lower(p)} a meeting</h2>`,
    `<button type="button" class="kds-qr-tile" id="kds-qr-open" aria-label="Enlarge the QR code">${qr}</button>`,
    `<p>Point a phone camera at the code to ${embeds(p) ? `pick a time on ${first}'s calendar` : books(p) ? `open ${first}'s booking page` : `ask ${first} for a time`}.</p>`,
    `</section>`,
    `</div>`,
    `</article>`,
    foot,
    `<dialog class="kds-dialog" id="kds-qr-dialog" aria-label="QR code: ${lower(p)} a meeting with ${esc(p.name)}">`,
    qr,
    `<b>${verb(p)} a meeting with ${first}</b><span>Scan with a phone camera</span>`,
    `<button type="button">Close</button>`,
    `</dialog>`,
    `</main>`,
    // Enlarge-on-tap is an enhancement: without JavaScript the code is still on the card.
    `<script>(function(){var d=document.getElementById('kds-qr-dialog'),o=document.getElementById('kds-qr-open');if(!d||!o||!d.showModal)return;o.addEventListener('click',function(){d.showModal()});d.addEventListener('click',function(){d.close()})})();</script>`,
    `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`,
  ].join('\n')
  return page({
    title: `${p.name} · ${p.org}`,
    description: `${plainTitle(p)} at ${p.org}. Contact details and a link to ${lower(p)} a meeting.`,
    canonical: `${urls(p).card}/`,
    image: `${urls(p).card}/portrait.jpg`,
    up: '../',
    body,
  })
}

export function meetPage(p) {
  const first = esc(p.givenName)
  const narrow = embeds(p) ? '' : ' kds-narrow'
  const open = [
    `<main class="kds">`,
    `<nav class="kds-top${narrow}"><a class="kds-back" href="../">${icon('back', 18)}${first}'s contact card</a></nav>`,
    `<article class="kds-meet${narrow}">`,
    `<header class="kds-who">`,
    `<img src="../portrait.jpg" alt="" width="52" height="52">`,
    `<div><h1>${verb(p)} a meeting with ${first}</h1><p>${esc(p.title)} · ${esc(p.org)}</p></div>`,
    `</header>`,
  ]
  const close = [`</article>`, foot, `</main>`]
  let middle
  if (!embeds(p) && books(p)) {
    const url = p.booking.page
    middle = [
      `<p class="kds-lede">Pick a time on ${first}'s booking page. It opens in a new tab, and you'll get a calendar invite once you choose a slot.</p>`,
      `<div class="kds-actions">`,
      `<a class="kds-btn kds-btn-primary" href="${esc(url)}" target="_blank" rel="noopener">${icon('calendar')}Open ${first}'s booking page</a>`,
      `<a class="kds-btn" href="mailto:${esc(p.email)}?subject=${encodeURIComponent('Meeting request')}">${icon('mail')}Email ${first}</a>`,
      `</div>`,
      `<p class="kds-alt">Or write to <a href="mailto:${esc(p.email)}">${esc(p.email)}</a>.</p>`,
    ]
  } else if (books(p)) {
    const url = p.booking.url
    const embed = url + (url.includes('?') ? '&' : '?') + 'gv=true'
    const tall = Number(p.booking.frameHeightNarrow) || 1320
    const wide = Number(p.booking.frameHeight) || 820
    middle = [
      `<p class="kds-lede">Pick a time that works for you. It goes straight onto ${first}'s calendar, and Google Calendar emails you the invite.</p>`,
      `<div class="kds-frame" style="--kds-fh:${tall}px;--kds-fh-wide:${wide}px"><iframe src="${esc(embed)}" title="Pick a time with ${esc(p.name)}" loading="eager" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`,
      `<p class="kds-alt">Calendar not loading? <a href="${esc(url)}" target="_blank" rel="noopener">Open the booking page</a>, or email <a href="mailto:${esc(p.email)}?subject=${encodeURIComponent('Meeting request')}">${esc(p.email)}</a>.</p>`,
    ]
  } else {
    const note = `Hi ${p.givenName},\r\n\r\nI'd like to set up a meeting. A few times that work for me:\r\n\r\n- \r\n- \r\n- \r\n`
    const mail = `mailto:${p.email}?subject=${encodeURIComponent('Meeting request')}&body=${encodeURIComponent(note)}`
    middle = [
      `<p class="kds-lede">Send ${first} a short note with a few times that work for you, and you'll get a reply confirming one.</p>`,
      `<div class="kds-actions">`,
      `<a class="kds-btn kds-btn-primary" href="${esc(mail)}">${icon('mail')}Email ${first}</a>`,
      ...(p.linkedin ? [`<a class="kds-btn" href="${esc(p.linkedin)}" target="_blank" rel="noopener">${LINKEDIN_ICON}Message on LinkedIn</a>`] : []),
      `</div>`,
      `<p class="kds-alt">Or write to <a href="mailto:${esc(p.email)}">${esc(p.email)}</a>.</p>`,
    ]
  }
  return page({
    title: `${verb(p)} a meeting with ${p.name}`,
    description: books(p)
      ? `Pick a time ${embeds(p) ? `on ${p.givenName}'s calendar` : `with ${p.givenName}`}. ${plainTitle(p)} at ${p.org}.`
      : `Ask ${p.givenName} for a meeting. ${plainTitle(p)} at ${p.org}.`,
    canonical: `${urls(p).meet}/`,
    image: `${urls(p).card}/portrait.jpg`,
    up: '../../',
    body: [...open, ...middle, ...close].join('\n'),
  })
}

// --- Site --------------------------------------------------------------------
/** Every file of the built site: path under docs/ -> string or Buffer. */
export function outputs(staff = loadStaff()) {
  const src = (name) => readFileSync(join(ROOT, 'src', name))
  const out = {
    CNAME: `${DOMAIN}\n`,
    '.nojekyll': '', // serve the files as they are; no Jekyll pass
    'favicon.svg': src('favicon.svg'),
    'assets/card.css': src('card.css'),
    'assets/kd-mark-white.svg': src('kd-mark-white.svg'),
  }
  for (const p of staff) {
    const qr = qrEncode(urls(p).meet, { ecl: 'M' })
    out[`${p.slug}/index.html`] = cardPage(p)
    out[`${p.slug}/meet/index.html`] = meetPage(p)
    out[`${p.slug}/portrait.jpg`] = p.portraitBytes
    out[`${p.slug}/${p.slug}.vcf`] = vcard(p)
    // Print-ready copies of the code on the card (business cards, slides).
    out[`${p.slug}/meet-qr.svg`] = qrSvg(qr, { quiet: QR_QUIET, title: `Book a meeting with ${p.name}` }) + '\n'
    out[`${p.slug}/meet-qr.png`] = qrPng(qr, { scale: 24, quiet: QR_QUIET })
    for (const c of p.credentials ?? []) {
      const dir = `verify/${c.id.toLowerCase()}`
      out[`${dir}/index.html`] = verifyPage(p, c)
      if (c.ogBytes) out[`${dir}/og.png`] = c.ogBytes
      if (c.squareBytes) out[`${dir}/share.png`] = c.squareBytes
    }
  }
  return out
}

function main(argv) {
  const check = argv.includes('--check')
  let stale = 0
  for (const [file, content] of Object.entries(outputs())) {
    const path = join(ROOT, 'docs', file)
    const want = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8')
    if (existsSync(path) && readFileSync(path).equals(want)) continue
    stale++
    if (check) { console.error(`stale: docs/${file}`); continue }
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, want)
    console.log(`wrote docs/${file}`)
  }
  if (check && stale) { console.error('run `node scripts/build.mjs` and commit the result'); process.exit(1) }
  if (!stale) console.log('docs/ is up to date')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
