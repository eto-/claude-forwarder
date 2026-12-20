// ==UserScript==
// @name         claude-forwarder
// @namespace    https://github.com/eto-/claude-forwarder
// @version      0.1
// @description  Receives files sent with cf (claude-forwarder) and attaches them to the chat
// @match        https://claude.ai/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const RETRY_MS = 5000;
  let ws = null;
  let generation = 0;
  let retryTimer = null;
  let lastTitle = null;

  const log = (...a) => console.log('[claude-forwarder]', ...a);

  GM_registerMenuCommand('Set hub URL', () => {
    const v = prompt('claude-forwarder hub URL (wss://host:port/)', GM_getValue('url', ''));
    if (v !== null) { GM_setValue('url', v.trim()); connect(); }
  });
  GM_registerMenuCommand('Set token', () => {
    const v = prompt('claude-forwarder token (from "cf --token")', '');
    if (v !== null) { GM_setValue('token', v.trim()); connect(); }
  });

  // chat title without the " - Claude" suffix; empty for untitled chats
  const chatTitle = () => document.title.replace(/\s*[-|\u2013\u2014]\s*Claude\s*$/, '').replace(/^Claude$/, '');

  function send (obj) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
  }

  function connect () {
    const gen = ++generation;
    clearTimeout(retryTimer);
    if (ws) ws.close();
    ws = null;
    const url = GM_getValue('url', ''), token = GM_getValue('token', '');
    if (!url || !token) { log('hub URL or token not set (Tampermonkey menu)'); return; }

    const sock = new WebSocket(url);
    ws = sock;
    sock.onopen = () => {
      lastTitle = chatTitle();
      sock.send(JSON.stringify({ type: 'hello', token, title: lastTitle, focused: document.hasFocus() }));
      log('connected');
    };
    sock.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.type === 'files') attach(m);
    };
    sock.onclose = (ev) => {
      if (gen !== generation) return;     // superseded by a newer connection
      ws = null;
      if (ev.code === 4001) { log('token rejected (' + ev.reason + '), set a new one from the menu'); return; }
      retryTimer = setTimeout(connect, RETRY_MS);
    };
  }

  function toFile (f) {
    const bin = atob(f.data);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    return new File([buf], f.name, { type: f.mime || 'application/octet-stream' });
  }

  // attach through the composer's hidden file input (a simulated drop is ignored by claude.ai)
  function attach (m) {
    const input = document.querySelector('input[type="file"]');
    if (!input) { send({ type: 'result', id: m.id, ok: false, error: 'no file input on this page' }); return; }
    try {
      const dt = new DataTransfer();
      for (const f of m.files) dt.items.add(toFile(f));
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      send({ type: 'result', id: m.id, ok: true });
      log('attached', m.files.map(f => f.name).join(', '));
    } catch (e) {
      send({ type: 'result', id: m.id, ok: false, error: String(e) });
    }
  }

  // keep the hub informed of title changes (single-page navigation) and focus
  new MutationObserver(() => {
    const t = chatTitle();
    if (t !== lastTitle) { lastTitle = t; send({ type: 'title', title: t }); }
  }).observe(document.head, { childList: true, subtree: true, characterData: true });
  window.addEventListener('focus', () => send({ type: 'focus' }));

  connect();
})();
