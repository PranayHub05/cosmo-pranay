// Browsers slow a hidden page's own timers down to once a minute. A worker's keep going.
setInterval(() => postMessage(0), 250)
