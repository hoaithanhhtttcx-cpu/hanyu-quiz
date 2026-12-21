"use strict";
/* Công tắc tính năng "Ôn tập ở nhà". TẮT (false): ẩn khỏi trang đầu, trang phòng thi và trang giáo viên; /on-tap chuyển về trang đầu.
   Muốn bật lại: đổi false thành true. (Đặt ở đây vì file này nạp đầu tiên ở cả 4 trang. Các bài kiểm tra tự động bật bằng window.PRACTICE_ON=true trước khi nạp trang.) */
const PRACTICE_ON=typeof window!=='undefined'&&window.PRACTICE_ON!==undefined?!!window.PRACTICE_ON:false;
/* Nút chuyển giao diện: Tự động (theo cài đặt máy) → Sáng → Tối. Lựa chọn nhớ trong localStorage.
   Nạp trong <head> (trước khi vẽ trang) để không bị nháy màu khi mở. Không có localStorage thì vẫn đổi được, chỉ không nhớ. */
(function(){
  const KEY='quiz_theme_v1',ORDER=['auto','light','dark'];
  const NAME={auto:'Tự động',light:'Sáng',dark:'Tối'};
  /* Biểu tượng vẽ bằng SVG (không phụ thuộc phông): nửa tròn = tự động, mặt trời = sáng, trăng = tối. */
  const SVG='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">';
  const ICON={auto:SVG+'<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>',
    light:SVG+'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    dark:SVG+'<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>'};
  let mode='auto';
  try{const v=localStorage.getItem(KEY);if(v==='light'||v==='dark')mode=v;}catch(e){}
  const apply=()=>{const r=document.documentElement;if(mode==='auto')delete r.dataset.theme;else r.dataset.theme=mode;};
  apply();
  function init(){
    if(document.querySelector('.themeBtn'))return;
    const b=document.createElement('button'),lab=document.createElement('small');
    b.type='button';b.className='themeBtn';
    const draw=()=>{b.innerHTML=ICON[mode];b.append(lab);   // ICON là hằng trong file, không phải dữ liệu ngoài
     lab.textContent=NAME[mode];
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
