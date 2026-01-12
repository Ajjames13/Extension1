let n=null,e=null;chrome.runtime.onMessage.addListener(t=>{t.type==="SHOW_COUNTDOWN"&&d(),t.type==="HIDE_COUNTDOWN"&&l()});function d(){l(),e=document.createElement("div"),e.id="trader-terminal-overlay",e.innerHTML=`
    <div class="tt-count-wrap">
      <div class="tt-label">ARMING</div>
      <div id="tt-timer">5</div>
    </div>
  `,document.body.appendChild(e);let t=5;n=window.setInterval(()=>{t--;const i=document.getElementById("tt-timer");i&&(i.innerText=t.toString()),t<=0&&l()},1e3)}function l(){n!==null&&(clearInterval(n),n=null),e&&(e.remove(),e=null)}
