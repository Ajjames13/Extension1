let countdownInterval: number | null = null;
let overlayEl: HTMLDivElement | null = null;

chrome.runtime.onMessage.addListener((msg: any) => {
  if (msg.type === 'SHOW_COUNTDOWN') {
    showCountdown();
  }
  if (msg.type === 'HIDE_COUNTDOWN') {
    clearCountdown();
  }
});

function showCountdown() {
  clearCountdown();

  overlayEl = document.createElement('div');
  overlayEl.id = 'trader-terminal-overlay';
  overlayEl.innerHTML = `
    <div class="tt-count-wrap">
      <div class="tt-label">ARMING</div>
      <div id="tt-timer">5</div>
    </div>
  `;
  document.body.appendChild(overlayEl);

  let left = 5;
  countdownInterval = window.setInterval(() => {
    left--;
    const el = document.getElementById('tt-timer');
    if(el) {
      el.innerText = left.toString();
    }
    
    if (left <= 0) {
      clearCountdown();
    }
  }, 1000);
}

function clearCountdown() {
  if (countdownInterval !== null) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
  if (overlayEl) {
    overlayEl.remove();
    overlayEl = null;
  }
}
