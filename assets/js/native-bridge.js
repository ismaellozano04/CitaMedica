(function (global) {
  global.GaleniaPlatform = Object.freeze({
    isNative: false,
    async shareFile() {
      throw new Error('El uso compartido nativo solo está disponible en la app instalada.');
    },
    async shareText() {
      throw new Error('El uso compartido nativo solo está disponible en la app instalada.');
    }
  });
})(window);
