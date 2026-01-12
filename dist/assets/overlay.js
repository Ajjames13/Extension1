chrome.runtime.onMessage.addListener(e=>{e.type==="SHOW_COUNTDOWN"&&d()});function d(){const e=document.createElement("div");e.id="trader-terminal-overlay",e.innerHTML=`
    <div class="tt-count-wrap">
      <div class="tt-label">EXECUTION IMMINENT</div>
      <div id="tt-timer">5</div>
    </div>
  `,document.body.appendChild(e);let t=5;const i=setInterval(()=>{t--;const n=document.getElementById("tt-timer");n&&(n.innerText=t.toString(),t<=3&&(n.style.color="#ef4444")),t<=0&&(clearInterval(i),e.remove())},1e3)}
