import * as pdfjs from '/vendor/pdf.min.mjs'
pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs'

const $ = (id) => document.getElementById(id)
const MAX_PAGES = 10
const MAX_BYTES = 5 * 1024 * 1024

// ---------- i18n ----------
const T = {
  fr: {},  // French text lives in the HTML
  en: {
    brand: 'AI contract analysis', logout: 'Sign out',
    title: 'Extract the key clauses of a contract, with the source of every answer',
    lead: 'The AI reads the contract and proposes the key information. Every answer is linked to the exact passage in the document, checked automatically. A person then approves or corrects each result.',
    s1t: 'Reading', s1: 'The PDF text is extracted in your browser, page by page.',
    s2t: 'Extraction', s2: 'An LLM returns, for each field, an answer, the page and an exact quote.',
    s3t: 'Verification', s3: 'The code checks that each quote really exists on the page given.',
    s4t: 'Human review', s4: 'You approve, correct or reject each field, then export the result.',
    loginTitle: 'Passwordless sign-in', loginLead: 'Enter your email and you will receive a 6-digit code. Your first analysis is free.',
    sendCode: 'Get a code', verify: 'Sign in',
    analyseTitle: 'Analyse a contract', sampleTitle: 'Sample contract', sampleLead: 'Fictional IT services contract, 4 pages, 15 articles, Swiss law (in French).',
    useSample: 'Analyse the sample', viewPdf: 'View the PDF', uploadTitle: 'Your PDF',
    uploadLead: 'Up to 10 pages and 5 MB. Do not use a real confidential contract: this is a demo.',
    analyseFile: 'Analyse', working: 'Analysing, this takes 20 to 60 seconds…',
    resultsTitle: 'Results', colField: 'Field', colValue: 'Proposed answer', colSource: 'Source in the document', colReview: 'Review',
    export: 'Export (JSON)', close: 'Close',
    privacy: 'The contract text is sent to the model for the analysis and then discarded: only the file name, the number of pages and the verification outcome are stored. In production, for a law firm, the model would be hosted in Switzerland (for example Infomaniak) or at the client.',
  },
}
const MSG = {
  fr: {
    codeSent: 'Code envoyé. Vérifiez votre boîte mail (et les spams).', badCode: 'Code incorrect ou expiré.',
    badEmail: 'Adresse e-mail invalide.', emailFailed: "L'envoi de l'e-mail a échoué, réessayez.",
    quota: (left) => left === null ? 'Admin : analyses illimitées' : `${left} analyse${left === 1 ? '' : 's'} restante${left === 1 ? '' : 's'}`,
    noQuota: "Vous avez utilisé votre analyse gratuite. Écrivez-moi si vous souhaitez en faire d'autres : arthurvandevelde.ch",
    noFile: 'Choisissez un fichier PDF.', tooBig: 'Fichier trop lourd (5 Mo au maximum).',
    tooManyPages: `Trop de pages (${MAX_PAGES} au maximum).`, noText: "Aucun texte lisible dans ce PDF (document scanné ?).",
    failed: "L'analyse a échoué. Votre crédit n'a pas été utilisé, réessayez.",
    dailyCap: "La démo a atteint sa limite du jour. Réessayez demain, ou écrivez-moi : arthurvandevelde.ch",
    summary: (v, t) => `${v}/${t} citations vérifiées dans la source`,
    reviewed: (n, t) => `${n}/${t} champs validés`,
    approve: 'Approuver', correct: 'Corriger', reject: 'Rejeter', page: 'page', viewSource: 'voir la page',
    notInContract: 'Absent du contrat', checks: {
      verified: 'Citation vérifiée', no_quote: 'Pas de source', not_found: 'Citation introuvable', other: (p) => `Trouvée page ${p}`,
    },
    sourcePage: (p) => `Source : page ${p}`,
  },
  en: {
    codeSent: 'Code sent. Check your inbox (and spam).', badCode: 'Wrong or expired code.',
    badEmail: 'Invalid email address.', emailFailed: 'Sending the email failed, try again.',
    quota: (left) => left === null ? 'Admin: unlimited analyses' : `${left} analysis${left === 1 ? '' : 'es'} left`,
    noQuota: 'You have used your free analysis. Write to me if you would like more: arthurvandevelde.ch',
    noFile: 'Choose a PDF file.', tooBig: 'File too large (5 MB max).',
    tooManyPages: `Too many pages (${MAX_PAGES} max).`, noText: 'No readable text in this PDF (scanned document?).',
    failed: 'The analysis failed. Your credit was not used, try again.',
    dailyCap: 'The demo has reached its daily limit. Try again tomorrow, or write to me: arthurvandevelde.ch',
    summary: (v, t) => `${v}/${t} quotes verified in the source`,
    reviewed: (n, t) => `${n}/${t} fields reviewed`,
    approve: 'Approve', correct: 'Correct', reject: 'Reject', page: 'page', viewSource: 'view page',
    notInContract: 'Not in the contract', checks: {
      verified: 'Quote verified', no_quote: 'No source', not_found: 'Quote not found', other: (p) => `Found on page ${p}`,
    },
    sourcePage: (p) => `Source: page ${p}`,
  },
}
let lang = localStorage.getItem('lang') || 'fr'
const frText = {}
document.querySelectorAll('[data-i18n]').forEach((el) => { frText[el.dataset.i18n] = el.textContent })
function applyLang() {
  document.documentElement.lang = lang
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const k = el.dataset.i18n
    el.textContent = lang === 'en' && T.en[k] ? T.en[k] : frText[k]
  })
  $('lang-toggle').textContent = lang === 'fr' ? 'EN' : 'FR'
  if (state.user) renderQuota()
  if (state.result) renderResults()
}
const m = () => MSG[lang]

// ---------- state ----------
const state = { user: null, result: null, pages: [], name: '', reviews: {} }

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
  show('login', !state.user)
  show('app', !!state.user)
  show('logout', !!state.user)
  show('admin-link', !!state.user?.is_admin)
  if (state.user) renderQuota()
}
function runsLeft() {
  const u = state.user
  return u.is_admin ? null : Math.max(0, u.runs_allowed - u.runs_used)
}
function renderQuota() {
  $('quota').textContent = m().quota(runsLeft())
  const none = runsLeft() === 0
  $('use-sample').disabled = none
  $('use-file').disabled = none
  if (none) msg('app-msg', m().noQuota)
}

$('email-form').addEventListener('submit', async (e) => {
  e.preventDefault()
  const email = $('email').value.trim()
  const { ok, data } = await api('/api/auth/request-code', { email })
  if (!ok) return msg('login-msg', data.error === 'invalid_email' ? m().badEmail : m().emailFailed)
  msg('login-msg', m().codeSent, true)
  show('code-form')
  $('code').focus()
})
$('code-form').addEventListener('submit', async (e) => {
  e.preventDefault()
  const { ok } = await api('/api/auth/verify', { email: $('email').value.trim(), code: $('code').value.trim() })
  if (!ok) return msg('login-msg', m().badCode)
  msg('login-msg', '')
  await loadMe()
})
$('logout').addEventListener('click', async () => {
  await api('/api/auth/logout', {})
  state.result = null
  show('results', false); show('viewer', false)
  await loadMe()
})
$('lang-toggle').addEventListener('click', () => {
  lang = lang === 'fr' ? 'en' : 'fr'
  localStorage.setItem('lang', lang)
  applyLang()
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

async function analyse(buffer, name) {
  msg('app-msg', '')
  show('results', false); show('viewer', false)
  let pages
  try { pages = await readPdf(buffer) } catch (e) {
    return msg('app-msg', e.message === 'too_many_pages' ? m().tooManyPages : m().noText)
  }
  $('use-sample').disabled = true; $('use-file').disabled = true
  show('progress')
  const { ok, data } = await api('/api/analyze', { name, pages })
  show('progress', false)
  await loadMe()
  if (!ok) return msg('app-msg', data.error === 'quota_exhausted' ? m().noQuota : data.error === 'daily_cap' ? m().dailyCap : m().failed)
  state.result = data; state.pages = pages; state.name = name; state.reviews = {}
  renderResults()
  $('results').scrollIntoView({ behavior: 'smooth' })
}

$('use-sample').addEventListener('click', async () => {
  const res = await fetch('/samples/contrat-prestation.pdf')
  analyse(await res.arrayBuffer(), 'contrat-prestation.pdf')
})
$('use-file').addEventListener('click', async () => {
  const f = $('file').files[0]
  if (!f) return msg('app-msg', m().noFile)
  if (f.size > MAX_BYTES) return msg('app-msg', m().tooBig)
  analyse(await f.arrayBuffer(), f.name)
})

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
  $('rows').innerHTML = r.fields.map((f, i) => {
    const rev = state.reviews[i] || {}
    const value = rev.status === 'corrected' ? rev.value : f.value
    const source = f.quote
      ? `<span class="quote">« ${esc(f.quote)} »</span>${checkBadge(f.check)}
         ${f.page ? `<button class="link" data-view="${i}">${m().page} ${f.page}, ${m().viewSource}</button>` : ''}`
      : checkBadge('no_quote')
    const btn = (s, label) => `<button class="small ${rev.status === s ? 'on-' + s : ''}" data-review="${i}" data-status="${s}">${label}</button>`
    return `<tr>
      <td class="key">${esc(f.key)}<small>${esc(f.label)}</small></td>
      <td class="value">${value ? esc(value) : `<span class="muted">${m().notInContract}</span>`}</td>
      <td class="source">${source}</td>
      <td class="review">${btn('approved', '✓')} ${btn('corrected', '✎')} ${btn('rejected', '✗')}</td>
    </tr>`
  }).join('')
  const n = Object.keys(state.reviews).length
  $('review-count').textContent = m().reviewed(n, r.fields.length)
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
  // Highlight the quote, tolerant to whitespace differences.
  let html = esc(text)
  if (f.quote) {
    const words = f.quote.trim().split(/\s+/).map((w) => esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    const re = new RegExp(words.join('\\s+'), 'i')
    html = html.replace(re, (mm) => `<mark>${mm}</mark>`)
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
