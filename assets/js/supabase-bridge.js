(function (modules) {
  modules.supabase = Object.freeze({
    client: null,
    configured: false,
    configurationError: 'Esta copia aún no incluye el cliente de Supabase. Ejecuta npm run build y abre www/index.html.'
  });
})(window.GaleniaModules || (window.GaleniaModules = {}));
