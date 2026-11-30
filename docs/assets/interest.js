// Sign-up forms on team.knowdrive.ai/architect: "tell me when the next cohort opens".
// Posts to the inbound Worker (data-api on this script's tag). Without this
// script, or if the Worker can't be reached, the visitor is offered an email
// to Joel instead, so nobody is turned away.
(function () {
  var me = document.currentScript || document.querySelector('script[data-api]')
  var API = me && me.getAttribute('data-api')
  var CONTACT = (me && me.getAttribute('data-contact')) || 'joel@recoursellm.com'
  var forms = document.querySelectorAll('form[data-kdi]')
  if (!API || !forms.length) return

  var KEY = 'kd_architect_interest'
  function remembered() { try { return localStorage.getItem(KEY) || '' } catch (e) { return '' } }
  function remember(email) { try { localStorage.setItem(KEY, email) } catch (e) {} }

  var utm = {}
  try {
    var q = new URLSearchParams(location.search)
    ;['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].forEach(function (k) { if (q.get(k)) utm[k] = q.get(k) })
  } catch (e) {}

  function done(form, email, again) {
    form.classList.add('is-done')
    var msg = form.querySelector('.kdi-msg')
    msg.className = 'kdi-msg is-ok'
    msg.textContent = again
      ? 'You’re already on the list as ' + email + '. We’ll email you when dates are set.'
      : 'You’re on the list. Check ' + email + ' for a confirmation.'
  }
  function fail(form, text, field) {
    var msg = form.querySelector('.kdi-msg')
    msg.className = 'kdi-msg is-err'
    msg.textContent = text
    if (field) { var f = form.querySelector('[name="' + field + '"]'); if (f) { f.setAttribute('aria-invalid', 'true'); f.focus() } }
  }
  function fallback(form, email) {
    var msg = form.querySelector('.kdi-msg')
    msg.className = 'kdi-msg is-err'
    var href = 'mailto:' + CONTACT + '?subject=' + encodeURIComponent('Notify me: next KnowDrive Architect Program cohort') + '&body=' + encodeURIComponent('Please let me know when the next cohort opens.\n\n' + email)
    msg.innerHTML = ''
    msg.appendChild(document.createTextNode('We couldn’t save that just now. '))
    var a = document.createElement('a'); a.href = href; a.textContent = 'Email ' + CONTACT + ' instead'
    msg.appendChild(a); msg.appendChild(document.createTextNode(' and you’ll be added by hand.'))
  }

  // Someone who already signed up on this browser sees that, not a fresh form.
  var prior = remembered()
  if (prior) for (var i = 0; i < forms.length; i++) done(forms[i], prior, true)

  for (var j = 0; j < forms.length; j++) forms[j].addEventListener('submit', function (e) {
    e.preventDefault()
    var form = this, btn = form.querySelector('button[type="submit"]')
    var val = function (n) { var f = form.querySelector('[name="' + n + '"]'); return f ? f.value.trim() : '' }
    form.querySelectorAll('[aria-invalid]').forEach(function (f) { f.removeAttribute('aria-invalid') })
    var email = val('email').toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail(form, 'Please enter a valid email address.', 'email')
    btn.disabled = true; form.classList.add('is-busy')
    var payload = { program: 'architect', placement: form.getAttribute('data-kdi'), email: email, name: val('name'), company: val('company'), website: val('website'), page: location.href.split('#')[0], referrer: document.referrer || '', utm: utm }
    var ctl = 'AbortController' in window ? new AbortController() : null
    var timer = ctl && setTimeout(function () { ctl.abort() }, 12000)
    fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json().catch(function () { return {} }).then(function (b) { return { status: r.status, body: b } }) })
      .then(function (r) {
        if (r.status === 200 && r.body.ok) { remember(email); for (var k = 0; k < forms.length; k++) done(forms[k], email, false); if (r.body.again) done(form, email, true) }
        else if (r.status === 400 || r.status === 429) fail(form, r.body.error || 'Please check your details and try again.', r.body.field)
        else fallback(form, email)
      })
      .catch(function () { fallback(form, email) })
      .then(function () { if (timer) clearTimeout(timer); btn.disabled = false; form.classList.remove('is-busy') })
  })
})()
