/* ==========================================================================
   Karatasi Sawa - app.js  (v2: talks to the Express API)
   One script shared by every page. Each page sets <body data-page="...">
   and the matching init function runs.
   Sections: 1 API helper | 2 DOM helpers | 3 Shared UI | 4 Home search
             5 Services directory | 6 Checklist + WhatsApp | 7 Contact form | 8 Boot
   ========================================================================== */
(function () {
  'use strict';

  /* 1. API HELPER -------------------------------------------------------- */

  /**
   * Call the JSON API. Resolves with the parsed body, or rejects with an Error that has:
   *   .network  true when the server could not be reached at all
   *   .status   the HTTP status (404, 422, 429, ...)
   *   .body     the parsed JSON error body, when there was one
   */
  async function api(path, options) {
    let res;
    try {
      res = await fetch('/api' + path, Object.assign({ headers: { Accept: 'application/json' } }, options));
    } catch (e) {
      const err = new Error('Network error');
      err.network = true;
      throw err;
    }
    let body = null;
    try { body = await res.json(); } catch (e) { /* 204 or non-JSON body */ }
    if (!res.ok) {
      const err = new Error((body && body.error) || 'Request failed (' + res.status + ')');
      err.status = res.status;
      err.body = body;
      throw err;
    }
    return body;
  }

  /* 2. DOM HELPERS ------------------------------------------------------- */

  /** Create an element. Text is always set with textContent, never parsed as HTML. */
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const $ = (selector, root) => (root || document).querySelector(selector);

  const ARROW_PATH = 'M3 10h12M11 5l5 5-5 5';
  /** Small right-arrow icon built with DOM calls (no innerHTML). */
  function arrowIcon() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', ARROW_PATH);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  }

  /** Friendly message for a failed API call. */
  function errorText(err, what) {
    if (err && err.network) return 'We could not reach the server. Check your connection and try again.';
    if (err && err.status === 429) return 'Too many requests. Please wait a moment and try again.';
    return 'Something went wrong while loading ' + what + '. Please try again.';
  }

  /** Show an error box with a Retry button inside `container`. */
  function showError(container, message, retry) {
    container.textContent = '';
    const box = el('div', 'callout callout--error');
    box.setAttribute('role', 'alert');
    box.appendChild(el('p', '', message));
    if (retry) {
      const btn = el('button', 'btn btn--secondary', 'Try again');
      btn.type = 'button';
      btn.addEventListener('click', retry);
      box.appendChild(btn);
    }
    container.appendChild(box);
  }

  const serviceUrl = (id) => '/checklist.html?service=' + encodeURIComponent(id);

  /* 3. SHARED UI: navigation, active link, year -------------------------- */
  function initNav() {
    const toggle = $('#navToggle');
    const menu = $('#navMenu');
    if (toggle && menu) {
      const setOpen = (open) => {
        menu.classList.toggle('is-open', open);
        toggle.setAttribute('aria-expanded', String(open));
      };
      toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
      menu.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') { setOpen(false); toggle.focus(); }
      });

      // Highlight the current page (checklists count as "Services")
      const page = document.body.dataset.page;
      const target = { home: '/index.html', services: '/services.html', checklist: '/services.html',
                       about: '/about.html', contact: '/contact.html' }[page];
      menu.querySelectorAll('a').forEach((a) => {
        if (a.getAttribute('href') === target) a.setAttribute('aria-current', 'page');
      });
    }
    const year = $('#year');
    if (year) year.textContent = new Date().getFullYear();
  }

  /* 4. HOME: PREDICTIVE SEARCH + AGENCY LIST ----------------------------- */
  function initHome() {
    const form = $('#searchForm');
    const input = $('#searchInput');
    const list = $('#searchResults');
    if (form && input && list) wireSearch(form, input, list);

    // Fill the "Browse by agency" list from the API
    const agencyList = $('#agencyList');
    if (agencyList) {
      api('/categories').then((cats) => {
        if (!cats.length) return;
        agencyList.textContent = '';
        cats.forEach((c) => {
          const li = el('li');
          const a = el('a');
          a.href = '/services.html?category=' + encodeURIComponent(c.name);
          const label = el('span', '', c.name + ' ');
          label.appendChild(el('small', '', '(' + c.count + (c.count === 1 ? ' service)' : ' services)')));
          a.appendChild(label);
          a.appendChild(arrowIcon());
          li.appendChild(a);
          agencyList.appendChild(li);
        });
      }).catch(() => { /* keep the static "All services" link */ });
    }
  }

  function wireSearch(form, input, list) {
    let results = [];
    let active = -1;
    let timer = null;
    let latest = 0;   // guards against out-of-order responses

    function close() {
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      active = -1;
    }
    function open() {
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    }
    function setActive(index) {
      const links = list.querySelectorAll('a');
      active = index;
      links.forEach((a, i) => {
        const on = i === index;
        a.classList.toggle('is-active', on);
        a.setAttribute('aria-selected', String(on));
        if (on) input.setAttribute('aria-activedescendant', a.id);
      });
      if (index < 0) input.removeAttribute('aria-activedescendant');
    }
    function message(text) {
      list.textContent = '';
      const li = el('li', 'search__msg', text);
      li.setAttribute('role', 'presentation');
      list.appendChild(li);
      results = [];
      open();
    }
    function render(data, q) {
      results = data.slice(0, 6);
      if (!results.length) return message('No services found for “' + q + '”.');
      list.textContent = '';
      results.forEach((s, i) => {
        const li = el('li');
        li.setAttribute('role', 'presentation');
        const a = el('a');
        a.id = 'search-opt-' + i;
        a.href = serviceUrl(s.id);
        a.setAttribute('role', 'option');
        a.appendChild(el('span', '', s.title));
        a.appendChild(el('span', 'tag', s.category));
        li.appendChild(a);
        list.appendChild(li);
      });
      active = -1;
      open();
    }

    async function run() {
      const q = input.value.trim();
      if (!q) { close(); return; }
      const mine = ++latest;
      try {
        const data = await api('/services?q=' + encodeURIComponent(q));
        if (mine === latest) render(data, q);
      } catch (e) {
        if (mine === latest) message('Search is not available right now. Please try again.');
      }
    }

    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 150); });
    input.addEventListener('focus', () => { if (input.value.trim() && results.length) open(); });
    input.addEventListener('keydown', (e) => {
      const count = list.querySelectorAll('a').length;
      if (e.key === 'ArrowDown' && count) { e.preventDefault(); setActive((active + 1) % count); }
      else if (e.key === 'ArrowUp' && count) { e.preventDefault(); setActive((active - 1 + count) % count); }
      else if (e.key === 'Escape') { close(); }
    });

    // Enter: open the highlighted suggestion, otherwise show all matches on the directory page
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = input.value.trim();
      if (!q) { input.focus(); return; }
      if (active >= 0 && results[active]) window.location.href = serviceUrl(results[active].id);
      else window.location.href = '/services.html?q=' + encodeURIComponent(q);
    });

    document.addEventListener('click', (e) => { if (!form.contains(e.target)) close(); });
  }

  /* 5. SERVICES DIRECTORY ------------------------------------------------ */
  function initServices() {
    const listEl = $('#servicesList');
    const chipsEl = $('#agencyChips');
    const input = $('#filterInput');
    const countEl = $('#resultCount');
    if (!listEl || !chipsEl || !input || !countEl) return;

    const params = new URLSearchParams(window.location.search);
    let category = params.get('category') || '';
    input.value = params.get('q') || '';
    let latest = 0;
    let timer = null;

    function renderChips(cats) {
      chipsEl.textContent = '';
      const all = [{ name: '', label: 'All agencies' }].concat(cats.map((c) => ({ name: c.name, label: c.name + ' (' + c.count + ')' })));
      all.forEach((c) => {
        const li = el('li');
        const btn = el('button', 'chip', c.label);
        btn.type = 'button';
        btn.setAttribute('aria-pressed', String(c.name.toLowerCase() === category.toLowerCase()));
        btn.addEventListener('click', () => {
          category = c.name;
          chipsEl.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
          refresh();
        });
        li.appendChild(btn);
        chipsEl.appendChild(li);
      });
    }

    function renderList(data) {
      listEl.textContent = '';
      if (!data.length) {
        const box = el('div', 'empty');
        box.appendChild(el('p', '', 'No services match your search.'));
        box.appendChild(el('p', 'muted', 'Try a different word, or clear the agency filter.'));
        listEl.appendChild(box);
        return;
      }
      const groups = new Map();
      data.forEach((s) => {
        if (!groups.has(s.category)) groups.set(s.category, []);
        groups.get(s.category).push(s);
      });
      groups.forEach((items, name) => {
        const section = el('section', 'group');
        const h2 = el('h2', 'group__title', name + ' ');
        h2.appendChild(el('small', '', items.length + (items.length === 1 ? ' service' : ' services')));
        section.appendChild(h2);
        const ul = el('ul', 'service-list');
        items.forEach((s) => {
          const li = el('li', 'service-row');
          const a = el('a', 'service-row__title', s.title);
          a.href = serviceUrl(s.id);
          li.appendChild(a);
          if (s.summary) li.appendChild(el('p', '', s.summary));
          if (s.cost) li.appendChild(el('div', 'service-row__meta', 'Fee: ' + s.cost));
          ul.appendChild(li);
        });
        section.appendChild(ul);
        listEl.appendChild(section);
      });
    }

    async function refresh() {
      const q = input.value.trim();
      const mine = ++latest;
      // keep the address bar in sync so a filtered view can be shared
      const qs = new URLSearchParams();
      if (q) qs.set('q', q);
      if (category) qs.set('category', category);
      history.replaceState(null, '', window.location.pathname + (qs.toString() ? '?' + qs : ''));
      try {
        const data = await api('/services?' + new URLSearchParams({ q, category }));
        if (mine !== latest) return;
        countEl.textContent = data.length + (data.length === 1 ? ' service found' : ' services found');
        renderList(data);
      } catch (e) {
        if (mine !== latest) return;
        countEl.textContent = '';
        showError(listEl, errorText(e, 'the services'), refresh);
      }
    }

    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(refresh, 200); });

    api('/categories').then(renderChips).catch(() => { chipsEl.textContent = ''; });
    refresh();
  }

  /* 6. CHECKLIST PAGE + WHATSAPP + PRINT --------------------------------- */
  const STORAGE_PREFIX = 'karatasi-sawa:';

  // localStorage can throw (private mode, blocked storage), so guard every access
  function readChecked(id) {
    try { return JSON.parse(localStorage.getItem(STORAGE_PREFIX + id)) || []; } catch (e) { return []; }
  }
  function saveChecked(id, arr) {
    try { localStorage.setItem(STORAGE_PREFIX + id, JSON.stringify(arr)); } catch (e) { /* ignore */ }
  }

  /** Format a service as a WhatsApp-friendly text message. */
  function buildShareText(s) {
    const lines = [];
    lines.push('*' + s.title + '* (' + s.category + ')', '');
    lines.push('✅ *What to carry:*');
    s.what_to_carry.forEach((item) => lines.push('• ' + item));
    lines.push('', '💰 *What to pay:* ' + s.what_to_pay);
    lines.push('', '📍 *Where to go:* ' + s.where_to_go);
    if (s.pro_tips && s.pro_tips.length) {
      lines.push('', '💡 *Pro tips:*');
      s.pro_tips.forEach((t) => lines.push('• ' + t));
    }
    lines.push('', 'Fees can change. Confirm with the agency before you pay.');
    lines.push('Checklist: ' + window.location.href);
    return lines.join('\n');
  }

  function shareToWhatsApp(service) {
    const url = 'https://wa.me/?text=' + encodeURIComponent(buildShareText(service));
    window.open(url, '_blank', 'noopener');
  }

  function panel(kind, mark, title) {
    const section = el('section', 'panel panel--' + kind);
    const head = el('div', 'panel__head');
    head.appendChild(el('span', 'panel__mark', mark));
    head.appendChild(el('h2', '', title));
    section.appendChild(head);
    const body = el('div', 'panel__body');
    section.appendChild(body);
    return { section, body };
  }

  function renderChecklist(s) {
    document.title = s.title + ' checklist | Karatasi Sawa';
    const crumb = $('#crumbTitle');
    if (crumb) crumb.textContent = s.title;

    // Page heading
    const head = $('#checklistHead');
    head.textContent = '';
    head.appendChild(el('span', 'tag', s.category));
    const h1 = el('h1', '', s.title);
    h1.style.marginTop = '10px';
    head.appendChild(h1);
    if (s.summary) head.appendChild(el('p', '', s.summary));

    const root = $('#checklistRoot');
    root.textContent = '';
    const layout = el('div', 'layout layout--checklist');
    const main = el('div', 'stack');

    /* Block 1: What to carry (checkboxes + progress) */
    const carry = panel('carry', '1', 'What to carry');
    const total = s.what_to_carry.length;
    let checked = readChecked(s.id).filter((n) => Number.isInteger(n) && n >= 0 && n < total);

    const meter = el('div', 'meter');
    const meterLabel = el('div', 'meter__label');
    const meterText = el('span');
    meterLabel.appendChild(meterText);
    const track = el('div', 'meter__track');
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', String(total));
    track.setAttribute('aria-label', 'Documents packed');
    const fill = el('div', 'meter__fill');
    track.appendChild(fill);
    meter.appendChild(meterLabel);
    meter.appendChild(track);
    carry.body.appendChild(meter);

    function updateMeter() {
      meterText.textContent = checked.length + ' of ' + total + ' packed';
      fill.style.width = (total ? (checked.length / total) * 100 : 0) + '%';
      track.setAttribute('aria-valuenow', String(checked.length));
    }

    const ul = el('ul', 'check-list');
    s.what_to_carry.forEach((item, i) => {
      const li = el('li');
      const label = el('label', 'check-item');
      const box = el('input');
      box.type = 'checkbox';
      box.checked = checked.includes(i);
      box.addEventListener('change', () => {
        checked = checked.filter((n) => n !== i);
        if (box.checked) checked.push(i);
        saveChecked(s.id, checked);
        updateMeter();
      });
      label.appendChild(box);
      label.appendChild(el('span', '', item));
      li.appendChild(label);
      ul.appendChild(li);
    });
    carry.body.appendChild(ul);
    updateMeter();
    main.appendChild(carry.section);

    /* Block 2: What to pay (cost highlighted) */
    const pay = panel('pay', '2', 'What to pay');
    if (s.cost) pay.body.appendChild(el('p', 'fee', s.cost));
    pay.body.appendChild(el('p', 'fee-note', s.what_to_pay));
    main.appendChild(pay.section);

    /* Block 3: Where to go + pro tips */
    const go = panel('go', '3', 'Where to go');
    go.body.appendChild(el('p', '', s.where_to_go));
    if (s.pro_tips && s.pro_tips.length) {
      go.body.appendChild(el('h3', 'subhead', 'Pro tips'));
      const tips = el('ul', 'tips');
      s.pro_tips.forEach((t) => tips.appendChild(el('li', '', t)));
      go.body.appendChild(tips);
    }
    main.appendChild(go.section);

    layout.appendChild(main);

    /* Sidebar: at-a-glance facts + actions */
    const aside = el('aside', 'stack');
    const card = el('div', 'aside-card aside-card--sticky');
    card.appendChild(el('h2', '', 'At a glance'));
    const facts = el('dl', 'facts');
    const addFact = (term, value) => {
      const row = el('div');
      row.appendChild(el('dt', '', term));
      row.appendChild(el('dd', '', value));
      facts.appendChild(row);
    };
    addFact('Agency', s.category);
    if (s.cost) addFact('Fee', s.cost);
    addFact('Details checked', s.last_verified ? formatDate(s.last_verified) : 'Not yet verified. Confirm with the agency.');
    card.appendChild(facts);

    if (s.official_link) {
      const official = el('a', 'btn btn--secondary btn--block no-print', 'Official portal');
      official.href = s.official_link;
      official.target = '_blank';
      official.rel = 'noopener';
      official.appendChild(arrowIcon());
      card.appendChild(official);
    }

    // Share/Print buttons are built twice from one function: a sticky bar for
    // phones (shown below 840px) and a block inside the sidebar card for desktop.
    function makeActions(className) {
      const wrap = el('div', className + ' no-print');
      const share = el('button', 'btn btn--whatsapp btn--block', 'Share to WhatsApp');
      share.type = 'button';
      share.addEventListener('click', () => shareToWhatsApp(s));
      const print = el('button', 'btn btn--secondary btn--block', 'Print this checklist');
      print.type = 'button';
      print.addEventListener('click', () => window.print());
      wrap.appendChild(share);
      wrap.appendChild(print);
      return wrap;
    }
    card.appendChild(makeActions('actions-desktop'));
    aside.appendChild(card);

    const warn = el('div', 'callout no-print');
    warn.appendChild(el('p', '', 'Fees and requirements change. Confirm the current details with the agency or on eCitizen before you pay or travel.'));
    aside.appendChild(warn);
    layout.appendChild(aside);
    root.appendChild(layout);
    // Sticky phone bar: a direct child of root, so it stays pinned while the whole checklist scrolls
    root.appendChild(makeActions('action-bar'));

    root.appendChild(el('p', 'print-only', 'Printed from Karatasi Sawa: ' + window.location.href));
  }

  function formatDate(iso) {
    const d = new Date(iso + 'T00:00:00');
    return isNaN(d) ? iso : d.toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  async function initChecklist() {
    const root = $('#checklistRoot');
    const head = $('#checklistHead');
    if (!root || !head) return;
    const id = new URLSearchParams(window.location.search).get('service');

    async function load() {
      if (!id) return notFound();
      try {
        renderChecklist(await api('/services/' + encodeURIComponent(id)));
      } catch (e) {
        if (e.status === 404) return notFound();
        head.textContent = '';
        head.appendChild(el('h1', '', 'Checklist unavailable'));
        showError(root, errorText(e, 'this checklist'), load);
      }
    }

    function notFound() {
      document.title = 'Service not found | Karatasi Sawa';
      head.textContent = '';
      head.appendChild(el('h1', '', 'Service not found'));
      root.textContent = '';
      const box = el('div', 'callout callout--error');
      box.appendChild(el('p', '', 'We could not find that service. It may have been renamed or removed.'));
      const a = el('a', 'btn', 'Browse all services');
      a.href = '/services.html';
      box.appendChild(a);
      root.appendChild(box);
    }

    load();
  }

  /* 7. CONTACT FORM ------------------------------------------------------ */
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function setFieldError(input, message) {
    const field = input.closest('.field');
    const error = field.querySelector('.field__error');
    field.classList.toggle('has-error', Boolean(message));
    error.textContent = message || '';
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  function initContact() {
    const form = $('#contactForm');
    if (!form) return;
    const f = form.elements;
    const result = $('#formResult');
    const submit = $('#submitBtn');

    // Each check returns true when valid and shows or clears its own error.
    // These mirror the server's rules so people get instant feedback, but the
    // server re-checks everything.
    const checks = {
      name: () => {
        const ok = f.name.value.trim() !== '';
        setFieldError(f.name, ok ? '' : 'Please enter your name.');
        return ok;
      },
      email: () => {
        const v = f.email.value.trim();
        const ok = EMAIL_RE.test(v);
        setFieldError(f.email, ok ? '' : (v ? 'Enter a valid email like name@example.com.' : 'Please enter your email.'));
        return ok;
      },
      subject: () => {
        const ok = f.subject.value.trim() !== '';
        setFieldError(f.subject, ok ? '' : 'Please add a subject.');
        return ok;
      },
      message: () => {
        const ok = f.message.value.trim().length >= 10;
        setFieldError(f.message, ok ? '' : 'Message should be at least 10 characters.');
        return ok;
      },
    };
    Object.keys(checks).forEach((k) => {
      f[k].addEventListener('blur', checks[k]);
      // Clear an existing error the moment the value becomes valid. If it were
      // cleared on blur instead, the layout would shift between mouse-down and
      // mouse-up on "Send message" and the click would be lost.
      f[k].addEventListener('input', () => {
        if (f[k].closest('.field').classList.contains('has-error')) checks[k]();
      });
    });

    function showResult(kind, title, text) {
      result.hidden = false;
      result.className = 'callout callout--' + kind;
      result.textContent = '';
      result.appendChild(el('h2', '', title));
      result.appendChild(el('p', '', text));
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      result.hidden = true;
      // run every check (no short-circuit) so all errors show together
      const valid = Object.keys(checks).map((k) => checks[k]()).every(Boolean);
      if (!valid) {
        const firstBad = form.querySelector('[aria-invalid="true"]');
        if (firstBad) firstBad.focus();
        return;
      }

      submit.disabled = true;
      submit.textContent = 'Sending...';
      try {
        await api('/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            name: f.name.value, email: f.email.value, subject: f.subject.value,
            message: f.message.value, website: f.website.value,
          }),
        });
        showResult('success', 'Message sent', 'Thank you for your feedback. We read every message.');
        form.reset();
        Object.keys(checks).forEach((k) => setFieldError(f[k], ''));
        result.scrollIntoView({ behavior: 'smooth', block: 'center' });
        result.setAttribute('tabindex', '-1');
        result.focus({ preventScroll: true });
      } catch (err) {
        if (err.status === 422 && err.body && err.body.fields) {
          Object.keys(err.body.fields).forEach((k) => { if (f[k]) setFieldError(f[k], err.body.fields[k]); });
          const firstBad = form.querySelector('[aria-invalid="true"]');
          if (firstBad) firstBad.focus();
        } else if (err.status === 429) {
          showResult('error', 'Too many messages', 'Please wait a few minutes before sending another message.');
        } else {
          showResult('error', 'Message not sent', errorText(err, 'the form') + ' Your message is still here, so you can try again.');
        }
      } finally {
        submit.disabled = false;
        submit.textContent = 'Send message';
      }
    });
  }

  /* 8. BOOT -------------------------------------------------------------- */
  document.addEventListener('DOMContentLoaded', () => {
    initNav();
    const page = document.body.dataset.page;
    if (page === 'home') initHome();
    if (page === 'services') initServices();
    if (page === 'checklist') initChecklist();
    if (page === 'contact') initContact();
  });
})();
