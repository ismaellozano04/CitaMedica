(function (modules) {
  async function saveBlob(blob, filename, title) {
    const nativePlatform = window.GaleniaPlatform;
    if (nativePlatform && nativePlatform.isNative) {
      await nativePlatform.shareFile({ blob, filename, title });
      return 'shared';
    }

    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    try {
      link.click();
      return 'downloaded';
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
  }

  async function shareText(text, title) {
    const nativePlatform = window.GaleniaPlatform;
    if (nativePlatform && nativePlatform.isNative) {
      await nativePlatform.shareText({ text, title });
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  }

  modules.platform = Object.freeze({ saveBlob, shareText });
})(window.GaleniaModules || (window.GaleniaModules = {}));
