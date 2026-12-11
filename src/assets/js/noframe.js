// GitHub Pages no permite enviar cabeceras: las páginas con sesión se niegan a abrir dentro de un marco ajeno.
if (window.top !== window.self) {
  document.documentElement.textContent = '';
  throw new Error('Página abierta dentro de un marco');
}
