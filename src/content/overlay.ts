chrome.runtime.onMessage.addListener((msg: any) => {
  if (msg.type === 'SHOW_COUNTDOWN') {
    showCountdown();
  }
});

function showCountdown() {
  const div = document.createElement('div');
  div.id = 'trader-terminal-overlay';
  div.innerHTML = `
    <div class="tt-count-wrap">
      <div class="tt-label">EXECUTION IMMINENT</div>
      <div id="tt-timer">5</div>
    </div>
  `;
  document.body.appendChild(div);

  let left = 5;
  const intv = setInterval(() => {
    left--;
    const el = document.getElementById('tt-timer');
    if(el) {
      el.innerText = left.toString();
      if (left <= 3) el.style.color = '#ef4444';
    }
    
    if (left <= 0) {
      clearInterval(intv);
      div.remove();
    }
  }, 1000);
}