#!/usr/bin/env python3
"""Render the share images for each credential into staff/og/.

  staff/og/<id>.png         1200x627, the link preview (og:image) for /verify/<id>/
  staff/og/<id>-square.png  1200x1200, for a LinkedIn post or the certification's Media
  staff/og/program.png      1200x627, the link preview for /architect/

The site build copies the first into docs/ and names it in the page's meta
tags. Run this after adding or changing a credential, then run the build.
Needs Python 3, Playwright (pip install playwright) and Chrome or Chromium.

Usage: python3 scripts/og_cards.py [--chrome /path/to/chrome]
"""
import asyncio, base64, html, json, pathlib, sys
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC, STAFF, OUT = ROOT / 'src' / 'og', ROOT / 'staff', ROOT / 'staff' / 'og'
b64 = lambda p: base64.b64encode(p.read_bytes()).decode()
MONTHS = 'January February March April May June July August September October November December'.split()

def long_date(iso):
    y, m, d = map(int, iso.split('-'))
    return f'{MONTHS[m - 1]} {d}, {y}'

FONTS = f"""
@font-face{{font-family:J;src:url(data:font/woff2;base64,{b64(SRC / 'plus-jakarta-sans.woff2')}) format('woff2');font-weight:200 800}}
@font-face{{font-family:M;src:url(data:font/woff2;base64,{b64(SRC / 'jetbrains-mono.woff2')}) format('woff2');font-weight:100 800}}"""
LOGO = f"data:image/jpeg;base64,{b64(SRC / 'kd-mark-hdr.jpg')}"

# Shared look: KnowDrive ink ground, violet ring and rule, mint for "verified".
BASE = FONTS + """
*{box-sizing:border-box;margin:0}
body{width:var(--w);height:var(--h);overflow:hidden;font-family:J,sans-serif;color:#ECEBF7;background:#15151F}
.card{position:relative;width:100%;height:100%;overflow:hidden;
  background:radial-gradient(900px 600px at 88% 12%,rgba(108,92,231,.38),transparent 62%),radial-gradient(700px 500px at 0% 110%,rgba(124,231,196,.10),transparent 60%),#15151F}
.grid{position:absolute;inset:0;background-image:linear-gradient(rgba(185,175,250,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(185,175,250,.06) 1px,transparent 1px);background-size:48px 48px;
  -webkit-mask-image:radial-gradient(circle at 80% 40%,#000,transparent 70%)}
.brand{display:flex;align-items:center;gap:16px}
.brand img{border-radius:14px;display:block}
.brand b{font-weight:800;letter-spacing:-.02em;color:#fff}
.brand span{display:block;font-weight:600;color:#9A95B5}
.kind{display:inline-flex;align-items:center;gap:10px;font-weight:700;color:#7CE7C4;background:rgba(124,231,196,.10);border:1px solid rgba(124,231,196,.28);border-radius:999px}
.kind i{width:10px;height:10px;border-radius:50%;background:#7CE7C4;display:block}
.title{font-weight:800;letter-spacing:-.035em;line-height:1.02;color:#fff}
.title em{font-style:normal;color:#B9AFFA}
.name{font-weight:800;letter-spacing:-.03em;line-height:1.05;color:#fff}
.org{font-weight:700;color:#B9B4D6}
.meta{display:flex;font-weight:600;color:#9A95B5}
.meta b{display:block;font-weight:600;color:#ECEBF7;margin-top:6px}
.meta .id b{font-family:M;color:#B9AFFA}
.seal{position:relative;border-radius:50%;display:grid;place-items:center;
  box-shadow:0 0 0 4px #6C5CE7,0 0 0 16px #15151F,0 0 0 18px rgba(185,175,250,.28),0 40px 80px rgba(0,0,0,.5)}
.seal img{width:100%;height:100%;border-radius:50%;object-fit:cover;display:block}
.seal .tag{position:absolute;left:50%;transform:translateX(-50%);white-space:nowrap;font-weight:800;color:#15151F;background:#7CE7C4;border-radius:999px;letter-spacing:-.01em}
.url{font-family:M;font-weight:600;color:#7C78A0}
.bar{position:absolute;left:0;top:0;bottom:0;width:10px;background:#6C5CE7}
"""

WIDE = BASE + """
:root{--w:1200px;--h:627px}
.wrap{position:absolute;inset:0;padding:56px 64px 52px 82px;display:grid;grid-template-columns:1fr 300px;gap:48px}
.left{display:flex;flex-direction:column;min-width:0}
.brand img{width:64px}.brand b{font-size:30px}.brand span{font-size:15px;margin-top:2px}
.kind{margin-top:44px;align-self:flex-start;font-size:18px;padding:8px 16px}
.title{font-size:56px;margin-top:18px}
.name{font-size:40px;margin-top:22px}
.org{font-size:24px;margin-top:6px}
.meta{margin-top:auto;gap:44px;font-size:15px}.meta b{font-size:20px}
.right{display:flex;align-items:center;justify-content:center}
.seal{width:260px;height:260px}
.seal .tag{bottom:-18px;font-size:17px;padding:8px 16px}
.url{font-size:14px;margin-top:52px;text-align:center}
"""

SQUARE = BASE + """
:root{--w:1200px;--h:1200px}
.wrap{position:absolute;inset:0;padding:84px 96px 80px 110px;display:flex;flex-direction:column}
.brand img{width:84px}.brand b{font-size:40px}.brand span{font-size:19px;margin-top:3px}
.mid{display:grid;grid-template-columns:1fr 360px;gap:56px;align-items:center;margin-top:84px}
.kind{font-size:24px;padding:10px 20px}
.title{font-size:84px;margin-top:26px}
.seal{width:340px;height:340px}
.seal .tag{bottom:-22px;font-size:22px;padding:10px 20px}
.name{font-size:72px;margin-top:96px}
.what{font-size:26px;line-height:1.45;font-weight:500;color:#9A95B5;margin-top:22px;max-width:880px}
.org{font-size:34px;margin-top:10px}
.meta{margin-top:auto;gap:64px;font-size:20px}.meta b{font-size:28px;margin-top:8px}
.url{font-size:20px;margin-top:36px}
"""

def render(p, c, square):
    e = html.escape
    url = f"team.knowdrive.ai/verify/{c['id'].lower()}"
    portrait = f"data:image/jpeg;base64,{b64(STAFF / p['portrait'])}"
    brand = f'<div class="brand"><img src="{LOGO}" alt=""><div><b>KnowDrive</b><span>Recourse Software Inc.</span></div></div>'
    kind = '<p class="kind"><i></i>Verified credential</p>'
    title = '<h1 class="title">Certified <em>KnowDrive</em> Architect</h1>'
    seal = f'<div class="seal"><img src="{portrait}" alt=""><span class="tag">Certified Architect</span></div>'
    who = f'<p class="name">{e(p["name"])}</p><p class="org">{e(p["org"])}</p>'
    meta = (f'<div class="meta"><div>Issued<b>{long_date(c["issued"])}</b></div>'
            f'<div class="id">Credential ID<b>{e(c["id"])}</b></div><div>Issuer<b>KnowDrive.ai</b></div></div>')
    if square:
        body = (f'<div class="wrap">{brand}<div class="mid"><div>{kind}{title}</div>{seal}</div>{who}'
                f'<p class="what">Completed the KnowDrive Architect Program: stores and atoms, hybrid retrieval, extraction flows and team workflows.</p>{meta}'
                f'<p class="url">{url}</p></div>')
    else:
        body = (f'<div class="wrap"><div class="left">{brand}{kind}{title}{who}{meta}</div>'
                f'<div class="right">{seal}</div></div>')
    css = SQUARE if square else WIDE
    return f'<!DOCTYPE html><html><head><meta charset="utf-8"><style>{css}</style></head><body><div class="card"><div class="grid"></div><div class="bar"></div>{body}</div></body></html>'

def program_card():
    body = (f'<div class="wrap"><div class="left"><div class="brand"><img src="{LOGO}" alt=""><div><b>KnowDrive</b><span>Recourse Software Inc.</span></div></div>'
            '<p class="kind"><i></i>Certification program</p>'
            '<h1 class="title">Become a Certified <em>KnowDrive</em> Architect</h1>'
            '<p class="org" style="margin-top:20px;font-weight:600;font-size:22px;line-height:1.45;max-width:640px">Three live sessions, hands-on labs and a capstone on your own content. Finish with a credential anyone can verify.</p>'
            '<div class="meta"><div>Live sessions<b>3 × 3 hours</b></div><div>Office hours<b>30 days</b></div><div>Credential<b>Verifiable</b></div></div></div>'
            '<div class="right"><div class="seal medal"><span class="kd">KD</span><span class="tag">Certified Architect</span></div></div></div>')
    css = WIDE + '.medal{background:radial-gradient(circle at 35% 30%,#2C2C3C,#0C0C14 72%)}.medal .kd{font-weight:800;font-size:96px;letter-spacing:-.05em;color:#B9AFFA}'
    return f'<!DOCTYPE html><html><head><meta charset="utf-8"><style>{css}</style></head><body><div class="card"><div class="grid"></div><div class="bar"></div>{body}</div></body></html>'

async def main(chrome):
    OUT.mkdir(exist_ok=True)
    people = [json.loads(f.read_text()) for f in sorted(STAFF.glob('*.json'))]
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(**({'executable_path': chrome} if chrome else {}))
        page = await browser.new_page()
        for p in people:
            for c in p.get('credentials', []):
                for square, suffix, size in [(False, '', (1200, 627)), (True, '-square', (1200, 1200))]:
                    await page.set_viewport_size({'width': size[0], 'height': size[1]})
                    await page.set_content(render(p, c, square))
                    await page.evaluate('document.fonts.ready')
                    await page.wait_for_timeout(150)
                    path = OUT / f"{c['id'].lower()}{suffix}.png"
                    await page.screenshot(path=str(path))
                    print(f'wrote {path.relative_to(ROOT)}')
        await page.set_viewport_size({'width': 1200, 'height': 627})
        await page.set_content(program_card())
        await page.evaluate('document.fonts.ready')
        await page.wait_for_timeout(150)
        await page.screenshot(path=str(OUT / 'program.png'))
        print('wrote staff/og/program.png')
        await browser.close()

if __name__ == '__main__':
    chrome = sys.argv[sys.argv.index('--chrome') + 1] if '--chrome' in sys.argv else None
    asyncio.run(main(chrome))
