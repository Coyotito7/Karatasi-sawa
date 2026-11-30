/* ==========================================================================
   Karatasi Sawa - app.js
   One script shared by every page. Each page sets <body data-page="...">
   and the matching init function below runs.
   Sections: 1 Data loading | 2 Shared UI | 3 Search | 4 Services directory
             5 Checklist page + WhatsApp | 6 Contact form | 7 Boot
   ========================================================================== */
(function () {
    'use strict';

    /* 1. DATA LOADING ------------------------------------------------------ */
    var DATA_URL = 'data.json';
    var servicesCache = null;

    /**
     * Fetch the services array once and reuse it.
     * NOTE: browsers block fetch() on file:// pages. Run a tiny local server
     * (e.g. `python -m http.server`) and open http://localhost:8000
     */
    function loadServices() {
        if (servicesCache) { return Promise.resolve(servicesCache); }
        return fetch(DATA_URL)
            .then(function (res) {
                if (!res.ok) { throw new Error('HTTP ' + res.status); }
                return res.json();
            })
            .then(function (data) {
                servicesCache = data;
                return data;
            });
    }

    /** Small helper: create an element with optional class and text (text is never parsed as HTML). */
    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) { node.className = className; }
        if (text !== undefined) { node.textContent = text; }
        return node;
    }

    /** Show a friendly error inside a container when data can't be loaded. */
    function showLoadError(container) {
        container.textContent = '';
        var box = el('div', 'notice notice--error');
        box.appendChild(el('strong', '', 'Could not load the services data. '));
        box.appendChild(document.createTextNode(
            'If you opened this file directly, start a local server (for example "python -m http.server") ' +
            'and visit http://localhost:8000 instead.'
        ));
        container.appendChild(box);
    }

    /* 2. SHARED UI: hamburger menu, active link, footer year ---------------- */
    function initNav() {
        var toggle = document.getElementById('navToggle');
        var menu = document.getElementById('navMenu');
        if (!toggle || !menu) { return; }

        function setOpen(open) {
            menu.classList.toggle('is-open', open);
            toggle.setAttribute('aria-expanded', String(open));
        }

        toggle.addEventListener('click', function () {
            setOpen(toggle.getAttribute('aria-expanded') !== 'true');
        });

        // Close after choosing a link, or when pressing Escape
        menu.addEventListener('click', function (e) {
            if (e.target.tagName === 'A') { setOpen(false); }
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') { setOpen(false); }
        });

        // Mark the current page's link (checklist pages count as "Services")
        var page = document.body.getAttribute('data-page');
        var map = {
            home: 'index.html', services: 'services.html', checklist: 'services.html',
            about: 'about.html', contact: 'contact.html'
        };
        var links = menu.querySelectorAll('a');
        for (var i = 0; i < links.length; i++) {
            if (links[i].getAttribute('href') === map[page]) {
                links[i].setAttribute('aria-current', 'page');
            }
        }
    }

    function initFooterYear() {
        var span = document.getElementById('year');
        if (span) { span.textContent = new Date().getFullYear(); }
    }

    /* 3. PREDICTIVE SEARCH (home page) ------------------------------------- */
    function matches(service, query) {
        var haystack = [service.title, service.category, service.id.replace(/-/g, ' ')]
            .concat(service.keywords || []).join(' ').toLowerCase();
        // every typed word must appear somewhere in the haystack
        return query.toLowerCase().split(/\s+/).filter(Boolean).every(function (word) {
            return haystack.indexOf(word) !== -1;
        });
    }

    function initSearch() {
        var form = document.getElementById('searchForm');
        var input = document.getElementById('searchInput');
        var list = document.getElementById('searchResults');
        if (!form || !input || !list) { return; }

        var current = [];   // results currently displayed
        var active = -1;    // keyboard-highlighted index

        function render(results, query) {
            list.textContent = '';
            current = results;
            active = -1;
            if (!query) { list.hidden = true; return; }

            if (results.length === 0) {
                list.appendChild(el('li', 'search__empty', 'No services found for "' + query + '".'));
            } else {
                results.slice(0, 6).forEach(function (s) {
                    var li = document.createElement('li');
                    var a = el('a');
                    a.href = 'checklist.html?service=' + encodeURIComponent(s.id);
                    a.appendChild(el('span', '', s.title));
                    a.appendChild(el('span', 'tag', s.category));
                    li.appendChild(a);
                    list.appendChild(li);
                });
            }
            list.hidden = false;
        }

        function highlight(index) {
            var links = list.querySelectorAll('a');
            links.forEach(function (a, i) { a.classList.toggle('is-active', i === index); });
        }

        input.addEventListener('input', function () {
            var q = input.value.trim();
            loadServices()
                .then(function (data) {
                    render(q ? data.filter(function (s) { return matches(s, q); }) : [], q);
                })
                .catch(function () { showLoadError(list); list.hidden = false; });
        });

        input.addEventListener('keydown', function (e) {
            var links = list.querySelectorAll('a');
            if (e.key === 'ArrowDown' && links.length) {
                e.preventDefault();
                active = (active + 1) % links.length;
                highlight(active);
            } else if (e.key === 'ArrowUp' && links.length) {
                e.preventDefault();
                active = (active - 1 + links.length) % links.length;
                highlight(active);
            } else if (e.key === 'Escape') {
                list.hidden = true;
            }
        });

        // Enter / "Search" button: open highlighted (or first) result, else the full directory
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            var q = input.value.trim();
            if (!q) { return; }
            var links = list.querySelectorAll('a');
            if (links.length) {
                window.location.href = links[active >= 0 ? active : 0].href;
            } else {
                window.location.href = 'services.html?q=' + encodeURIComponent(q);
            }
        });

        // Hide dropdown when clicking elsewhere
        document.addEventListener('click', function (e) {
            if (!form.contains(e.target)) { list.hidden = true; }
        });
    }

    /* 4. SERVICES DIRECTORY (services.html) -------------------------------- */
    function initServices() {
        var container = document.getElementById('servicesList');
        var filter = document.getElementById('filterInput');
        if (!container) { return; }

        function render(data) {
            container.textContent = '';
            if (data.length === 0) {
                container.appendChild(el('p', 'muted', 'No matching services. Try a different word.'));
                return;
            }
            // Group by category, preserving first-seen order
            var groups = {};
            var order = [];
            data.forEach(function (s) {
                if (!groups[s.category]) { groups[s.category] = []; order.push(s.category); }
                groups[s.category].push(s);
            });

            order.forEach(function (cat) {
                var section = el('section', 'category');
                section.appendChild(el('h2', 'category__title', cat));
                var grid = el('div', 'card-list');
                groups[cat].forEach(function (s) {
                    var card = el('a', 'card');
                    card.href = 'checklist.html?service=' + encodeURIComponent(s.id);
                    card.appendChild(el('h3', '', s.title));
                    card.appendChild(el('p', '', s.cost ? 'Cost: ' + s.cost : 'View checklist'));
                    grid.appendChild(card);
                });
                section.appendChild(grid);
                container.appendChild(section);
            });
        }

        loadServices().then(function (data) {
            // Pre-fill filter from ?q= (sent by the home page search)
            var q = new URLSearchParams(window.location.search).get('q') || '';
            if (filter) { filter.value = q; }
            render(q ? data.filter(function (s) { return matches(s, q); }) : data);

            if (filter) {
                filter.addEventListener('input', function () {
                    var term = filter.value.trim();
                    render(term ? data.filter(function (s) { return matches(s, term); }) : data);
                });
            }
        }).catch(function () { showLoadError(container); });
    }

    /* 5. CHECKLIST PAGE + WHATSAPP SHARING (checklist.html) ---------------- */
    var storagePrefix = 'karatasi-sawa:';

    // localStorage can throw (private mode etc.), so every access is guarded
    function readChecked(id) {
        try { return JSON.parse(localStorage.getItem(storagePrefix + id)) || []; }
        catch (e) { return []; }
    }
    function saveChecked(id, arr) {
        try { localStorage.setItem(storagePrefix + id, JSON.stringify(arr)); }
        catch (e) { /* ignore - ticking still works for this visit */ }
    }

    /** Turn a service into a WhatsApp-friendly text message. */
    function buildShareText(s) {
        var lines = [];
        lines.push('*' + s.title + '* (' + s.category + ')');
        lines.push('');
        lines.push('✅ *What to carry:*');
        s.what_to_carry.forEach(function (item) { lines.push('• ' + item); });
        lines.push('');
        lines.push('💰 *What to pay:* ' + s.what_to_pay);
        lines.push('');
        lines.push('📍 *Where to go:* ' + s.where_to_go);
        if (s.pro_tips && s.pro_tips.length) {
            lines.push('');
            lines.push('💡 *Pro tips:*');
            s.pro_tips.forEach(function (t) { lines.push('• ' + t); });
        }
        lines.push('');
        lines.push('Checked with Karatasi Sawa: ' + window.location.href);
        return lines.join('\n');
    }

    function shareToWhatsApp(service) {
        var url = 'https://wa.me/?text=' + encodeURIComponent(buildShareText(service));
        window.open(url, '_blank', 'noopener');
    }

    function renderChecklist(root, s) {
        document.title = s.title + ' Checklist | Karatasi Sawa';
        root.textContent = '';

        // Header
        var head = el('div', 'checklist-head');
        head.appendChild(el('span', 'tag', s.category));
        head.appendChild(el('h1', '', s.title));
        root.appendChild(head);

        // Block 1: What to carry (checkbox UI)
        var carry = el('section', 'block block--carry');
        carry.appendChild(el('h2', 'block__title', '🎒 What to Carry'));
        var progress = el('p', 'progress');
        progress.setAttribute('aria-live', 'polite');
        carry.appendChild(progress);

        var checked = readChecked(s.id);
        var ul = el('ul', 'check-list');

        function updateProgress() {
            progress.textContent = checked.length + ' of ' + s.what_to_carry.length + ' packed';
        }

        s.what_to_carry.forEach(function (item, i) {
            var li = document.createElement('li');
            var label = el('label', 'check-item');
            var box = document.createElement('input');
            box.type = 'checkbox';
            box.checked = checked.indexOf(i) !== -1;
            box.addEventListener('change', function () {
                checked = checked.filter(function (n) { return n !== i; });
                if (box.checked) { checked.push(i); }
                saveChecked(s.id, checked);
                updateProgress();
            });
            label.appendChild(box);
            label.appendChild(el('span', '', item));
            li.appendChild(label);
            ul.appendChild(li);
        });
        carry.appendChild(ul);
        updateProgress();
        root.appendChild(carry);

        // Block 2: What to pay (cost highlighted)
        var pay = el('section', 'block block--pay');
        pay.appendChild(el('h2', 'block__title', '💰 What to Pay'));
        if (s.cost) { pay.appendChild(el('p', 'cost', s.cost)); }
        pay.appendChild(el('p', '', s.what_to_pay));
        root.appendChild(pay);

        // Block 3: Where to go + pro tips
        var go = el('section', 'block block--go');
        go.appendChild(el('h2', 'block__title', '📍 Where to Go'));
        go.appendChild(el('p', '', s.where_to_go));
        if (s.pro_tips && s.pro_tips.length) {
            go.appendChild(el('h3', '', '💡 Pro Tips'));
            var tips = el('ul', 'tips');
            s.pro_tips.forEach(function (t) { tips.appendChild(el('li', '', t)); });
            go.appendChild(tips);
        }
        root.appendChild(go);

        root.appendChild(el('p', 'notice',
            'Fees and requirements change. Confirm with the official agency or eCitizen before you travel.'));

        // Share button (sticky at the bottom on phones)
        var bar = el('div', 'share-bar');
        var btn = el('button', 'btn btn--whatsapp btn--block', '📲 Share to WhatsApp');
        btn.type = 'button';
        btn.addEventListener('click', function () { shareToWhatsApp(s); });
        bar.appendChild(btn);
        root.appendChild(bar);
    }

    function initChecklist() {
        var root = document.getElementById('checklistRoot');
        if (!root) { return; }
        var id = new URLSearchParams(window.location.search).get('service');

        loadServices().then(function (data) {
            var service = data.filter(function (s) { return s.id === id; })[0];
            if (!service) {
                root.textContent = '';
                var box = el('div', 'notice notice--error');
                box.appendChild(document.createTextNode('We could not find that service. '));
                var a = el('a', '', 'Browse all services');
                a.href = 'services.html';
                box.appendChild(a);
                root.appendChild(box);
                return;
            }
            renderChecklist(root, service);
        }).catch(function () { showLoadError(root); });
    }

    /* 6. CONTACT FORM VALIDATION (contact.html) ---------------------------- */
    var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    function setFieldError(input, message) {
        var field = input.closest('.field');
        var error = field.querySelector('.field__error');
        field.classList.toggle('has-error', Boolean(message));
        error.textContent = message || '';
        input.setAttribute('aria-invalid', message ? 'true' : 'false');
    }

    function initContact() {
        var form = document.getElementById('contactForm');
        if (!form) { return; }
        var name = form.elements.name;
        var email = form.elements.email;
        var subject = form.elements.subject;
        var message = form.elements.message;
        var status = document.getElementById('formStatus');

        // Each validator returns true when valid and shows/clears its own error
        function checkName() {
            var ok = name.value.trim() !== '';
            setFieldError(name, ok ? '' : 'Please enter your name.');
            return ok;
        }
        function checkEmail() {
            var value = email.value.trim();
            var ok = EMAIL_RE.test(value);
            setFieldError(email, ok ? '' : (value ? 'Enter a valid email like name@example.com.' : 'Please enter your email.'));
            return ok;
        }
        function checkSubject() {
            var ok = subject.value.trim() !== '';
            setFieldError(subject, ok ? '' : 'Please add a subject.');
            return ok;
        }
        function checkMessage() {
            var ok = message.value.trim().length >= 10;
            setFieldError(message, ok ? '' : 'Message should be at least 10 characters.');
            return ok;
        }

        // Validate as the user leaves each field
        name.addEventListener('blur', checkName);
        email.addEventListener('blur', checkEmail);
        subject.addEventListener('blur', checkSubject);
        message.addEventListener('blur', checkMessage);

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            status.hidden = true;
            // Run all checks (no short-circuit) so every error shows at once
            var results = [checkName(), checkEmail(), checkSubject(), checkMessage()];
            if (results.indexOf(false) !== -1) {
                var firstBad = form.querySelector('[aria-invalid="true"]');
                if (firstBad) { firstBad.focus(); }
                return;
            }
            // No backend in this version: show success and reset the form.
            status.textContent = '✅ Message Sent. Thank you for your feedback!';
            status.hidden = false;
            form.reset();
        });
    }

    /* 7. BOOT -------------------------------------------------------------- */
    document.addEventListener('DOMContentLoaded', function () {
        initNav();
        initFooterYear();
        var page = document.body.getAttribute('data-page');
        if (page === 'home') { initSearch(); }
        if (page === 'services') { initServices(); }
        if (page === 'checklist') { initChecklist(); }
        if (page === 'contact') { initContact(); }
    });
})();