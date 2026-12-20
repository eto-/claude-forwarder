// ==UserScript==
// @name         claude-forwarder feasibility test
// @namespace    https://github.com/eto-/claude-forwarder
// @version      0.1
// @description  Checks whether claude.ai allows a WebSocket from the page and whether files can be attached by a simulated drop
// @match        https://claude.ai/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const ECHO_URL = 'wss://ws.postman-echo.com/raw';

  // ---- small status panel ----
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;bottom:8px;right:8px;z-index:99999;background:#222;color:#eee;' +
    'font:12px monospace;padding:6px;border-radius:4px;max-width:420px;opacity:0.9';
  const log = (msg) => {
    const line = document.createElement('div');
    line.textContent = msg;
    panel.appendChild(line);
    console.log('[cf-test]', msg);
  };
  const button = (label, fn) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'margin:2px;font:12px monospace';
    b.onclick = fn;
    panel.appendChild(b);
  };
  document.body.appendChild(panel);

  // ---- test 1: WebSocket from page context ----
  function testWebSocket () {
    let ws;
    try {
      ws = new WebSocket(ECHO_URL);
    } catch (e) {
      log('ws: constructor failed: ' + e);
      return;
    }
    ws.onopen = () => { log('ws: open'); ws.send('ping'); };
    ws.onmessage = (ev) => { log('ws: echo "' + ev.data + '" -> OK'); ws.close(); };
    ws.onerror = () => log('ws: error (CSP block? check console)');
    ws.onclose = (ev) => log('ws: closed code=' + ev.code);
  }

  // ---- minimal stored zip writer ----
  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  const crc32 = (buf) => {
    let c = 0xFFFFFFFF;
    for (const b of buf) c = crcTable[(c ^ b) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  };
  function makeZip (entries) {   // entries: [{name, data: Uint8Array}]
    const enc = new TextEncoder();
    const parts = [], central = [];
    let offset = 0;
    for (const e of entries) {
      const name = enc.encode(e.name), crc = crc32(e.data), size = e.data.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true);
      lh.setUint16(26, name.length, true);
      parts.push(new Uint8Array(lh.buffer), name, e.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + size;
    }
    const cdSize = central.reduce((s, p) => s + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
  }

  function testFiles () {
    const enc = new TextEncoder();
    const txt = new File(['cf-test: hello from the userscript\nline 2\n'], 'cf-test.txt', { type: 'text/plain' });
    const zip = new File([makeZip([
      { name: 'a.txt', data: enc.encode('file a\n') },
      { name: 'b.txt', data: enc.encode('file b\n') }
    ])], 'cf-test.zip', { type: 'application/zip' });
    return [txt, zip];
  }

  // ---- test 2a: simulated drop on the composer ----
  function testDrop () {
    const target = document.querySelector('div[contenteditable="true"]');
    if (!target) { log('drop: composer not found'); return; }
    const dt = new DataTransfer();
    for (const f of testFiles()) dt.items.add(f);
    for (const type of ['dragenter', 'dragover', 'drop'])
      target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    log('drop: dispatched on composer, check attachments');
  }

  // ---- test 2b: hidden file input ----
  function testInput () {
    const input = document.querySelector('input[type="file"]');
    if (!input) { log('input: file input not found'); return; }
    const dt = new DataTransfer();
    for (const f of testFiles()) dt.items.add(f);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    log('input: change dispatched, check attachments');
  }

  log('cf-test loaded');
  button('ws test', testWebSocket);
  button('drop test', testDrop);
  button('input test', testInput);
})();
