"use strict";
/* Nạp bài học giáo viên đã tải lên (api/lessons.js), đè lên bài cùng số trong js/data/lessonN.js; bài bị xoá thì ẩn.
   Trang chờ LESSONS_READY rồi mới khởi động. Không có máy chủ (mở file trên máy) hoặc lỗi mạng: dùng bài có sẵn trong mã nguồn.
   reloadLessons(true): lấy lại bản mới nhất, bỏ qua bộ nhớ đệm (trang giáo viên gọi sau khi xuất bản). */
const LESSONS_BUILTIN=JSON.parse(JSON.stringify(LESSONS));
async function reloadLessons(fresh){
  if(location.protocol==='file:')return false;
  try{
    const ctl=typeof AbortController==='function'?new AbortController():null,tm=setTimeout(()=>ctl&&ctl.abort(),fresh?8000:3000);
    const r=await fetch((window.API_BASE||'')+'api/lessons'+(fresh?'?t='+Date.now():''),{signal:ctl?ctl.signal:undefined,cache:fresh?'no-store':'default'});
    clearTimeout(tm);
    if(!r.ok)return false;
    const b=await r.json();if(!b||!b.ok)return false;
    for(const k of Object.keys(LESSONS))delete LESSONS[k];
    Object.assign(LESSONS,JSON.parse(JSON.stringify(LESSONS_BUILTIN)));
    for(const [k,L] of Object.entries(b.lessons||{}))if(L&&Array.isArray(L.qs)&&L.qs.length)LESSONS[k]=L;
    for(const k of b.deleted||[])delete LESSONS[k];
    return true;
  }catch(e){return false;}
}
window.LESSONS_READY=reloadLessons(false);
