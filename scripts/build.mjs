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
    if (['assets', 'docs', 'favicon', 'verify', 'architect', 'program'].includes(p.slug)) fail(`slug "${p.slug}" is reserved`)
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
function page({ title, description, canonical, image, imageSize, up, body, css = [], theme = '#fbfaff' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="${theme}">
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
<link rel="stylesheet" href="${up}assets/card.css">${css.map((c) => `\n<link rel="stylesheet" href="${up}assets/${c}">`).join('')}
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

// Every page ends with the way into the certification program.
const foot = (up) => [
  `<a class="kds-become" href="${up}${PROGRAM.slug}/"><span class="kds-become-ico">${icon('seal', 22)}</span><span><b>Become a Certified KnowDrive Architect</b><small>Live training, a capstone on your own content, and a verifiable credential</small></span>${icon('chevron', 18)}</a>`,
  `<p class="kds-foot"><a href="${PRODUCT.url}">${PRODUCT.name}</a> · ${PRODUCT.tagline}</p>`,
].join('\n')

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
    foot('../../'),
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
    foot('../'),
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
  const close = [`</article>`, foot('../../'), `</main>`]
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

// --- Architect Program ----------------------------------------------------------
// /architect/: what the program is, the welcome video, pricing, and the cohorts
// in program/cohorts.json. Every card, booking and verify page links here.
export const PROGRAM = {
  slug: 'architect',
  name: 'KnowDrive Architect Program',
  credential: 'Certified KnowDrive Architect',
  // The welcome video, served from program/media/. Chapters are in seconds.
  video: {
    title: 'Welcome to the KnowDrive Architect Program',
    file: 'architect-welcome.mp4', poster: 'poster.jpg', duration: 172.4,
    sprite: { file: 'thumbs.jpg', every: 2, cols: 10, w: 192, h: 108, count: 86 },
    chapters: [
      { t: 0, title: 'Welcome' },
      { t: 28, title: 'Four parts' },
      { t: 59, title: 'Each session' },
      { t: 79.5, title: 'Six outcomes' },
      { t: 130, title: 'To certify' },
      { t: 157.5, title: 'What’s next' },
    ],
  },
  contact: 'joel@recoursellm.com',
  // Sign-ups for the next cohort go to the inbound Worker (Recourse-Software-Inc/kd-inbound,
  // POST /api/interest). If it can't be reached, the form offers an email to Joel instead.
  interestApi: 'https://kd-inbound.joelauge.workers.dev/api/interest',
}
const COHORT_STATUS = { open: 'Enrolling', waitlist: 'Waitlist', full: 'Full', completed: 'Completed' }

export function loadCohorts(file = join(ROOT, 'program', 'cohorts.json')) {
  if (!existsSync(file)) return []
  const list = JSON.parse(readFileSync(file, 'utf8'))
  list.forEach((c, i) => {
    const fail = (msg) => { throw new Error(`program/cohorts.json[${i}]: ${msg}`) }
    if (!c.name) fail('"name" is required')
    if (!(c.status in COHORT_STATUS)) fail(`"status" must be one of ${Object.keys(COHORT_STATUS).join(', ')}`)
    for (const k of ['start', 'end']) if (!/^\d{4}-\d{2}-\d{2}$/.test(c[k] ?? '')) fail(`"${k}" must be YYYY-MM-DD`)
    if (c.registerUrl && !/^https:\/\/[^\s"<>]+$/.test(c.registerUrl)) fail('"registerUrl" must be an https URL')
    for (const s of c.sessions ?? []) if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date ?? '')) fail('each session needs "date" as YYYY-MM-DD')
  })
  return list
}

const shortDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1].slice(0, 3)} ${d}` }
const dateRange = (a, b) => {
  const [ya, ma] = a.split('-'), [yb, mb] = b.split('-')
  if (ya !== yb) return `${shortDate(a)}, ${ya} – ${shortDate(b)}, ${yb}`
  return ma === mb ? `${shortDate(a)} – ${Number(b.split('-')[2])}, ${yb}` : `${shortDate(a)} – ${shortDate(b)}, ${yb}`
}
const enquire = (subject) => `mailto:${PROGRAM.contact}?subject=${encodeURIComponent(subject)}`

const OUTCOMES = [
  ['Explain the engine', 'Walk a client’s tech lead through VORAS, atoms and the four live masks: entitlement, store, tag and version.'],
  ['Design and load a corpus', 'Lay out tags and paths for real content, ingest it through the right channel, and verify every write by content hash.'],
  ['Pick the right retrieval', 'Choose hybrid, vector or full-text search for each question, narrow with tags, and tune distance for the client’s data.'],
  ['Build extraction flows', 'Turn a corpus into structured output and a coverage dashboard with KnowDrive’s server skills, packaged as a reusable skill.'],
  ['Work as a team', 'Capture and resume work with KD:Narrative, hand a stream to a teammate, and share access with least-privilege tokens.'],
  ['Size the deployment', 'Estimate a client’s monthly bill from atoms, storage and searches, and recommend cloud or on-prem.'],
]
const STEPS = [
  ['Setup', '1 hour', 'Your own KnowDrive sandbox, an MCP client connected, and a 45-minute assessment so Session 1 starts at your level.'],
  ['Session 1 · VORAS, atoms and stores', '3 hours live', 'Why KnowDrive cuts content the way it does. Lab: design a tag vocabulary and fill your store with verified writes.'],
  ['Session 2 · Retrieval', '3 hours live', 'Hybrid, vector and full-text search, tag narrowing and multi-hop questions. Lab: 12 graded retrieval challenges.'],
  ['Session 3 · Extraction, dashboards and teamwork', '3 hours live', 'Server skills, extraction flows, dashboards and KD:Narrative. Lab: extract structured data and chart coverage.'],
  ['Capstone', 'About 4 days', 'Load one of your own corpora and build an end-to-end extraction flow, then demo it as if to a client in a 60-minute review.'],
  ['Certification', 'Pass mark 80%', 'Your credential gets a public record and an Add to LinkedIn button. Missed the mark? You get another go during office hours.'],
  ['Office hours', '30 days', 'An hour a week with the KnowDrive team for corpus design, stubborn flows, cost questions and client go-lives.'],
]

function cohortItem(c) {
  const status = COHORT_STATUS[c.status]
  const seats = c.seats ? `${c.seatsLeft ?? c.seats} of ${c.seats} seats left` : ''
  const sessions = (c.sessions ?? []).map((s) => `<li><b>${esc(shortDate(s.date))}</b><span>${esc([s.title, s.time].filter(Boolean).join(' · '))}</span></li>`).join('')
  const open = c.status === 'open' || c.status === 'waitlist'
  const cta = open
    ? `<a class="kdp-btn kdp-btn-primary" href="${esc(c.registerUrl || enquire(`${c.status === 'open' ? 'Reserve a seat' : 'Join the waitlist'}: ${PROGRAM.name}, ${c.name}`))}"${c.registerUrl ? ' target="_blank" rel="noopener"' : ''}>${c.status === 'open' ? 'Reserve a seat' : 'Join the waitlist'}</a>`
    : ''
  return `<li class="kdp-cohort kdp-${esc(c.status)}"><div class="kdp-cohort-head"><span class="kdp-status">${status}</span><h3>${esc(c.name)}</h3><p>${esc(dateRange(c.start, c.end))}${c.format ? ` · ${esc(c.format)}` : ''}${c.timezone ? ` · ${esc(c.timezone)}` : ''}</p>${c.note ? `<p class="kdp-note">${esc(c.note)}</p>` : ''}</div>${sessions ? `<ul class="kdp-sessions">${sessions}</ul>` : ''}<div class="kdp-cohort-foot">${seats ? `<span>${esc(seats)}</span>` : ''}${cta}</div></li>`
}

const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
const PLAY_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path class="i-play" fill="currentColor" d="M8 5.5v13a1 1 0 0 0 1.5.86l10.6-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/><path class="i-pause" fill="currentColor" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>'
const ctrlIcon = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`

// KnowDrive's own player: a native <video> that src/player.js dresses with
// chapter markers, hover previews, speed, picture-in-picture and fullscreen.
function videoPlayer(v) {
  const media = 'media/'
  const cfg = { duration: v.duration, chapters: v.chapters, sprite: { ...v.sprite, url: `${media}${v.sprite.file}` } }
  return [
    `<div class="kdv" data-kdv="${esc(JSON.stringify(cfg))}" style="--kdv-sw:${v.sprite.w * v.sprite.cols}px">`,
    `<div class="kdv-stage" tabindex="-1">`,
    `<video src="${media}${esc(v.file)}" poster="${media}${esc(v.poster)}" preload="metadata" playsinline controls aria-label="${esc(v.title)}"></video>`,
    `<button type="button" class="kdv-big" aria-label="Play: ${esc(v.title)}"><span class="kdv-big-btn">${PLAY_ICON}</span><span class="kdv-big-cap"><b>${esc(v.title)}</b><small>${fmtTime(v.duration)} · ${v.chapters.length} chapters</small></span></button>`,
    `<div class="kdv-ctrl">`,
    `<div class="kdv-tip" aria-hidden="true"><span class="kdv-tip-img"></span><b class="kdv-tip-c"></b><span class="kdv-tip-t"></span></div>`,
    `<div class="kdv-bar" role="slider" tabindex="0" aria-label="Seek" aria-valuemin="0" aria-valuemax="${Math.round(v.duration)}" aria-valuenow="0"><span class="kdv-rail"><span class="kdv-buf"></span><span class="kdv-fill"></span><span class="kdv-ticks"></span></span><span class="kdv-knob"></span></div>`,
    `<div class="kdv-row">`,
    `<button type="button" class="kdv-btn kdv-play" aria-label="Play">${PLAY_ICON}</button>`,
    `<span class="kdv-time">0:00 / ${fmtTime(v.duration)}</span>`,
    `<span class="kdv-now">${esc(v.chapters[0].title)}</span>`,
    `<span class="kdv-gap"></span>`,
    `<span class="kdv-vols"><button type="button" class="kdv-btn kdv-mute" aria-label="Mute">${ctrlIcon('<path class="i-spk" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path class="i-on" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/><path class="i-off" d="m16 9.5 5 5m0-5-5 5"/>')}</button><input class="kdv-vol" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume"></span>`,
    `<button type="button" class="kdv-btn kdv-speed" aria-label="Playback speed 1×">1×</button>`,
    `<button type="button" class="kdv-btn kdv-pip" aria-label="Picture in picture">${ctrlIcon('<rect x="3" y="5" width="18" height="14" rx="2.5"/><rect x="12" y="11" width="7" height="6" rx="1.2" fill="currentColor" stroke="none"/>')}</button>`,
    `<button type="button" class="kdv-btn kdv-fs" aria-label="Full screen">${ctrlIcon('<path class="i-in" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/><path class="i-out" d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>')}</button>`,
    `</div>`,
    `</div>`,
    `</div>`,
    `<ol class="kdv-chapters" aria-label="Chapters">${v.chapters.map((c, i) => `<li><a href="#t=${Math.floor(c.t)}" data-kdv-seek="${c.t}" data-i="${i}"><span>${fmtTime(c.t)}</span>${esc(c.title)}</a></li>`).join('')}</ol>`,
    `</div>`,
  ].join('\n')
}

// "Tell me when the next cohort opens." The hero carries the short form (email
// only) while no cohort is enrolling; the bottom of the page always carries
// the full one. src/interest.js posts it.
function interestForm(placement, full) {
  const id = (f) => `kdi-${placement}-${f}`
  const fields = full
    ? [
        `<div class="kdi-field"><label for="${id('name')}">Name</label><input id="${id('name')}" name="name" autocomplete="name" maxlength="120"></div>`,
        `<div class="kdi-field"><label for="${id('email')}">Work email</label><input id="${id('email')}" name="email" type="email" autocomplete="email" required maxlength="200"></div>`,
        `<div class="kdi-field"><label for="${id('company')}">Company <span>optional</span></label><input id="${id('company')}" name="company" autocomplete="organization" maxlength="160"></div>`,
      ]
    : [`<label class="kdi-sr" for="${id('email')}">Work email</label><input id="${id('email')}" name="email" type="email" autocomplete="email" required maxlength="200" placeholder="you@company.com">`]
  return [
    `<form class="kdi kdi-${full ? 'full' : 'inline'}" data-kdi="${esc(placement)}" action="${esc(enquire(`Notify me: next ${PROGRAM.name} cohort`))}" method="get" novalidate>`,
    `<div class="kdi-row">${fields.join('')}<button class="kdp-btn kdp-btn-primary" type="submit">${icon('mail')}<span>Notify me</span></button></div>`,
    `<input class="kdi-hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">`,
    `<p class="kdi-note">You’ll get one confirmation now and an email when the next cohort’s dates are set. Unsubscribe anytime.</p>`,
    `<p class="kdi-msg" role="status" aria-live="polite"></p>`,
    `</form>`,
  ].join('')
}

export function programPage(staff, cohorts) {
  const upcoming = cohorts.filter((c) => c.status !== 'completed').sort((a, b) => a.start.localeCompare(b.start))
  const enrolling = upcoming.filter((c) => c.status === 'open' || c.status === 'waitlist')
  const past = cohorts.filter((c) => c.status === 'completed').sort((a, b) => b.start.localeCompare(a.start))
  // Everyone who holds a credential.
  const certified = staff.filter((p) => p.credentials?.length)
  const v = PROGRAM.video
  const body = [
    `<div class="kdp">`,
    `<header class="kdp-hero">`,
    `<div class="kdp-glow" aria-hidden="true"></div>`,
    `<nav class="kdp-nav"><a class="kdp-brand" href="${PRODUCT.url}"><img src="../assets/kd-mark-white.svg" alt="" width="34" height="24">${PRODUCT.name}</a><a class="kdp-navlink" href="#pricing">Pricing</a><a class="kdp-navlink" href="#cohorts">Cohorts</a></nav>`,
    `<div class="kdp-hero-in">`,
    `<div class="kdp-hero-copy">`,
    `<p class="kdp-pill">${icon('seal', 18)}Certification program</p>`,
    `<h1>Become a Certified <em>KnowDrive</em> Architect</h1>`,
    `<p class="kdp-lede">Three live sessions, hands-on labs in your own sandbox, and a capstone on your own content. You finish able to design, load and operate KnowDrive for clients, with a credential anyone can verify.</p>`,
    enrolling.length
      ? `<div class="kdp-ctas"><a class="kdp-btn kdp-btn-primary" href="#cohorts">Reserve a seat</a><a class="kdp-btn kdp-btn-ghost" href="#pricing">Pricing</a></div>`
      : `<div class="kdp-hero-form"><p class="kdi-lead"><b>The next cohort isn’t scheduled yet.</b> Leave your email and you’ll hear first.</p>${interestForm('hero', false)}<p class="kdp-hero-links"><a href="#pricing">See pricing</a><a href="#cohorts">Private cohort for your team</a></p></div>`,
    `</div>`,
    videoPlayer(v),
    `</div>`,
    `<ul class="kdp-stats">`,
    `<li><b>3 × 3 h</b><span>Live virtual sessions</span></li>`,
    `<li><b>90 min</b><span>Hands-on lab every session</span></li>`,
    `<li><b>1</b><span>Capstone on your own corpus</span></li>`,
    `<li><b>30 days</b><span>Weekly office hours after</span></li>`,
    `</ul>`,
    `</header>`,

    `<main class="kdp-main">`,
    `<section class="kdp-sec">`,
    `<h2>What a certified architect can do</h2>`,
    `<p class="kdp-sub">Six things, unaided, in an empty store. The capstone checks every one.</p>`,
    `<ol class="kdp-outcomes">${OUTCOMES.map(([t, d]) => `<li><h3>${esc(t)}</h3><p>${esc(d)}</p></li>`).join('')}</ol>`,
    `</section>`,

    `<section class="kdp-sec">`,
    `<h2>How the program runs</h2>`,
    `<p class="kdp-sub">About three weeks from first login to certification. Every live session is a 75-minute walkthrough, a 90-minute lab and a 15-minute wrap-up, and each lab builds on the last.</p>`,
    `<ol class="kdp-steps">${STEPS.map(([t, d, x]) => `<li><div class="kdp-step-head"><h3>${esc(t)}</h3><span>${esc(d)}</span></div><p>${esc(x)}</p></li>`).join('')}</ol>`,
    `</section>`,

    `<section class="kdp-sec" id="pricing">`,
    `<h2>Pricing</h2>`,
    `<p class="kdp-sub">Everything in the program is included in the seat price: the live sessions, labs, a sandbox for the length of the program, the capstone review, the credential and 30 days of office hours.</p>`,
    `<div class="kdp-prices">`,
    `<article class="kdp-price"><h3>Per seat</h3><p class="kdp-amount">$2,560</p><p>Join a scheduled cohort with architects from other teams.</p><ul><li>3 live sessions and 4 graded labs</li><li>Capstone review and certification</li><li>30 days of weekly office hours</li></ul><a class="kdp-btn kdp-btn-ghost" href="#cohorts">See cohorts</a></article>`,
    `<article class="kdp-price kdp-price-feature"><p class="kdp-tag">For partner teams</p><h3>Private cohort</h3><p class="kdp-amount">$7,680</p><p>Up to three architects from your team, on your schedule, with the capstone built on your own client content.</p><ul><li>Sessions tuned from your team’s assessment</li><li>Capstone on your real corpus</li><li>Everything in the per-seat program</li></ul><a class="kdp-btn kdp-btn-primary" href="${esc(enquire(`Private cohort: ${PROGRAM.name}`))}">Ask about a private cohort</a></article>`,
    `</div>`,
    `<p class="kdp-fine">Sandboxes are free during the program. To keep yours afterwards it’s $320 a month, cancel anytime.</p>`,
    `</section>`,

    `<section class="kdp-sec" id="cohorts">`,
    `<h2>Upcoming cohorts</h2>`,
    upcoming.length
      ? `<ul class="kdp-cohorts">${upcoming.map(cohortItem).join('')}</ul>`
      : `<div class="kdp-empty"><span class="kdp-empty-ico">${icon('calendar', 26)}</span><div><h3>The next public cohort isn’t scheduled yet</h3><p>Tell us you’re interested and you’ll hear first when dates are set. Teams can start sooner with a private cohort.</p></div><div class="kdp-empty-ctas"><a class="kdp-btn kdp-btn-primary" href="#notify">Notify me</a><a class="kdp-btn kdp-btn-ghost" href="${esc(enquire(`Private cohort: ${PROGRAM.name}`))}">Private cohort</a></div></div>`,
    past.length ? `<h3 class="kdp-past-h">Past cohorts</h3><ul class="kdp-cohorts kdp-past">${past.map(cohortItem).join('')}</ul>` : '',
    `</section>`,

    certified.length
      ? `<section class="kdp-sec"><h2>Certified architects</h2><p class="kdp-sub">Every credential has a public record that employers and clients can check.</p><ul class="kdp-people">${certified.map((p) => `<li><a href="../${esc(p.slug)}/"><img src="../${esc(p.slug)}/portrait.jpg" alt="" width="64" height="64"><span><b>${esc(p.name)}</b><small>${esc(p.org)}</small></span></a></li>`).join('')}</ul></section>`
      : '',

    `<section class="kdp-sec" id="notify"><div class="kdp-notify"><div class="kdp-notify-copy"><span class="kdp-notify-ico">${icon('seal', 26)}</span><h2>Be first into the next cohort</h2><p>Cohorts are small and seats go to the people on this list first. Leave your email and you’ll hear before the dates are posted.</p></div>${interestForm('close', true)}</div></section>`,
    `<section class="kdp-sec kdp-close">`,
    `<h2>Questions before you enrol?</h2>`,
    `<p class="kdp-sub">Talk to Joel Augé, who runs the program, about fit, prerequisites or a date for your team.</p>`,
    `<div class="kdp-ctas"><a class="kdp-btn kdp-btn-primary" href="../joelauge/meet/">${icon('calendar')}Book a call</a><a class="kdp-btn kdp-btn-ghost" href="${esc(enquire(PROGRAM.name))}">${icon('mail')}Email ${PROGRAM.contact}</a></div>`,
    `</section>`,
    `</main>`,
    `<p class="kds-foot"><a href="${PRODUCT.url}">${PRODUCT.name}</a> · ${PRODUCT.tagline}</p>`,
    `</div>`,
    `<script src="../assets/player.js" defer></script>`,
    `<script src="../assets/interest.js" data-api="${esc(PROGRAM.interestApi)}" data-contact="${esc(PROGRAM.contact)}" defer></script>`,
    `<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org', '@type': 'Course', name: PROGRAM.name,
      description: 'Live training, hands-on labs and a capstone that certify architects to design, load and operate KnowDrive.',
      provider: { '@type': 'Organization', name: ISSUER.name, url: ISSUER.url },
      educationalCredentialAwarded: PROGRAM.credential,
      video: {
        '@type': 'VideoObject', name: PROGRAM.video.title,
        description: 'What the KnowDrive Architect Program covers, how it runs, and what it takes to certify.',
        thumbnailUrl: `${ORIGIN}/${PROGRAM.slug}/media/${PROGRAM.video.poster}`, contentUrl: `${ORIGIN}/${PROGRAM.slug}/media/${PROGRAM.video.file}`,
        uploadDate: '2026-11-28', duration: `PT${Math.floor(PROGRAM.video.duration / 60)}M${Math.round(PROGRAM.video.duration % 60)}S`,
        hasPart: PROGRAM.video.chapters.map((c, i, all) => ({ '@type': 'Clip', name: c.title, startOffset: Math.floor(c.t), endOffset: Math.floor(all[i + 1]?.t ?? PROGRAM.video.duration), url: `${ORIGIN}/${PROGRAM.slug}/#t=${Math.floor(c.t)}` })),
      },
    }).replace(/</g, '\\u003c')}</script>`,
  ].join('\n')
  const og = existsSync(join(ROOT, 'staff', 'og', 'program.png'))
  return page({
    title: `Become a ${PROGRAM.credential}`,
    description: 'Three live sessions, hands-on labs in your own KnowDrive sandbox, and a capstone on your own content. Earn a credential anyone can verify.',
    canonical: `${ORIGIN}/${PROGRAM.slug}/`,
    image: og ? `${ORIGIN}/${PROGRAM.slug}/og.png` : `${ORIGIN}/favicon.svg`,
    imageSize: og ? [1200, 627] : undefined,
    up: '../',
    body,
    css: ['program.css'],
    theme: '#15151f',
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
    'assets/program.css': src('program.css'),
    'assets/player.js': src('player.js'),
    'assets/interest.js': src('interest.js'),
    [`${PROGRAM.slug}/index.html`]: programPage(staff, loadCohorts()),
  }
  for (const f of readdirSync(join(ROOT, 'program', 'media'))) out[`${PROGRAM.slug}/media/${f}`] = readFileSync(join(ROOT, 'program', 'media', f))
  const programOg = join(ROOT, 'staff', 'og', 'program.png')
  if (existsSync(programOg)) out[`${PROGRAM.slug}/og.png`] = readFileSync(programOg)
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
