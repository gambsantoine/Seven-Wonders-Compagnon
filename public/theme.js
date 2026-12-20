'use strict';
/* Thème clair / sombre : suit le système par défaut, le choix de l'utilisateur est mémorisé.
   Chargé dans <head> pour éviter le flash de mauvais thème. */
(function () {
  var K = 'sw-theme', root = document.documentElement, mq = window.matchMedia('(prefers-color-scheme: dark)');
  var COLORS = { light: '#e9edf1', dark: '#0f1520' };
  function saved() { try { var t = localStorage.getItem(K); return t === 'light' || t === 'dark' ? t : null; } catch (e) { return null; } }
  function current() { return saved() || (mq.matches ? 'dark' : 'light'); }
  function apply(t) {
    root.setAttribute('data-theme', t);
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) metas[i].setAttribute('content', COLORS[t]);
    var b = document.getElementById('theme-btn');
    if (b) b.setAttribute('aria-label', t === 'dark' ? 'Passer en thème clair' : 'Passer en thème sombre');
  }
  apply(current());
  var onSys = function () { if (!saved()) apply(current()); };
  if (mq.addEventListener) mq.addEventListener('change', onSys); else if (mq.addListener) mq.addListener(onSys);
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('theme-btn');
    if (!b) return;
    b.hidden = false; apply(current());
    b.addEventListener('click', function () {
      var t = current() === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(K, t); } catch (e) {}
      apply(t);
    });
  });
})();
