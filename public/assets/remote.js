// Motor antigo que se apresenta como novo (comum em TV e projetor): avisa o servidor por cookie e recarrega uma vez,
// já com tudo convertido (veja lib/compat). Este arquivo não pode usar sintaxe nova.
(function () {
  var velho = /(^|;\s*)compat=1/.test(document.cookie), entende = true;
  try { new Function("a?.b ?? c; a ||= 1; class A { #x = 1; static {} }"); } catch (e) { entende = false; }
  if (!entende && !velho) { document.cookie = "compat=1; path=/; max-age=31536000"; if (/compat=1/.test(document.cookie) && !window.MOTOR_ANTIGO) location.reload(); }
  else if (entende && velho) document.cookie = "compat=; path=/; max-age=0";
})();
// Marca a página quando ela é aberta por OUTRO PC da rede: botões que agiriam no PC do servidor
// (abrir pasta, finalizar processo, atualizar…) recebem a classe "local-only" e somem.
(function () {
  try {
    const x = new XMLHttpRequest();
    x.open("GET", "/api/whoami", false); // síncrono de propósito: evita os botões “piscarem”
    x.send();
    const me = JSON.parse(x.responseText);
    window.TOOLBOX_LOCAL = me.local;
    if (!me.local) document.documentElement.classList.add("remote");
  } catch { window.TOOLBOX_LOCAL = true; }
})();
