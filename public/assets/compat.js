// Igual ao compat.js do Servidor Casa (MiniProjects/servidor-casa/painel/static/compat.js), só com a linha abaixo a mais.
window.SO_SINTAXE = true;
/* Navegadores antigos: TV, projetor e tablet Android usam o motor (WebView) que veio de fábrica, mesmo em navegadores
   "atualizados". Este arquivo completa o que falta nele, do Chromium 66 em diante. Escrito em JavaScript antigo de
   propósito. O mesmo texto está em painel/static, apps/cinema/public e no começo das páginas do Booru e do e621.
   No resto das páginas: nada de ?. ?? ||= nem outra sintaxe mais nova que ES2019 (um erro de sintaxe derruba tudo). */
(function () {
  'use strict';
  var antigo = !Element.prototype.replaceChildren;
  window.MOTOR_ANTIGO = antigo;
  if (antigo) document.documentElement.className += ' antigo';

  function falta(alvo, nome, f) { if (alvo && !alvo[nome]) Object.defineProperty(alvo, nome, { value: f, writable: true, configurable: true }); }
  function trocarFilhos() { while (this.firstChild) this.removeChild(this.firstChild); this.append.apply(this, arguments); }
  falta(Element.prototype, 'replaceChildren', trocarFilhos);
  falta(DocumentFragment.prototype, 'replaceChildren', trocarFilhos);
  function achatar(lista, n, sai) {
    for (var i = 0; i < lista.length; i++) if (Array.isArray(lista[i]) && n > 0) achatar(lista[i], n - 1, sai); else if (i in lista) sai.push(lista[i]);
    return sai;
  }
  falta(Array.prototype, 'flat', function (n) { return achatar(this, n === undefined ? 1 : n, []); });
  falta(Array.prototype, 'flatMap', function (f, eu) { return achatar(this.map(f, eu), 1, []); });
  function em(i) { i = Math.trunc(i) || 0; return this[i < 0 ? this.length + i : i]; }
  falta(Array.prototype, 'at', em); falta(String.prototype, 'at', em); falta(Object.getPrototypeOf(Uint8Array.prototype), 'at', em);
  falta(Object, 'fromEntries', function (pares) { var o = {}; Array.from(pares).forEach(function (p) { o[p[0]] = p[1]; }); return o; });
  falta(Object, 'hasOwn', function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });
  falta(Promise, 'allSettled', function (lista) {
    return Promise.all(Array.from(lista).map(function (p) {
      return Promise.resolve(p).then(function (v) { return { status: 'fulfilled', value: v }; }, function (e) { return { status: 'rejected', reason: e }; });
    }));
  });
  falta(String.prototype, 'replaceAll', function (de, para) {
    if (de instanceof RegExp) return this.replace(de, para);
    return this.replace(new RegExp(String(de).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), para);
  });
  falta(String.prototype, 'matchAll', function (re) {
    var r = new RegExp(re.source, re.flags), sai = [], m;
    while ((m = r.exec(this))) { sai.push(m); if (m[0] === '') r.lastIndex++; }
    return sai[Symbol.iterator]();
  });
  falta(Blob.prototype, 'arrayBuffer', function () { return new Response(this).arrayBuffer(); });
  falta(Blob.prototype, 'text', function () { return new Response(this).text(); });
  falta(window, 'globalThis', window);
  function copiar(v, vistos) {
    if (v === null || typeof v !== 'object') return v;
    if (vistos.has(v)) return vistos.get(v);
    var c;
    if (v instanceof Date) return new Date(v.getTime());
    if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return v.slice(0);
    if (v instanceof Map) { c = new Map(); vistos.set(v, c); v.forEach(function (x, k) { c.set(copiar(k, vistos), copiar(x, vistos)); }); return c; }
    if (v instanceof Set) { c = new Set(); vistos.set(v, c); v.forEach(function (x) { c.add(copiar(x, vistos)); }); return c; }
    c = Array.isArray(v) ? new Array(v.length) : {}; vistos.set(v, c);
    Object.keys(v).forEach(function (k) { c[k] = copiar(v[k], vistos); }); return c;
  }
  falta(window, 'structuredClone', function (v) { return copiar(v, new Map()); });
  falta(Array.prototype, 'findLastIndex', function (f, eu) { for (var i = this.length - 1; i >= 0; i--) if (f.call(eu, this[i], i, this)) return i; return -1; });
  falta(Array.prototype, 'findLast', function (f, eu) { var i = this.findLastIndex(f, eu); return i < 0 ? undefined : this[i]; });
  falta(window, 'queueMicrotask', function (f) { Promise.resolve().then(f); });

  // até o Chromium 71 o fetch não mandava o cookie de quem entrou com a senha
  if (window.fetch && new Request('/').credentials === 'omit') {
    var pedir = window.fetch;
    window.fetch = function (alvo, op) { return pedir.call(window, alvo, Object.assign({ credentials: 'same-origin' }, op)); };
  }

  /* "gap" em caixas flex só existe do Chromium 84 em diante: vira margem entre os filhos. As regras novas entram antes
     das outras, então qualquer margem que a página já define continua valendo. */
  function flexTemGap() {
    var d = document.createElement('div'); d.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
    d.appendChild(document.createElement('div')); d.appendChild(document.createElement('div'));
    document.body.appendChild(d); var ok = d.scrollHeight === 1; document.body.removeChild(d); return ok;
  }
  function trocarGap() {
    var grade = {}, coluna = {}, achados = [], css = '';
    function ler(regras, media) {
      for (var i = 0; i < regras.length; i++) {
        var r = regras[i], s = r.style;
        if (r.media && r.cssRules) { ler(r.cssRules, r.media.mediaText); continue; }
        if (!r.selectorText || !s) continue;
        r.selectorText.split(/\s*,\s*/).forEach(function (sel) {
          if (/grid/.test(s.display)) grade[sel] = 1;
          if (s.flexDirection) coluna[sel] = /column/.test(s.flexDirection);
          var x = s.columnGap, y = s.rowGap;
          if ((x && x !== 'normal') || (y && y !== 'normal')) achados.push([sel, x, y, media]);
        });
      }
    }
    for (var i = 0; i < document.styleSheets.length; i++) { try { ler(document.styleSheets[i].cssRules, ''); } catch (e) { /* de outro site */ } }
    achados.forEach(function (a) {
      if (grade[a[0]] || /::/.test(a[0])) return;
      var regra = a[0] + '>*+*{' + (coluna[a[0]] ? 'margin-top:' + a[2] : 'margin-left:' + a[1]) + '}';
      css += a[3] ? '@media ' + a[3] + '{' + regra + '}' : regra;
    });
    var el = document.createElement('style'); el.textContent = css; document.head.insertBefore(el, document.head.firstChild);
  }

  /* Se a página não ligar, mostra por quê (em vez de uma tela vazia). Quem liga avisa com window.PAGINA_LIGOU = true. */
  var erro = '';
  function anotar(e) { if (!erro) erro = e.message || String((e.reason && e.reason.message) || e.reason || ''); }
  window.addEventListener('error', anotar); window.addEventListener('unhandledrejection', anotar);
  function conferir() {
    if (!erro || window.PAGINA_LIGOU || (window.SO_SINTAXE && !/SyntaxError/.test(erro))) return;   // SO_SINTAXE: páginas da Toolbox, que não avisam
    var v = /(Chrom(?:e|ium)|Firefox|Version)\/[\d.]+/.exec(navigator.userAgent), a = /Android [\d.]+/.exec(navigator.userAgent), d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:16px;right:16px;top:16px;z-index:999999;padding:14px 16px;background:#fff;color:#000;border:2px solid #a00;font:16px/1.4 sans-serif';
    d.textContent = 'Este navegador não conseguiu abrir a página. Motor: ' + (v ? v[0] : navigator.userAgent) + (a ? ', ' + a[0] : '') + '. Erro: ' + erro;
    document.body.appendChild(d);
  }
  document.addEventListener('DOMContentLoaded', function () { if (antigo && !flexTemGap()) trocarGap(); });
  window.addEventListener('load', function () { setTimeout(conferir, 2500); });
})();
