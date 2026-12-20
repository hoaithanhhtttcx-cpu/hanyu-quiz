"use strict";
/* Địa chỉ của từng màn hình và bộ nhớ theo tab, để tải lại trang vẫn ở đúng màn hình (xem README "Tải lại trang và nút Back").
   Trang học sinh: "/" trang đầu, "#/bai/16" đang tự làm bài 16, "#/ket-qua" kết quả, "?room=1234" phòng thi.
   Trang giáo viên: "#/phong/1234" đang điều khiển phòng.
   Mỗi mục lịch sử có history.state {s: tên màn, back: 1 nếu mục ngay trước là trang đầu/danh sách, g: 1 nếu là mục "chốt" của phòng thi}.
   Không đụng tới show(): show() được gọi liên tục (mỗi lần hỏi máy chủ), chỉ các thao tác của người dùng mới đổi địa chỉ.
   Mọi lệnh history/storage đều bọc try: mở file:// hoặc khung bị chặn storage thì trang vẫn chạy, chỉ không khôi phục. */
const SAVE_V=1,SAVE_TTL=3*3600*1000;   // phiên bản bản lưu; bản lưu cũ hơn 3 giờ thì bỏ
/* Đọc bản lưu; chuỗi hỏng (không phải JSON) thì xoá luôn. */
const ssGet=k=>{let s=null;try{s=window.sessionStorage;return JSON.parse(s.getItem(k)||'null');}catch(e){try{if(s)s.removeItem(k);}catch(e2){}return null;}};
const ssSet=(k,v)=>{try{const s=window.sessionStorage;if(v==null)s.removeItem(k);else s.setItem(k,JSON.stringify(v));}catch(e){}};
/* Bản lưu còn dùng được: đúng phiên bản, mốc thời gian trong 3 giờ (cho lệch đồng hồ 1 phút). */
const fresh=d=>!!d&&typeof d==='object'&&d.v===SAVE_V&&typeof d.at==='number'&&Date.now()-d.at<SAVE_TTL&&d.at-Date.now()<60000;
/* Hoán vị đáp án/mảnh ghép: lưu chỉ số gốc theo thứ tự đã xáo, khi nạp dựng lại từ LESSONS (không tin dữ liệu lưu). */
const permOf=qs=>qs.map(q=>(q.opts||q.tiles).map(x=>x.j));
function applyPerm(L,perm){
  const src=LESSONS[L]&&LESSONS[L].qs;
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
const hstate=()=>{try{return history.state||{};}catch(e){return {};}};
function route(){
  let room=null,h='';
  try{room=new URLSearchParams(location.search).get('room');h=location.hash||'';}catch(e){}
  const b=/^#\/bai\/(\d+)$/.exec(h),p=/^#\/phong\/(\d{4})$/.exec(h);
  return {room:room?String(room).trim():null,lesson:b?+b[1]:null,result:h==='#/ket-qua',phong:p?p[1]:null};
}
