// Run: node --test scripts/build.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { qrEncode, qrSvgPath, qrPng, formatInfo, rsRemainder, dataCodewords } from './qr.mjs'
import { loadStaff, outputs, vcard, cardPage, meetPage, verifyPage, verifyUrl, linkedinAdd, urls, books, embeds, programPage, PROGRAM, DOMAIN } from './build.mjs'

// --- QR encoder: vectors from ISO/IEC 18004 ----------------------------------
test('qr: format information matches the spec example (level M, mask 5)', () => {
  assert.equal(formatInfo('M', 5).toString(2).padStart(15, '0'), '100000011001110')
})

test('qr: Reed-Solomon matches the spec example ("01234567", version 1-M)', () => {
  const data = [0x10, 0x20, 0x0c, 0x56, 0x61, 0x80, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11]
  assert.deepEqual(rsRemainder(data, 10), [0xa5, 0x24, 0xd4, 0xc1, 0xed, 0x36, 0xc7, 0x87, 0x2c, 0x55])
})

test('qr: data capacity per version matches the spec table', () => {
  assert.deepEqual([1, 3, 4, 7, 10].map((v) => dataCodewords(v, 'M')), [16, 44, 64, 124, 216])
  assert.deepEqual([1, 5, 10].map((v) => dataCodewords(v, 'H')), [9, 46, 122])
})

test('qr: picks the smallest version and refuses what does not fit', () => {
  assert.equal(qrEncode('https://team.knowdrive.ai/joelauge/meet').version, 3)
  assert.equal(qrEncode('x'.repeat(213)).version, 10)
  assert.throws(() => qrEncode('x'.repeat(214)), /do not fit/)
})

test('qr: structural invariants (finders, timing, dark module)', () => {
  const { modules: m, size } = qrEncode('https://team.knowdrive.ai/joelauge/meet')
  assert.equal(size, 29)
  for (const [ox, oy] of [[0, 0], [size - 7, 0], [0, size - 7]]) {
    for (let i = 0; i < 7; i++) {
      assert.ok(m[oy][ox + i] && m[oy + 6][ox + i] && m[oy + i][ox] && m[oy + i][ox + 6], 'finder ring')
    }
    assert.ok(m[oy + 3][ox + 3], 'finder centre')
    assert.ok(!m[oy + 1][ox + 1], 'finder gap')
  }
  for (let i = 8; i < size - 8; i++) {
    assert.equal(m[6][i], i % 2 === 0, 'horizontal timing')
    assert.equal(m[i][6], i % 2 === 0, 'vertical timing')
  }
  assert.ok(m[size - 8][8], 'dark module')
})

// The symbol for Joel's booking URL, pinned after it was read back with an
// independent decoder (Apple Vision) on 2026-11-23. If this hash moves, the
// encoder's output changed: scan a code again before accepting the new value.
test('qr: the pinned symbol is unchanged', () => {
  const qr = qrEncode('https://team.knowdrive.ai/joelauge/meet', { ecl: 'M' })
  assert.equal(createHash('sha256').update(qrSvgPath(qr, 4)).digest('hex'), '25ebcdce9de30a77e62f3279ff7532aaa5f2fb316ba8cea5f0207e76e76ac9ad')
})

test('qr: png writer emits a valid header and square dimensions', () => {
  const png = qrPng(qrEncode('A'), { scale: 4 })
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  assert.equal(png.readUInt32BE(16), (21 + 8) * 4)
  assert.equal(png.readUInt32BE(20), (21 + 8) * 4)
})

// --- Site --------------------------------------------------------------------
const staff = loadStaff()

test('site: GitHub Pages files and one folder per person', () => {
  const out = outputs(staff)
  assert.equal(out.CNAME, `${DOMAIN}\n`)
  assert.ok('.nojekyll' in out)
  for (const p of staff) {
    for (const file of ['index.html', 'meet/index.html', 'portrait.jpg', `${p.slug}.vcf`, 'meet-qr.svg', 'meet-qr.png']) {
      assert.ok(`${p.slug}/${file}` in out, `${p.slug}/${file}`)
    }
  }
})

test('site: every local link and asset a page references is in the build', () => {
  const out = outputs(staff)
  for (const [file, content] of Object.entries(out)) {
    if (!file.endsWith('.html')) continue
    const dir = file.split('/').slice(0, -1)
    for (const [, ref] of String(content).matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^(https?:|mailto:|tel:|#)/.test(ref)) continue
      const parts = [...dir]
      for (const seg of ref.split('/')) {
        if (seg === '..') parts.pop()
        else if (seg && seg !== '.') parts.push(seg)
      }
      const target = parts.join('/')
      assert.ok(target === '' || target in out || `${target}/index.html` in out, `${file} -> ${ref}`)
    }
  }
})

test('site: the QR, the card button and the vCard all lead to the booking page', () => {
  for (const p of staff) {
    const card = cardPage(p)
    assert.ok(card.includes('href="meet/"'))
    assert.ok(card.includes(qrSvgPath(qrEncode(`https://${DOMAIN}/${p.slug}/meet`), 4)))
    assert.equal(urls(p).meet, `https://${DOMAIN}/${p.slug}/meet`)
    const vcf = vcard(p)
    assert.match(vcf, /^BEGIN:VCARD\r\nVERSION:3\.0\r\n/)
    assert.ok(vcf.includes(`EMAIL;TYPE=INTERNET,WORK:${p.email}\r\n`))
    const note = vcf.replace(/\r\n /g, '').match(/^NOTE:(.*)$/m)[1]
    assert.ok(note.startsWith(`${books(p) ? 'Book' : 'Request'} a meeting: https://${DOMAIN}/${p.slug}/meet`))
    assert.ok(vcf.endsWith('END:VCARD\r\n'))
    for (const line of vcf.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, 'vCard line folding')
    // Unfolding the photo gives back the portrait, byte for byte.
    const photo = vcf.replace(/\r\n /g, '').match(/PHOTO;ENCODING=b;TYPE=JPEG:([^\r]+)/)[1]
    assert.ok(Buffer.from(photo, 'base64').equals(p.portraitBytes))
  }
})

// A person with a Google Calendar schedule gets it embedded; a person without
// one gets an email request on the same URL. Both are checked on the same
// person, so the test does not depend on who currently has a schedule.
test('site: /meet books with a schedule and asks by email without one', () => {
  const schedule = 'https://calendar.google.com/calendar/appointments/schedules/EXAMPLE'
  for (const p of staff) {
    const booking = meetPage({ ...p, booking: { url: schedule } })
    assert.ok(booking.includes(`<iframe src="${schedule}?gv=true"`))
    assert.ok(booking.includes(`<a href="${schedule}" target="_blank" rel="noopener">`))
    assert.ok(booking.includes(`<h1>Book a meeting with ${p.givenName}</h1>`))
    assert.ok(cardPage({ ...p, booking: { url: schedule } }).includes('Book a meeting</a>'))

    const request = meetPage({ ...p, booking: { url: '' } })
    assert.ok(!request.includes('<iframe'))
    assert.ok(request.includes(`<h1>Request a meeting with ${p.givenName}</h1>`))
    assert.ok(request.includes(`href="mailto:${p.email}?subject=Meeting%20request&amp;body=Hi%20${p.givenName}`))
    assert.ok(cardPage({ ...p, booking: { url: '' } }).includes('Request a meeting</a>'))

    for (const html of [booking, request]) assert.ok(html.includes('<a class="kds-back" href="../">'))
  }
})

test('site: the pages as built match each person\'s booking setting', () => {
  for (const p of staff) {
    const html = meetPage(p)
    assert.equal(html.includes('<iframe'), embeds(p))
    if (embeds(p)) assert.ok(html.includes(`<iframe src="${p.booking.url}?gv=true"`))
  }
})

test('site: the LinkedIn row shows the decoded profile path without the numeric suffix', () => {
  const p = staff[0]
  const row = (linkedin) => cardPage({ ...p, linkedin }).match(/<small>LinkedIn<\/small><b>([^<]*)<\/b>/)[1]
  assert.equal(row('https://www.linkedin.com/in/joelauge/'), 'in/joelauge')
  assert.equal(row('https://www.linkedin.com/in/pierre-aug%C3%A9-820740376/'), 'in/pierre-augé')
  assert.equal(row('https://www.linkedin.com/in/raymond-auge/'), 'in/raymond-auge')
  assert.equal(row('https://www.linkedin.com/in/ana-facade/'), 'in/ana-facade')
})

test('site: an external booking page is linked from /meet, not embedded', () => {
  const p = { ...staff[0], booking: { url: '', page: 'https://example.com/book-me' } }
  const html = meetPage(p)
  assert.ok(!html.includes('<iframe'))
  assert.ok(html.includes('href="https://example.com/book-me" target="_blank" rel="noopener"'))
  assert.ok(cardPage(p).includes('Book a meeting</a>'))
})

// Each credential has a public page that its certificate and LinkedIn entry
// point to; the holder's card links to it and names the issuer.
test('site: every credential has a verify page, linked from the card and from LinkedIn', () => {
  const out = outputs(staff)
  const holders = staff.filter((p) => p.credentials?.length)
  assert.ok(holders.length > 0)
  const ids = new Set()
  for (const p of holders) {
    for (const c of p.credentials) {
      assert.ok(!ids.has(c.id), `duplicate credential id ${c.id}`)
      ids.add(c.id)
      const path = `verify/${c.id.toLowerCase()}/index.html`
      assert.ok(path in out, path)
      const page = verifyPage(p, c)
      assert.ok(page.includes(`<link rel="canonical" href="${verifyUrl(c)}">`))
      assert.ok(page.includes(`<code>${c.id}</code>`) && page.includes(p.name))
      assert.ok(cardPage(p).includes(`href="../verify/${c.id.toLowerCase()}/"`))
      const li = new URL(linkedinAdd(c))
      assert.equal(li.searchParams.get('certUrl'), verifyUrl(c))
      assert.equal(li.searchParams.get('certId'), c.id)
      assert.equal(li.searchParams.get('organizationId'), '113021720')
      assert.ok(vcard(p).replace(/\r\n /g, '').includes(c.id))
      // The link preview is the rendered share card, at LinkedIn's 1.91:1 size.
      if (c.ogBytes) {
        assert.ok(`verify/${c.id.toLowerCase()}/og.png` in out)
        assert.equal(c.ogBytes.readUInt32BE(16), 1200)
        assert.equal(c.ogBytes.readUInt32BE(20), 627)
        assert.ok(page.includes(`<meta property="og:image" content="${verifyUrl(c)}og.png">`))
        assert.ok(page.includes('<meta name="twitter:card" content="summary_large_image">'))
      }
    }
  }
})

// Every page ends with the way into the program, and the program page shows
// upcoming cohorts when there are any and a notify-me state when there are none.
test('program: every page links to /architect/, which plays the welcome video in our own player', () => {
  const out = outputs(staff)
  for (const [file, html] of Object.entries(out)) {
    if (!file.endsWith('.html') || file.startsWith('architect/')) continue
    assert.ok(String(html).includes('class="kds-become"'), `${file} has the program link`)
  }
  const page = String(out['architect/index.html'])
  const v = PROGRAM.video
  assert.ok(page.includes(`<video src="media/${v.file}" poster="media/${v.poster}"`))
  for (const f of [v.file, v.poster, v.sprite.file]) assert.ok(`architect/media/${f}` in out, f)
  assert.ok('assets/player.js' in out && page.includes('src="../assets/player.js"'))
  // One chapter link per chapter, each at its start second, in order.
  const starts = [...page.matchAll(/data-kdv-seek="([\d.]+)"/g)].map((m) => Number(m[1]))
  assert.deepEqual(starts, v.chapters.map((c) => c.t))
  assert.ok(starts.every((t) => t < v.duration))
})

test('program: cohorts render as upcoming, or as an empty state', () => {
  const none = programPage(staff, [])
  assert.ok(none.includes('The next public cohort isn’t scheduled yet'))
  const open = { name: 'Cohort 2', status: 'open', start: '2027-02-01', end: '2027-02-19', seats: 8, seatsLeft: 5, sessions: [{ date: '2027-02-01', title: 'VORAS, atoms and stores', time: '9 AM – 12 PM ET' }] }
  const html = programPage(staff, [open, { name: 'Cohort 1', status: 'completed', start: '2026-11-13', end: '2026-12-04' }])
  assert.ok(!html.includes('isn’t scheduled yet'))
  assert.ok(html.includes('<h3>Cohort 2</h3>') && html.includes('5 of 8 seats left') && html.includes('Reserve a seat'))
  assert.ok(html.indexOf('Cohort 2') < html.indexOf('Past cohorts'))
})

// The page always ends with the full sign-up form. The hero carries the short
// one only while no cohort is enrolling; then it offers "Reserve a seat".
test('program: cohort sign-up in the hero when nothing is enrolling, and always near the bottom', () => {
  const none = programPage(staff, [])
  assert.ok(none.includes('data-kdi="hero"') && none.includes('data-kdi="close"') && none.includes('id="notify"'))
  assert.ok(none.includes(`data-api="${PROGRAM.interestApi}"`))
  assert.ok(none.includes('class="kdi-hp" name="website"'), 'honeypot field')
  assert.ok(none.includes('href="#notify">Notify me</a>'))
  const open = programPage(staff, [{ name: 'Cohort 2', status: 'open', start: '2027-02-01', end: '2027-02-19' }])
  assert.ok(!open.includes('data-kdi="hero"') && open.includes('data-kdi="close"') && open.includes('>Reserve a seat</a>'))
})
