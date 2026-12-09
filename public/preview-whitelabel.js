const root=document.documentElement;
const set=c=>{root.style.setProperty('--acc',c);document.querySelectorAll('.sw').forEach(s=>s.classList.toggle('on',s.dataset.c===c))};
document.querySelectorAll('.sw').forEach(s=>s.onclick=()=>set(s.dataset.c));
document.querySelector('#picker').oninput=e=>set(e.target.value);
