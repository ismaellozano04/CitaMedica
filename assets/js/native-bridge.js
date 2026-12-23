(function (global) {
  global.GaleniaPlatform = Object.freeze({
    isNative: false,
    async shareFile() {
      throw new Error('El uso compartido nativo solo está disponible en la app instalada.');
    },
    async shareText() {
      throw new Error('El uso compartido nativo solo está disponible en la app instalada.');
    },
    async requestCalendarPermissions() {
      throw new Error('La sincronización con el calendario solo está disponible en la app instalada.');
    },
    async listCalendars() {
      throw new Error('La sincronización con el calendario solo está disponible en la app instalada.');
    },
    async createCalendarEvent() {
      throw new Error('La sincronización con el calendario solo está disponible en la app instalada.');
    },
    async modifyCalendarEvent() {
      throw new Error('La sincronización con el calendario solo está disponible en la app instalada.');
    },
    async findCalendarEvents() {
      throw new Error('La sincronización con el calendario solo está disponible en la app instalada.');
    },
    async deleteCalendarEvent() {
      throw new Error('La sincronización con el calendario solo está disponible en la app instalada.');
    },
    async checkBiometry() {
      throw new Error('La autenticación biométrica solo está disponible en la app instalada.');
    },
    async authenticateBiometry() {
      throw new Error('La autenticación biométrica solo está disponible en la app instalada.');
    }
  });
})(window);
