/* ==========================================================
   BACEROTY · WhatsApp (Etapa 2)
   Construye el mensaje de cotización y el enlace wa.me.
   Nunca incluye precios.
   ========================================================== */
(() => {
  'use strict';

  const MAX_ITEMS = 30;
  const clean = (s, max) => String(s ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\*/g, '＊') // evita que el cliente rompa el formato en negrita de WhatsApp
    .trim()
    .slice(0, max);

  const digits = n => String(n ?? '').replace(/\D/g, '');
  const rollos = n => `${n} ${n === 1 ? 'rollo' : 'rollos'}`;

  /**
   * items: [{ nombre, composicion?, titulo?, variante?, tono, rib: '1x1'|'2x2'|'none'|null, rollos }]
   *   rib === null  -> la tela no ofrece Rib (no se menciona)
   *   rib === 'none'-> la tela ofrece Rib pero el cliente no lo pidió
   */
  function build({ saludo, items, cliente, notas }) {
    const lines = [clean(saludo || 'Hola Baceroty, quisiera cotizar los siguientes rollos de tela:', 200), ''];

    items.slice(0, MAX_ITEMS).forEach((it, i) => {
      lines.push(`${i + 1}. *${clean(it.nombre, 80)}*`);
      if (it.composicion) lines.push(`   • Composición: ${clean(it.composicion, 120)}`);
      if (it.titulo) lines.push(`   • Título: ${clean(it.titulo, 40)}`);
      if (it.variante) lines.push(`   • Variante: ${clean(it.variante, 60)}`);
      lines.push(`   • Tono: ${clean(it.tono, 60)}`);
      if (it.rib === '1x1' || it.rib === '2x2') lines.push(`   • Rib: Rib ${it.rib} al tono`);
      else if (it.rib === 'none') lines.push('   • Rib: No incluye');
      lines.push(`   • Cantidad: ${rollos(it.rollos)}`);
      lines.push('');
    });

    if (items.length > 1) {
      const total = items.reduce((a, it) => a + it.rollos, 0);
      lines.push(`Total: ${rollos(total)} en ${items.length} telas`, '');
    }

    const c = clean(cliente, 80);
    const n = clean(notas, 500);
    if (c) lines.push(`Cliente / Taller: ${c}`);
    if (n) lines.push(`Notas: ${n}`);
    if (c || n) lines.push('');

    lines.push('Quedo atento a su cotización. ¡Gracias!');
    return lines.join('\n');
  }

  const link = (numero, mensaje) => `https://wa.me/${digits(numero)}?text=${encodeURIComponent(mensaje)}`;

  window.BacerotyWA = { build, link, digits, MAX_ITEMS };
})();
