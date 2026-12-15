import * as pdfjs from '/vendor/pdf.min.mjs'
pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs'

const $ = (id) => document.getElementById(id)
const MAX_PAGES = 10
const MAX_BYTES = 5 * 1024 * 1024
const SAMPLE_URL = '/samples/contrat-prestation.pdf'

// ---------- i18n ----------
const T = {
  en: {
    brand: 'AI contract analysis', logout: 'Sign out', login: 'Sign in',
    title: 'Extract the key clauses of a contract, with the source of every answer',
    lead: 'The AI reads the contract and proposes the key information. Every answer is linked to the exact passage in the document, checked automatically. A person then approves or corrects each result.',
    s1t: 'Reading', s1: 'The PDF text is extracted in your browser, page by page.',
    s2t: 'Extraction', s2: 'An LLM returns, for each field, an answer, the page and an exact quote.',
    s3t: 'Verification', s3: 'The code checks that each quote really exists on the page given.',
    s4t: 'Human review', s4: 'You approve, correct or reject each field, then export the result.',
    analyseTitle: 'Analyse a contract', sampleTitle: 'Sample contract',
    sampleLead: 'Fictional IT services contract, 4 pages, 15 articles, Swiss law (in French). Saved result, shown instantly, no sign-in needed.',
    useSample: 'See the sample analysis', viewPdf: 'View the PDF', regenSample: 'Regenerate with AI (admin)',
    uploadTitle: 'Your PDF', uploadLead: 'On request: sign in and ask for access. A contract, or any other document: the AI adapts. Up to 10 pages and 5 MB. Do not use a real confidential document: this is a demo.',
    analyseFile: 'Analyse', working: 'Analysing, this takes 20 to 60 seconds…',
    loginTitle: 'Passwordless sign-in', loginLead: 'To analyse your own PDF, sign in: enter your email and you will receive a 6-digit code.',
    sendCode: 'Get a code', verify: 'Sign in', cancel: 'Cancel',
    accessTitle: 'Ask Arthur for access', askAccess: 'Ask for access',
    accessLead: 'Analysing your own PDFs is open on request, to keep the demo under control. Arthur gets your request by email and lets you know as soon as access is open.',
    accessPh: 'Optional message (who you are, what you would like to test)',
    resultsTitle: 'Results', colField: 'Field', colValue: 'Proposed answer', colSource: 'Source in the document', colReview: 'Review',
    export: 'Export (JSON)', close: 'Close',
    privacy: 'The contract text is sent to the model for the analysis and then discarded: only the file name, the number of pages and the verification outcome are stored. In production, for a law firm, the model would be hosted in Switzerland (for example Infomaniak) or at the client.',
  },
}
const MSG = {
  fr: {
    codeSent: 'Code envoyé. Vérifiez votre boîte mail (et les spams).', badCode: 'Code incorrect ou expiré.',
    badEmail: 'Adresse e-mail invalide.', emailFailed: "L'envoi de l'e-mail a échoué, réessayez.",
    quota: (u) => u.is_admin ? 'Admin : illimité' : u.upload_access ? `${Math.max(0, u.daily_limit - u.runs_today)}/${u.daily_limit} analyses restantes aujourd'hui` : 'Exemple uniquement',
    noFile: 'Choisissez un fichier PDF.', tooBig: 'Fichier trop lourd (5 Mo au maximum).',
    tooManyPages: `Trop de pages (${MAX_PAGES} au maximum).`, noText: 'Aucun texte lisible dans ce PDF (document scanné ?).',
    failed: "L'analyse a échoué, réessayez.", dailyLimit: (n) => `Limite atteinte : ${n} analyses par jour. Réessayez demain.`,
    dailyCap: 'La démo a atteint sa limite du jour. Réessayez demain, ou écrivez-moi : arthurvandevelde.ch',
    noSample: "L'exemple n'est pas encore disponible. Réessayez plus tard.",
    requested: "Demande envoyée. Arthur vous préviendra par e-mail dès que l'accès est ouvert.",
    alreadyRequested: "Votre demande est déjà envoyée. Vous recevrez un e-mail dès que l'accès est ouvert.",
    sampleSaved: 'Exemple enregistré : tous les visiteurs voient maintenant ce résultat.',
    savedNote: (d) => `Résultat enregistré de l'analyse par l'IA du ${d}. Il est affiché tel quel, sans nouvel appel au modèle.`,
    summary: (v, t) => `${v}/${t} citations vérifiées dans la source`,
    reviewed: (n, t) => `${n}/${t} champs validés`,
    correct: 'Corriger', page: 'page', viewSource: 'voir la page', notInContract: 'Absent du contrat', notInDoc: 'Absent du document',
    docType: 'Type de document :', notContract: "Ce document n'est pas un contrat : l'IA a choisi elle-même les informations les plus utiles pour ce type de document, avec la même vérification des citations.",
    checks: { verified: 'Citation vérifiée', no_quote: 'Pas de source', not_found: 'Citation introuvable', other: (p) => `Trouvée page ${p}` },
    sourcePage: (p) => `Source : page ${p}`, locale: 'fr-CH',
    stepRead: 'Lecture du PDF dans votre navigateur', stepReadDone: (n, c) => `${n} pages, ${c.toLocaleString('fr-CH')} caractères`,
    stepAi: (model) => `Extraction des clauses par l'IA (${model})`,
    stepAiLive: 'Le modèle identifie le type de document, puis renvoie pour chaque champ une réponse, la page et une citation exacte…',
    stepAiReplay: (d, s) => `Analyse enregistrée du ${d}, rejouée sans nouvel appel au modèle${s ? ` (durée réelle : ${s} s)` : ''}`,
    stepAiDone: (n, s) => `${n} champs extraits${s ? ` en ${s} s` : ''}`,
    stepVerify: 'Vérification des citations dans le document (code, pas IA)',
    stepVerifyDone: (v, t) => `${v}/${t} citations retrouvées mot pour mot à la page indiquée`,
    stepReview: 'Validation humaine : à vous de jouer ci-dessous',
  },
  en: {
    codeSent: 'Code sent. Check your inbox (and spam).', badCode: 'Wrong or expired code.',
    badEmail: 'Invalid email address.', emailFailed: 'Sending the email failed, try again.',
    quota: (u) => u.is_admin ? 'Admin: unlimited' : u.upload_access ? `${Math.max(0, u.daily_limit - u.runs_today)}/${u.daily_limit} analyses left today` : 'Sample only',
    noFile: 'Choose a PDF file.', tooBig: 'File too large (5 MB max).',
    tooManyPages: `Too many pages (${MAX_PAGES} max).`, noText: 'No readable text in this PDF (scanned document?).',
    failed: 'The analysis failed, try again.', dailyLimit: (n) => `Limit reached: ${n} analyses per day. Try again tomorrow.`,
    dailyCap: 'The demo has reached its daily limit. Try again tomorrow, or write to me: arthurvandevelde.ch',
    noSample: 'The sample is not available yet. Try again later.',
    requested: 'Request sent. Arthur will let you know by email as soon as access is open.',
    alreadyRequested: 'Your request has already been sent. You will get an email as soon as access is open.',
    sampleSaved: 'Sample saved: every visitor now sees this result.',
    savedNote: (d) => `Saved result of the AI analysis from ${d}. It is shown as is, without a new call to the model.`,
    summary: (v, t) => `${v}/${t} quotes verified in the source`,
    reviewed: (n, t) => `${n}/${t} fields reviewed`,
    correct: 'Correct', page: 'page', viewSource: 'view page', notInContract: 'Not in the contract', notInDoc: 'Not in the document',
    docType: 'Document type:', notContract: 'This document is not a contract: the AI picked the most useful information for this type of document itself, with the same quote check.',
    checks: { verified: 'Quote verified', no_quote: 'No source', not_found: 'Quote not found', other: (p) => `Found on page ${p}` },
    sourcePage: (p) => `Source: page ${p}`, locale: 'en-GB',
    stepRead: 'Reading the PDF in your browser', stepReadDone: (n, c) => `${n} pages, ${c.toLocaleString('en-GB')} characters`,
    stepAi: (model) => `Clause extraction by the AI (${model})`,
    stepAiLive: 'The model identifies the type of document, then returns, for each field, an answer, the page and an exact quote…',
    stepAiReplay: (d, s) => `Saved analysis from ${d}, replayed without a new model call${s ? ` (real duration: ${s} s)` : ''}`,
    stepAiDone: (n, s) => `${n} fields extracted${s ? ` in ${s} s` : ''}`,
    stepVerify: 'Checking the quotes in the document (code, not AI)',
    stepVerifyDone: (v, t) => `${v}/${t} quotes found word for word on the stated page`,
    stepReview: 'Human review: your turn, below',
  },
}
let lang = localStorage.getItem('lang') || 'fr'
const frText = {}
const frPh = {}
document.querySelectorAll('[data-i18n]').forEach((el) => { frText[el.dataset.i18n] = el.textContent })
document.querySelectorAll('[data-i18n-ph]').forEach((el) => { frPh[el.dataset.i18nPh] = el.placeholder })
const m = () => MSG[lang]

function applyLang() {
  document.documentElement.lang = lang
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const k = el.dataset.i18n
    el.textContent = lang === 'en' && T.en[k] ? T.en[k] : frText[k]
  })
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => {
    const k = el.dataset.i18nPh
    el.placeholder = lang === 'en' && T.en[k] ? T.en[k] : frPh[k]
  })
  $('lang-toggle').textContent = lang === 'fr' ? 'EN' : 'FR'
  renderUser()
  if (state.result) renderResults()
}

// ---------- state ----------
const state = { user: null, result: null, pages: [], name: '', reviews: {}, saved: false, pendingUpload: false }

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}
function show(id, on = true) { $(id).classList.toggle('hidden', !on) }
function msg(id, text, ok = false) { $(id).textContent = text || ''; $(id).classList.toggle('ok', ok) }

async function api(path, body) {
  const res = await fetch(path, body === undefined ? {} : {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

// ---------- auth ----------
async function loadMe() {
  const { data } = await api('/api/auth/me')
  state.user = data.user
  renderUser()
}
function renderUser() {
  const u = state.user
  show('logout', !!u)
  show('login-link', !u)
  show('admin-link', !!u?.is_admin)
  show('regen-sample', !!u?.is_admin)
  show('quota', !!u)
  if (u) $('quota').textContent = m().quota(u)
}

function openLogin() {
  show('login')
  msg('login-msg', '')
  $('login').scrollIntoView({ behavior: 'smooth', block: 'center' })
  $('email').focus()
}
$('login-link').addEventListener('click', openLogin)
$('login-cancel').addEventListener('click', () => { show('login', false); state.pendingUpload = false })

$('email-form').addEventListener('submit', async (e) => {
  e.preventDefault()
  const { ok, data } = await api('/api/auth/request-code', { email: $('email').value.trim() })
  if (!ok) return msg('login-msg', data.error === 'invalid_email' ? m().badEmail : m().emailFailed)
  msg('login-msg', m().codeSent, true)
  show('code-form')
  $('code').focus()
})
$('code-form').addEventListener('submit', async (e) => {
  e.preventDefault()
  const { ok } = await api('/api/auth/verify', { email: $('email').value.trim(), code: $('code').value.trim() })
  if (!ok) return msg('login-msg', m().badCode)
  show('login', false); show('code-form', false); $('code').value = ''
  await loadMe()
  if (state.pendingUpload) { state.pendingUpload = false; startUpload() }
})
$('logout').addEventListener('click', async () => {
  await api('/api/auth/logout', {})
  await loadMe()
})
$('lang-toggle').addEventListener('click', () => {
  lang = lang === 'fr' ? 'en' : 'fr'
  localStorage.setItem('lang', lang)
  applyLang()
})

// ---------- access request ----------
function openAccessDialog() {
  const asked = !!state.user?.access_requested
  msg('access-msg', asked ? m().alreadyRequested : '', asked)
  show('access-request', !asked)
  show('access-dialog')
}
$('access-cancel').addEventListener('click', () => show('access-dialog', false))
$('access-dialog').addEventListener('click', (e) => { if (e.target.id === 'access-dialog') show('access-dialog', false) })
$('access-request').addEventListener('click', async () => {
  $('access-request').disabled = true
  const { ok } = await api('/api/access/request', { message: $('access-message').value })
  $('access-request').disabled = false
  if (!ok) return msg('access-msg', m().failed)
  if (state.user) state.user.access_requested = true
  msg('access-msg', m().requested, true)
  show('access-request', false)
})

// ---------- PDF reading (in the browser) ----------
async function readPdf(buffer) {
  const pdf = await pdfjs.getDocument({ data: buffer }).promise
  if (pdf.numPages > MAX_PAGES) throw new Error('too_many_pages')
  const pages = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const content = await (await pdf.getPage(i)).getTextContent()
    let text = ''
    for (const item of content.items) text += item.str + (item.hasEOL ? '\n' : ' ')
    pages.push(text.replace(/[ \t]+\n/g, '\n').trim())
  }
  if (pages.every((p) => !p)) throw new Error('no_text')
  return pages
}

// ---------- pipeline display ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
function pipeStart() { $('pipeline').innerHTML = ''; show('pipeline') }
function pipeStep(title, detail = '') {
  const li = document.createElement('li')
  li.className = 'active'
  li.innerHTML = `<span class="icon"><span class="spinner"></span></span><span><b>${esc(title)}</b><small>${esc(detail)}</small></span>`
  $('pipeline').appendChild(li)
  return {
    detail: (d) => { li.querySelector('small').textContent = d },
    done: (d) => { li.className = 'done'; li.querySelector('.icon').textContent = '✓'; if (d !== undefined) li.querySelector('small').textContent = d },
    fail: () => { li.className = ''; li.querySelector('.icon').textContent = '✗' },
  }
}
const fmtDate = (t) => new Date(t * 1000).toLocaleDateString(m().locale, { day: 'numeric', month: 'long', year: 'numeric' })
const secs = (ms) => ms ? Math.round(ms / 1000) : null

// Same check as the server (functions/api/analyze.ts), redone in the browser for the sample replay.
function normalize(text) {
  return text.replace(/[‘’]/g, "'").replace(/[«»“”]/g, '"')
    .replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
}
function verifyQuote(quote, page, pages) {
  if (!quote) return 'no_quote'
  const q = normalize(quote)
  if (page && page >= 1 && page <= pages.length && normalize(pages[page - 1]).includes(q)) return 'verified'
  const other = pages.findIndex((p) => normalize(p).includes(q))
  return other >= 0 ? `other_page:${other + 1}` : 'not_found'
}

function busy(on) {
  $('use-sample').disabled = on
  $('use-file').disabled = on
  $('regen-sample').disabled = on
}

async function runAnalysis(buffer, name, saveSample = false) {
  msg('app-msg', '')
  show('results', false); show('viewer', false)
  pipeStart()
  const read = pipeStep(m().stepRead)
  let pages
  try { pages = await readPdf(buffer) } catch (e) {
    read.fail()
    return msg('app-msg', e.message === 'too_many_pages' ? m().tooManyPages : m().noText)
  }
  read.done(m().stepReadDone(pages.length, pages.join('').length))
  busy(true)
  const ai = pipeStep(m().stepAi('claude-opus-5-5'), m().stepAiLive)
  const { ok, data } = await api('/api/analyze', { name, pages, save_sample: saveSample })
  busy(false)
  await loadMe()
  if (!ok) {
    ai.fail(); show('pipeline', false)
    if (data.error === 'no_access') return openAccessDialog()
    if (data.error === 'not_signed_in') { state.pendingUpload = true; return openLogin() }
    if (data.error === 'daily_limit') return msg('app-msg', m().dailyLimit(data.limit))
    if (data.error === 'daily_cap') return msg('app-msg', m().dailyCap)
    return msg('app-msg', m().failed)
  }
  ai.done(m().stepAiDone(data.total, secs(data.duration_ms)))
  pipeStep(m().stepVerify).done(m().stepVerifyDone(data.verified, data.total))
  pipeStep(m().stepReview).done()
  if (saveSample) msg('app-msg', m().sampleSaved, true)
  showResult(data, pages, name, false, true)
}

function showResult(result, pages, name, saved, animate = false) {
  state.result = result; state.pages = pages; state.name = name; state.reviews = {}; state.saved = saved
  state.animate = animate
  renderResults()
  state.animate = false
  $('results').scrollIntoView({ behavior: 'smooth' })
}

// Sample: replay of the saved analysis. Reading the PDF and checking the quotes are really done
// here in the browser; only the AI step is replayed from the saved result (and the page says so).
$('use-sample').addEventListener('click', async () => {
  msg('app-msg', '')
  show('results', false); show('viewer', false)
  busy(true)
  pipeStart()
  const read = pipeStep(m().stepRead)
  const [pdfRes, sample] = await Promise.all([fetch(SAMPLE_URL), api('/api/sample')])
  if (!sample.ok) { read.fail(); busy(false); show('pipeline', false); return msg('app-msg', m().noSample) }
  const pages = await readPdf(await pdfRes.arrayBuffer())
  await sleep(700)
  read.done(m().stepReadDone(pages.length, pages.join('').length))

  const r = sample.data.result
  const ai = pipeStep(m().stepAi(r.model), m().stepAiReplay(fmtDate(r.analysed_at), secs(r.duration_ms)))
  await sleep(3500)
  ai.done(m().stepAiDone(r.total, secs(r.duration_ms)))

  const check = pipeStep(m().stepVerify)
  const fields = r.fields.map((f) => ({ ...f, check: verifyQuote(f.quote, f.page, pages) }))
  const verified = fields.filter((f) => f.check === 'verified').length
  await sleep(1200)
  check.done(m().stepVerifyDone(verified, fields.length))
  pipeStep(m().stepReview).done()
  busy(false)
  showResult({ ...r, fields, verified }, pages, sample.data.name, true, true)
})

// Admin: analyse the sample with the AI and save it for everyone.
$('regen-sample').addEventListener('click', async () => {
  const res = await fetch(SAMPLE_URL)
  runAnalysis(await res.arrayBuffer(), 'contrat-prestation.pdf', true)
})

// Own PDF: needs sign-in and access granted by the admin.
function startUpload() {
  msg('app-msg', '')
  if (!state.user) { state.pendingUpload = true; return openLogin() }
  if (!state.user.upload_access) return openAccessDialog()
  const f = $('file').files[0]
  if (!f) return msg('app-msg', m().noFile)
  if (f.size > MAX_BYTES) return msg('app-msg', m().tooBig)
  f.arrayBuffer().then((buf) => runAnalysis(buf, f.name))
}
$('use-file').addEventListener('click', startUpload)

// ---------- results + human review ----------
function checkBadge(check) {
  const c = m().checks
  if (check === 'verified') return `<span class="badge verified">✓ ${c.verified}</span>`
  if (check === 'no_quote') return `<span class="badge none">${c.no_quote}</span>`
  if (check.startsWith('other_page:')) return `<span class="badge warn">${c.other(check.split(':')[1])}</span>`
  return `<span class="badge bad">✗ ${c.not_found}</span>`
}

function renderResults() {
  const r = state.result
  show('results')
  $('summary').textContent = m().summary(r.verified, r.total)
  $('doc-name').textContent = `${state.name} · ${state.pages.length} page(s) · ${r.model}`
  const when = r.analysed_at ? new Date(r.analysed_at * 1000).toLocaleDateString(m().locale, { day: 'numeric', month: 'long', year: 'numeric' }) : ''
  $('result-note').textContent = state.saved ? m().savedNote(when) : ''
  show('result-note', state.saved)
  const notContract = r.is_contract === false
  $('doc-info').innerHTML = r.document_type
    ? `<p><b>${m().docType}</b> ${esc(r.document_type)}</p>`
      + (r.summary ? `<p>${esc(r.summary)}</p>` : '')
      + (notContract ? `<p class="not-contract">${m().notContract}</p>` : '')
    : ''
  show('doc-info', !!r.document_type)
  $('rows').innerHTML = r.fields.map((f, i) => {
    const rev = state.reviews[i] || {}
    const value = rev.status === 'corrected' ? rev.value : f.value
    const source = f.quote
      ? `<span class="quote">« ${esc(f.quote)} »</span>${checkBadge(f.check)}
         ${f.page ? `<button class="link" data-view="${i}">${m().page} ${f.page}, ${m().viewSource}</button>` : ''}`
      : checkBadge('no_quote')
    const btn = (s, label) => `<button class="small ${rev.status === s ? 'on-' + s : ''}" data-review="${i}" data-status="${s}">${label}</button>`
    const anim = state.animate ? ` class="appear" style="animation-delay:${i * 90}ms"` : ''
    return `<tr${anim}>
      <td class="key">${esc(f.key)}<small>${esc(f.label)}</small></td>
      <td class="value">${value ? esc(value) : `<span class="muted">${notContract ? m().notInDoc : m().notInContract}</span>`}</td>
      <td class="source">${source}</td>
      <td class="review">${btn('approved', '✓')} ${btn('corrected', '✎')} ${btn('rejected', '✗')}</td>
    </tr>`
  }).join('')
  $('review-count').textContent = m().reviewed(Object.keys(state.reviews).length, r.fields.length)
}

$('rows').addEventListener('click', (e) => {
  const t = e.target.closest('button')
  if (!t) return
  if (t.dataset.view !== undefined) return openViewer(Number(t.dataset.view))
  const i = Number(t.dataset.review)
  const status = t.dataset.status
  if (status === 'corrected') {
    const current = state.reviews[i]?.value ?? state.result.fields[i].value ?? ''
    const v = prompt(m().correct, current)
    if (v === null) return
    state.reviews[i] = { status, value: v }
  } else {
    state.reviews[i] = { status }
  }
  renderResults()
})

function openViewer(i) {
  const f = state.result.fields[i]
  const pageNo = f.check.startsWith('other_page:') ? Number(f.check.split(':')[1]) : f.page
  const text = state.pages[pageNo - 1] || ''
  $('viewer-title').textContent = `${f.key} · ${m().sourcePage(pageNo)}`
  let html = esc(text)
  if (f.quote) {
    const words = f.quote.trim().split(/\s+/).map((w) => esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    html = html.replace(new RegExp(words.join('\\s+'), 'i'), (mm) => `<mark>${mm}</mark>`)
  }
  $('viewer-text').innerHTML = html
  show('viewer')
  $('viewer').scrollIntoView({ behavior: 'smooth' })
  $('viewer-text').querySelector('mark')?.scrollIntoView({ block: 'center' })
}
$('viewer-close').addEventListener('click', () => show('viewer', false))

$('export').addEventListener('click', () => {
  const r = state.result
  const out = {
    document: state.name, model: r.model, exported_at: new Date().toISOString(),
    document_type: r.document_type ?? null, is_contract: r.is_contract ?? true, summary: r.summary ?? null,
    fields: r.fields.map((f, i) => ({
      key: f.key, ai_value: f.value, page: f.page, quote: f.quote, check: f.check,
      review: state.reviews[i]?.status ?? 'pending',
      final_value: state.reviews[i]?.status === 'corrected' ? state.reviews[i].value
        : state.reviews[i]?.status === 'rejected' ? null : f.value,
    })),
  }
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' })
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: state.name.replace(/\.pdf$/i, '') + '.review.json' })
  a.click()
})

applyLang()
loadMe()
