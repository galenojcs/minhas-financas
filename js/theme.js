// Aplica o tema escolhido em Ajustes antes de desenhar a tela (evita piscar).
// Fica num arquivo (e não dentro do index.html) porque a política de
// segurança do app (CSP) não deixa rodar scripts escritos dentro da página.
(function () {
  var t = localStorage.getItem('financas-theme');
  if (t === 'light' || t === 'dark') {
    document.documentElement.dataset.theme = t;
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) {
      m.setAttribute('content', t === 'dark' ? '#14213d' : '#1f3a8a');
    });
  }
})();
