/*
 * Testing Portal – the rule pop-up (0.4.2-m3, docs/specs/catalogue-page.md): what a
 * finding's rule checks, from the Catalogue, without leaving the results.
 *
 * Opened by the "Rule … in the catalogue" buttons of the report, the fix screen and
 * the comparison (data-act="rule", data-r = rule, data-p = part, data-n = run number).
 * It shows the check's card (js/ui/catalogue.js cardBody) with the finding's part
 * first and the values of the settings of that run. "Show in the Catalogue" opens
 * #catalogue/<rule>[-<part>] in the same tab; Back comes back to the same place
 * (state.returnTo, js/app.js). Not in the printable report, the CSV or the email.
 */
(function (g) {
  'use strict';
  const TP = g.TP = g.TP || {};
  const { ic, esc } = TP.ui.h;
  let dlg = null, from = null, fromFid = null;

  function ensure() {
    if (dlg && dlg.isConnected) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'rulepop';
    dlg.className = 'rulepop';
    dlg.setAttribute('aria-labelledby', 'rp-h');
    document.body.appendChild(dlg);
    // a click on the backdrop closes it (the dialog's own box has padding 0, so its content covers it)
    dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
    dlg.addEventListener('close', () => {
      document.documentElement.classList.remove('popup-open');
      if (from && from.isConnected) from.focus({ preventScroll: true });
      from = null;
    });
    return dlg;
  }
  function close() { if (dlg && dlg.open) dlg.close(); }

  /* the run the finding belongs to: its settings and country are the ones shown */
  function runOf(state, n) {
    if (n != null && n !== '' && TP.session && state.session) {
      const r = TP.session.byN(state.session, +n);
      if (r && r.result) return r.result;
    }
    return state.result || null;
  }

  function frame(key, title, body, foot) {
    return `<div class="rp-box">
      <header class="rp-head"><div><span class="rid">Rule ${esc(key)}</span><h2 id="rp-h">${title}</h2></div>
        <button class="rp-x" data-act="rule-close" aria-label="Close">${ic('x', 22)}</button></header>
      <div class="rp-body">${body}</div>
      <footer class="rp-foot">${foot || ''}<button class="btn pri" data-act="rule-close">Close</button></footer></div>`;
  }

  async function open(d, state) {
    const rule = d.r, part = d.p || '', key = rule + (part ? '-' + part : '');
    const run = runOf(state, d.n);
    const el = ensure();
    from = document.activeElement;
    fromFid = from && from.dataset ? from.dataset.fid || null : null;
    el.innerHTML = frame(key, 'Rule details', '<p class="boot">Loading the catalogue…</p>');
    if (!el.open) { el.showModal(); document.documentElement.classList.add('popup-open'); }
    const C = TP.ui.catalogue;
    try { await C.load(); }
    catch (err) { el.innerHTML = frame(key, 'Rule details', `<p class="boot bad">The catalogue could not be loaded: ${esc(err.message || err)}</p>`); return; }
    if (!el.open) return;
    const c = C.byId(rule);
    const go = `<a class="btn sec" href="#catalogue/${esc(c ? key : '')}" data-act="rule-go" data-k="${esc(c ? key : '')}">${ic('arrow', 18)}Show in the Catalogue</a>`;
    if (!c) { el.innerHTML = frame(key, 'Not in the catalogue', `<p>Rule ${esc(key)} is not in the validation catalogue of this version.</p>`, go); return; }
    const src = run && run.settingsSource ? run.settingsSource : { kind: 'built-in' };
    const where = run ? `Values as in this run: ${esc(run.countryName || run.country || '')}${run.country ? ', ' : ''}${src.kind === 'session' ? `settings file <b>${esc(src.name)}</b>` : 'built-in settings'}.` : '';
    const body = (where ? `<p class="rp-run">${ic('info', 18)}<span>${where}</span></p>` : '')
      + C.cardBody(c, { st: run && run.settings ? run.settings : undefined, popup: true, part });
    el.innerHTML = frame(key, C.inline(c.check), body, go);
    const h = el.querySelector('.rp-head h2');
    if (h) { h.tabIndex = -1; h.focus(); }
  }

  TP.ui.actions = TP.ui.actions || {};
  Object.assign(TP.ui.actions, {
    rule: (d, state) => { open(d, state); },
    'rule-close': () => close(),
    'rule-go': (d, state) => {
      state.returnTo = { screen: state.screen, y: window.scrollY, fid: fromFid };
      from = null;
      close();
      location.hash = `#catalogue${d.k ? '/' + d.k : ''}`;
    }
  });
  TP.ui.rulePopup = { open, close };
})(typeof self !== 'undefined' ? self : globalThis);
