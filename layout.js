(() => {
  'use strict';
  function measure(width, viewportHeight, safeTop = 0, safeBottom = 0) {
    const mobile = width <= 500, scale = mobile ? width / 375 : Math.min(1, width / 375);
    const height = mobile ? viewportHeight / scale : Math.min(812, viewportHeight / scale);
    const top = 18 + safeTop / scale, bottom = 16 + safeBottom / scale;
    const footerY = height - bottom - 48, infoY = footerY - 64;
    const mainTop = top + 56, mainHeight = Math.max(60, infoY - 12 - mainTop);
    const cardHeight = Math.min(324 * 403 / 256, mainHeight), cardWidth = cardHeight * 256 / 403;
    const packHeight = Math.min(324 * 345 / 236, mainHeight), packWidth = packHeight * 236 / 345;
    const cardY = mainTop + (mainHeight - cardHeight) / 2, packY = mainTop + (mainHeight - packHeight) / 2;
    return { scale, height, top, bottom, footerY, infoY, cardWidth, cardHeight, cardY, cardX: (375 - cardWidth) / 2,
      packWidth, packHeight, packY, packX: (375 - packWidth) / 2, packScale: packWidth / 236, mouthY: packY + 52 * packWidth / 236 };
  }
  globalThis.TangLayout = { measure };
})();
