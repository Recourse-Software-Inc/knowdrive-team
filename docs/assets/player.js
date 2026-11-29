// The KnowDrive video player on team.knowdrive.ai/architect.
// Progressive enhancement: the page ships a plain <video controls>; this
// script swaps the browser's controls for KnowDrive's own, with chapter
// markers, hover previews, a chapter list, speed, picture-in-picture,
// fullscreen and keyboard shortcuts. Without it the native player still works.
(function () {
  var root = document.querySelector('[data-kdv]')
  if (!root) return
  var video = root.querySelector('video')
  var cfg = JSON.parse(root.getAttribute('data-kdv'))
  var chapters = cfg.chapters
  var $ = function (sel) { return root.querySelector(sel) }
  var fmt = function (t) { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0') }
  var dur = function () { return isFinite(video.duration) && video.duration > 0 ? video.duration : cfg.duration }
  var chapterAt = function (t) { var i = 0; for (var k = 0; k < chapters.length; k++) if (t >= chapters[k].t) i = k; return i }

  video.controls = false
  root.classList.add('kdv-on')

  var big = $('.kdv-big'), play = $('.kdv-play'), bar = $('.kdv-bar'), fill = $('.kdv-fill'), buf = $('.kdv-buf'),
      knob = $('.kdv-knob'), time = $('.kdv-time'), now = $('.kdv-now'), mute = $('.kdv-mute'), vol = $('.kdv-vol'),
      speed = $('.kdv-speed'), pip = $('.kdv-pip'), fs = $('.kdv-fs'), tip = $('.kdv-tip'), tipImg = $('.kdv-tip-img'),
      tipT = $('.kdv-tip-t'), tipC = $('.kdv-tip-c'), list = document.querySelectorAll('[data-kdv-seek]')

  // Hover previews come from one strip of frames, fetched on first hover
  var spriteSet = false
  bar.addEventListener('pointerenter', function () { if (!spriteSet) { tipImg.style.backgroundImage = 'url(' + cfg.sprite.url + ')'; spriteSet = true } })

  // Chapter ticks on the bar
  var ticks = $('.kdv-ticks')
  chapters.forEach(function (c, i) { if (!i) return; var s = document.createElement('i'); s.style.left = (c.t / cfg.duration * 100) + '%'; ticks.appendChild(s) })

  var started = false
  function toggle() { if (video.paused || video.ended) video.play(); else video.pause() }
  function seek(t) { video.currentTime = Math.min(Math.max(0, t), dur() - 0.1); if (!started) video.play() }
  function sync() {
    var t = video.currentTime, d = dur(), p = d ? t / d * 100 : 0
    fill.style.width = p + '%'; knob.style.left = p + '%'
    time.textContent = fmt(t) + ' / ' + fmt(d)
    bar.setAttribute('aria-valuenow', Math.round(t)); bar.setAttribute('aria-valuetext', fmt(t) + ' of ' + fmt(d))
    var ci = chapterAt(t)
    now.textContent = chapters[ci].title
    for (var k = 0; k < list.length; k++) {
      var on = Number(list[k].getAttribute('data-i')) === ci
      list[k].classList.toggle('is-now', on && started)
      if (on && started) list[k].setAttribute('aria-current', 'true'); else list[k].removeAttribute('aria-current')
    }
  }
  function state() {
    root.classList.toggle('is-playing', !video.paused && !video.ended)
    root.classList.toggle('is-started', started)
    play.setAttribute('aria-label', video.paused ? 'Play' : 'Pause')
  }

  video.addEventListener('play', function () { started = true; state(); sync(); idle() })
  video.addEventListener('pause', function () { state(); wake() })
  video.addEventListener('ended', function () { state(); wake() })
  video.addEventListener('timeupdate', sync)
  video.addEventListener('loadedmetadata', function () { bar.setAttribute('aria-valuemax', Math.round(dur())); sync() })
  video.addEventListener('progress', function () { if (video.buffered.length) buf.style.width = (video.buffered.end(video.buffered.length - 1) / dur() * 100) + '%' })
  video.addEventListener('volumechange', function () { root.classList.toggle('is-muted', video.muted || video.volume === 0); vol.value = video.muted ? 0 : video.volume })
  video.addEventListener('click', toggle)
  big.addEventListener('click', function () { video.play() })
  play.addEventListener('click', toggle)
  mute.addEventListener('click', function () { video.muted = !video.muted; if (!video.muted && video.volume === 0) video.volume = 0.8 })
  vol.addEventListener('input', function () { video.volume = Number(vol.value); video.muted = video.volume === 0 })

  var rates = [1, 1.25, 1.5, 2]
  speed.addEventListener('click', function () {
    var r = rates[(rates.indexOf(video.playbackRate) + 1) % rates.length]
    video.playbackRate = r; speed.textContent = r + '×'; speed.setAttribute('aria-label', 'Playback speed ' + r + '×')
  })

  if (!document.pictureInPictureEnabled || video.disablePictureInPicture) pip.hidden = true
  pip.addEventListener('click', function () {
    if (document.pictureInPictureElement) document.exitPictureInPicture(); else video.requestPictureInPicture().catch(function () {})
  })

  var stage = $('.kdv-stage')
  function isFull() { return document.fullscreenElement === stage || document.webkitFullscreenElement === stage }
  if (!(stage.requestFullscreen || stage.webkitRequestFullscreen || video.webkitEnterFullscreen)) fs.hidden = true
  fs.addEventListener('click', function () {
    if (isFull()) (document.exitFullscreen || document.webkitExitFullscreen).call(document)
    else if (stage.requestFullscreen) stage.requestFullscreen()
    else if (stage.webkitRequestFullscreen) stage.webkitRequestFullscreen()
    else video.webkitEnterFullscreen() // iPhone: the system player
  })
  document.addEventListener('fullscreenchange', function () { root.classList.toggle('is-full', isFull()) })
  document.addEventListener('webkitfullscreenchange', function () { root.classList.toggle('is-full', isFull()) })

  // Scrubbing, with a preview frame and the chapter under the pointer
  function at(e) { var r = bar.getBoundingClientRect(); return Math.min(Math.max(0, (e.clientX - r.left) / r.width), 1) }
  function preview(e) {
    var f = at(e), t = f * dur(), r = bar.getBoundingClientRect(), s = cfg.sprite
    var i = Math.min(Math.round(t / s.every), s.count - 1)
    var k = tipImg.offsetWidth / s.w || 1 // the preview is smaller on phones
    tipImg.style.backgroundPosition = (-(i % s.cols) * s.w * k) + 'px ' + (-Math.floor(i / s.cols) * s.h * k) + 'px'
    tipT.textContent = fmt(t); tipC.textContent = chapters[chapterAt(t)].title
    var half = tip.offsetWidth / 2
    tip.style.left = Math.min(Math.max(half, f * r.width), r.width - half) + 'px'
    root.classList.add('is-tip')
  }
  var dragging = false
  bar.addEventListener('pointerdown', function (e) { dragging = true; bar.setPointerCapture(e.pointerId); seek(at(e) * dur()); preview(e) })
  bar.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse' || dragging) preview(e); if (dragging) seek(at(e) * dur()) })
  bar.addEventListener('pointerup', function () { dragging = false; root.classList.remove('is-tip') })
  bar.addEventListener('pointerleave', function () { if (!dragging) root.classList.remove('is-tip') })
  bar.addEventListener('keydown', function (e) {
    var step = { ArrowLeft: -5, ArrowRight: 5, PageDown: -30, PageUp: 30 }[e.key]
    if (step) { e.preventDefault(); seek(video.currentTime + step) }
    if (e.key === 'Home') { e.preventDefault(); seek(0) }
    if (e.key === 'End') { e.preventDefault(); seek(dur()) }
  })

  // Chapter list beside the player
  for (var k = 0; k < list.length; k++) list[k].addEventListener('click', function (e) {
    e.preventDefault(); seek(Number(this.getAttribute('data-kdv-seek'))); stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })

  // Controls fade while playing and the pointer is still
  var timer
  function wake() { root.classList.remove('is-idle'); clearTimeout(timer); if (!video.paused) idle() }
  function idle() { clearTimeout(timer); timer = setTimeout(function () { if (!video.paused && !root.contains(document.activeElement && document.activeElement.closest('.kdv-ctrl'))) root.classList.add('is-idle') }, 2400) }
  stage.addEventListener('pointermove', wake)
  stage.addEventListener('focusin', wake)

  // Keyboard, when the player has focus
  stage.addEventListener('keydown', function (e) {
    if (e.target === bar || e.target === vol || e.metaKey || e.ctrlKey || e.altKey) return
    var k = e.key.toLowerCase(), handled = true
    if (k === ' ' || k === 'k') { if (e.target.tagName === 'BUTTON' && k === ' ') return; toggle() }
    else if (k === 'j') seek(video.currentTime - 10)
    else if (k === 'l') seek(video.currentTime + 10)
    else if (k === 'arrowleft') seek(video.currentTime - 5)
    else if (k === 'arrowright') seek(video.currentTime + 5)
    else if (k === 'm') mute.click()
    else if (k === 'f') fs.click()
    else if (k === 'n') seek(chapters[Math.min(chapterAt(video.currentTime) + 1, chapters.length - 1)].t)
    else if (k === 'p') { var ci = chapterAt(video.currentTime); seek(chapters[video.currentTime - chapters[ci].t > 2 ? ci : Math.max(ci - 1, 0)].t) }
    else if (/^[0-9]$/.test(k)) seek(dur() * Number(k) / 10)
    else handled = false
    if (handled) { e.preventDefault(); wake() }
  })

  // Deep links: /architect/#t=79 starts at that second
  var m = /(?:^|[#&])t=(\d+)/.exec(location.hash)
  if (m) { video.currentTime = Number(m[1]); sync() }

  state(); sync()
})()
