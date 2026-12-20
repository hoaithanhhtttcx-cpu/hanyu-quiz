"use strict";
/* Địa chỉ của từng trang/màn hình và bộ nhớ trên máy, để tải lại trang vẫn ở đúng màn hình (xem README "Địa chỉ các trang").
   Ba trang học sinh: "/" cổng; "/p/1234" phòng thi (mở file thì "p/index.html?room=1234" hoặc "#1234");
   "/on-tap" ôn tập ở nhà, trong đó "#/bai/16" đang làm bài 16, "#/ket-qua" kết quả.
   Trang giáo viên: "#/phong/1234" đang điều khiển phòng.
   Mỗi mục lịch sử có history.state {s: tên màn, back: 1 nếu mục ngay trước là danh sách (cùng trang), g: 1 nếu là mục "chốt"
   của phòng thi, gate: 1 nếu mục ngay trước trang phòng là cổng (học sinh gõ mã ở cổng)}.
   Không đụng tới show(): show() được gọi liên tục (mỗi lần hỏi máy chủ), chỉ các thao tác của người dùng mới đổi địa chỉ.
   Mọi lệnh history/storage đều bọc try: mở file:// hoặc khung bị chặn storage thì trang vẫn chạy, chỉ không khôi phục. */
const SAVE_V=1,SAVE_TTL=3*3600*1000;   // phiên bản bản lưu; bản lưu cũ hơn 3 giờ thì bỏ
/* Đọc bản lưu; chuỗi hỏng (không phải JSON) thì xoá luôn. */
const ssGet=k=>{let s=null;try{s=window.sessionStorage;return JSON.parse(s.getItem(k)||'null');}catch(e){try{if(s)s.removeItem(k);}catch(e2){}return null;}};
const ssSet=(k,v)=>{try{const s=window.sessionStorage;if(v==null)s.removeItem(k);else s.setItem(k,JSON.stringify(v));}catch(e){}};
const lsGet=k=>{try{return JSON.parse(localStorage.getItem(k)||'null');}catch(e){return null;}};
const lsSet=(k,v)=>{try{if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,JSON.stringify(v));}catch(e){}};
/* Khoá bản lưu dùng chung giữa các trang (xem README "Lưu gì, ở đâu"). */
const LIVE_KEY='quiz_live_v1',DRAFT_KEY='quiz_self_v1',NAME_KEY='quiz_name_v1',FROM_KEY='quiz_from_v1',START_KEY='quiz_start_v1';
/* Tên dùng gần nhất (phòng thi hoặc ôn tập), để điền sẵn. */
const nameGet=()=>{const n=lsGet(NAME_KEY);return typeof n==='string'?cleanName(n):'';};
const nameSet=n=>{n=cleanName(n);if(n)lsSet(NAME_KEY,n);};
/* Bản lưu phòng thi, đã kiểm tra kiểu dữ liệu (hỏng thì coi như không có). */
function liveSaved(){
  const s=lsGet(LIVE_KEY);
  return s&&typeof s==='object'&&typeof s.code==='string'&&typeof s.name==='string'&&/^[A-Za-z0-9_-]{6,40}$/.test(String(s.pid))?s:null;
}
/* Bản lưu còn dùng được: đúng phiên bản, mốc thời gian trong 3 giờ (cho lệch đồng hồ 1 phút). */
const fresh=d=>!!d&&typeof d==='object'&&d.v===SAVE_V&&typeof d.at==='number'&&Date.now()-d.at<SAVE_TTL&&d.at-Date.now()<60000;
/* Hoán vị đáp án/mảnh ghép: lưu chỉ số gốc theo thứ tự đã xáo, khi nạp dựng lại từ LESSONS (không tin dữ liệu lưu). */
const permOf=qs=>qs.map(q=>(q.opts||q.tiles).map(x=>x.j));
/* idx (chế độ ôn câu sai): chỉ số gốc các câu đã chọn; không có thì cả bài. */
function applyPerm(L,perm,idx){
  const all=LESSONS[L]&&LESSONS[L].qs;
  if(idx!=null&&!(Array.isArray(idx)&&idx.length&&idx.every((x,k)=>Number.isInteger(x)&&all&&all[x]&&idx.indexOf(x)===k)))return null;
  const src=idx?idx.map(x=>all[x]):all;
  if(!src||!Array.isArray(perm)||perm.length!==src.length)return null;
  const out=[];
  for(let n=0;n<src.length;n++){
    const q=src[n],base=q.t==='mc'?q.o:q.w,p=perm[n];
    if(!Array.isArray(p)||p.length!==base.length||[...p].sort((a,b)=>a-b).some((x,i)=>x!==i))return null;
    out.push(q.t==='mc'?{...q,opts:p.map(j=>({t:q.o[j],ok:j===q.a,j}))}:{...q,tiles:p.map(j=>({t:q.w[j],j}))});
  }
  return out;
}
const RT={skip:0,skipAt:0};
/* Đổi địa chỉ: mặc định thêm mục lịch sử (pushState), {replace:true} thì thay mục hiện tại. */
function nav(url,o){
  o=o||{};
  try{history[o.replace?'replaceState':'pushState'](o.state||null,'',url);return true;}catch(e){return false;}
}
/* Lùi n mục do chính trang gây ra: popstate kế tiếp sẽ bị bỏ qua (màn hình đã được vẽ sẵn). */
function histGo(n){
  try{RT.skip=1;RT.skipAt=Date.now();history.go(n);return true;}catch(e){RT.skip=0;return false;}
}
/* Gọi đầu mỗi trình nghe popstate: true nếu popstate này do histGo gây ra. */
function popSkip(){const s=RT.skip&&Date.now()-RT.skipAt<3000;RT.skip=0;return s;}
const here=()=>location.pathname+location.search+location.hash;
/* Thư mục gốc của site (trang con có window.API_BASE='../'): http thì bỏ phần thư mục trang khỏi đường dẫn. */
function siteRoot(){
  const b=window.API_BASE||'';
  try{
    if(location.protocol==='file:')return new URL(b||'./',location.href).href;
    const m=(b?/^(.*\/)(?:p|on-tap|giao-vien)(?:\/.*)?$/:/^(.*\/)/).exec(location.pathname);
    return location.origin+(m?m[1]:'/');
  }catch(e){return b;}
}
/* Địa chỉ một trang: 'gate' cổng, 'room' phòng (arg = mã), 'ontap' ôn tập (arg = hash), 'teacher'. Mở file thì trỏ thẳng index.html. */
function pageUrl(name,arg){
  const r=siteRoot(),f=location.protocol==='file:';
  if(name==='room')return r+(f?'p/index.html?room='+encodeURIComponent(arg):'p/'+encodeURIComponent(arg));
  if(name==='ontap')return r+(f?'on-tap/index.html':'on-tap')+(arg||'');
  if(name==='teacher')return r+(f?'giao-vien/index.html':'giao-vien/');
  return r+(f?'index.html':'');
}
/* Sang trang khác (tài liệu khác). {replace:true}: thay mục lịch sử hiện tại. Test thay bằng window.GO_PAGE. */
function goPage(url,o){
  const rep=!!(o&&o.replace);
  try{if(window.GO_PAGE)window.GO_PAGE(url,rep);else location[rep?'replace':'assign'](url);}catch(e){}
}
const hstate=()=>{try{return history.state||{};}catch(e){return {};}};
/* room: mã phòng từ "/p/1234", "?room=1234" hoặc "#1234" (chuỗi thô, trang phòng tự kiểm định dạng). */
function route(){
  let room=null,h='',path='';
  try{room=new URLSearchParams(location.search).get('room');h=location.hash||'';path=location.pathname;}catch(e){}
  const pm=/\/p\/([^/]*)\/?$/.exec(path),hm=/^#(\d{4})$/.exec(h);
  if(room==null&&pm&&pm[1]!=='index.html'){try{room=decodeURIComponent(pm[1]);}catch(e){room=pm[1];}}
  if(room==null&&hm)room=hm[1];
  const b=/^#\/bai\/(\d+)$/.exec(h),p=/^#\/phong\/(\d{4})$/.exec(h);
  return {room:room?String(room).trim():null,lesson:b?+b[1]:null,result:h==='#/ket-qua',phong:p?p[1]:null};
}
