"use strict";
/* Nút chuyển giao diện: Tự động (theo cài đặt máy) → Sáng → Tối. Lựa chọn nhớ trong localStorage.
   Nạp trong <head> (trước khi vẽ trang) để không bị nháy màu khi mở. Không có localStorage thì vẫn đổi được, chỉ không nhớ. */
(function(){
  const KEY='quiz_theme_v1',ORDER=['auto','light','dark'];
  const NAME={auto:'Tự động',light:'Sáng',dark:'Tối'},ICON={auto:'◐',light:'☀',dark:'☾'};
  let mode='auto';
  try{const v=localStorage.getItem(KEY);if(v==='light'||v==='dark')mode=v;}catch(e){}
  const apply=()=>{const r=document.documentElement;if(mode==='auto')delete r.dataset.theme;else r.dataset.theme=mode;};
  apply();
  function init(){
    if(document.querySelector('.themeBtn'))return;
    const b=document.createElement('button'),lab=document.createElement('small');
    b.type='button';b.className='themeBtn';
    const draw=()=>{b.textContent=ICON[mode];b.append(lab);lab.textContent=NAME[mode];
      b.setAttribute('aria-label','Giao diện: '+NAME[mode]+'. Bấm để đổi');b.title='Giao diện: '+NAME[mode];};
    let t=0;
    b.onclick=()=>{
      mode=ORDER[(ORDER.indexOf(mode)+1)%ORDER.length];apply();draw();
      try{if(mode==='auto')localStorage.removeItem(KEY);else localStorage.setItem(KEY,mode);}catch(e){}
      lab.hidden=false;clearTimeout(t);t=setTimeout(()=>{lab.hidden=true;},1800);
    };
    draw();lab.hidden=true;document.body.append(b);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
