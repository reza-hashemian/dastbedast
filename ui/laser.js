// The red dot of the remote's laser pointer. The phone sends where the dot is, in
// ten-thousandths of the screen; older phones and the browser page send movements. It starts in the middle each time.
(function () {
  'use strict';
  var dot = document.getElementById('dot'), x = innerWidth / 2, y = innerHeight / 2;
  window.__TAURI__.event.listen('laser', function (e) {
    var p = e.payload;
    if (!p.on) { x = innerWidth / 2; y = innerHeight / 2; }
    else if (p.at) { x = innerWidth * p.at[0] / 10000; y = innerHeight * p.at[1] / 10000; }
    else {
      x = Math.max(0, Math.min(innerWidth, x + p.x));
      y = Math.max(0, Math.min(innerHeight, y + p.y));
    }
    dot.style.left = x + 'px';
    dot.style.top = y + 'px';
  });
})();
