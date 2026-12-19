"use strict";
/* Lưu kết quả trên máy người chơi (localStorage). Nếu trình duyệt chặn localStorage thì giữ tạm trong bộ nhớ của trang. */
const LKEY='quiz_local_v1';
let MEM=[];
const loadLocal=()=>{try{const v=JSON.parse(localStorage.getItem(LKEY)||'null');if(Array.isArray(v)){MEM=v;return v;}}catch(e){}return MEM;};
const saveLocal=a=>{MEM=a.slice(-300);try{localStorage.setItem(LKEY,JSON.stringify(MEM));}catch(e){}};
