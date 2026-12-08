  const enlace = document.getElementById('start');

  // 1. Evitar que haga algo al darle clic normal
  enlace.addEventListener('click', function(event) {
    event.preventDefault(); 
  });

  // 2. Redirigir solo si se presiona Ctrl + Espacio mientras el enlace está enfocado
  enlace.addEventListener('keydown', function(event) {
    if (event.ctrlKey && event.code === 'Space') {
      event.preventDefault(); // Evita que la página haga scroll hacia abajo
      window.location.href = 'admin.html'; // Cambia esto por la ruta real de tu archivo
    }
  });