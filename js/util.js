"use strict";
/* Tiện ích: chọn phần tử, tạo phần tử, xáo trộn, định dạng thời gian, chuyển màn hình. */
const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;};
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
const fmt=ms=>{const s=ms/1000;return s<60?s.toFixed(1)+'s':Math.floor(s/60)+'m'+String(Math.round(s%60)).padStart(2,'0')+'s';};
const show=id=>{['home','quiz','result','teacher','join','host'].forEach(x=>$('#'+x).classList.toggle('hide',x!==id));document.body.classList.toggle('wide',id==='host');window.scrollTo(0,0);};
const cleanName=s=>String(s||'').replace(/[|<>]/g,'').trim().slice(0,20);
