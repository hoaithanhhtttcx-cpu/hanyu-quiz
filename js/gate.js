"use strict";
/* Cổng (/): hai thẻ "Vào lớp" (gõ mã 4 số, đủ 4 số thì tự sang /p/1234) và "Ôn tập ở nhà" (/on-tap).
   Địa chỉ cũ vẫn chạy (QR đã in, link đã gửi): "/?room=1234" → "/p/1234"; "/#/bai/16", "/#/ket-qua" → "/on-tap#…"
   (thay mục lịch sử, Back không quay lại địa chỉ cũ). Không hỏi tên ở cổng. */
const GT={going:false};
/* Địa chỉ cũ: chuyển ngay, trước khi vẽ gì. */
function gateLegacy(){
  const r=route();
  if(r.room!=null){goPage(pageUrl('room',r.room),{replace:true});return true;}
  if(PRACTICE_ON&&(r.lesson||r.result)){goPage(pageUrl('ontap',location.hash),{replace:true});return true;}
  return false;
}
/* Ô mã: chỉ giữ chữ số (đổi cả số toàn chiều rộng ０-９), tối đa 4; đủ 4 số thì vào phòng. */
function codeInput(){
  const i=$('#code'),v=i.value.replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0)).replace(/\D/g,'').slice(0,4);
  if(i.value!==v)i.value=v;
  $('#codeMsg').textContent='';
  if(v.length===4)codeGo();
}
function codeGo(){
  const i=$('#code'),c=i.value;
  if(!/^\d{4}$/.test(c)){$('#codeMsg').textContent='Mã phòng gồm 4 chữ số.';i.focus();return;}
  toRoom(c);
}
/* Sang phòng; FROM_KEY cho trang phòng biết mục trước là cổng (Rời phòng thì lùi về đây). Chỉ chuyển một lần. */
function toRoom(c){
  if(GT.going)return;GT.going=true;
  ssSet(FROM_KEY,{v:SAVE_V,at:Date.now()});
  goPage(pageUrl('room',c));
}
/* Phòng đã vào gần đây (còn mới, chưa rời, chưa kết thúc) và bài làm dở trong tab. */
function gateRender(){
  const s=liveSaved(),ok=!!s&&/^\d{4}$/.test(s.code)&&!!s.pid&&!s.left&&!s.ended&&fresh(s),b=$('#back2room');
  b.classList.toggle('hide',!ok);if(ok){b.textContent='Quay lại phòng '+s.code;b.dataset.code=s.code;}
  const d=ssGet(DRAFT_KEY),n=$('#draftNote');
  const has=fresh(d)&&Number.isInteger(d.lesson)&&Array.isArray(d.perm)&&Number.isInteger(d.i)&&d.i>=0&&d.i<d.perm.length;
  n.classList.toggle('hide',!has);
  if(has)n.textContent=(d.mode==='wrong'?'Đang ôn câu sai bài ':'Đang làm dở bài ')+d.lesson+', câu '+(d.i+1)+'/'+d.perm.length;
}

if(!gateLegacy()){
  const i=$('#code');
  i.addEventListener('input',e=>{if(!e.isComposing)codeInput();});
  i.addEventListener('compositionend',codeInput);
  i.addEventListener('paste',e=>{   // dán chuỗi lẫn chữ: lấy 4 chữ số đầu (maxlength sẽ cắt trước khi lọc)
    const t=e.clipboardData&&e.clipboardData.getData('text');if(t==null)return;
    e.preventDefault();i.value=t;codeInput();
  });
  i.addEventListener('keydown',e=>{if(e.key==='Enter')codeGo();});
  $('#codeGo').onclick=codeGo;
  $('#back2room').onclick=()=>toRoom($('#back2room').dataset.code);
  $('#toPractice').href=pageUrl('ontap');
  if(!PRACTICE_ON)$('#toPractice').hidden=true;   // ôn tập đang tắt (js/config.js)
  /* Trang được trả lại từ bộ nhớ đệm (Back từ phòng): đứng yên ở cổng, không tự chuyển dù ô còn đủ 4 số. */
  window.addEventListener('pageshow',e=>{if(e.persisted){GT.going=false;gateRender();}});
  const ma=location.hash==='#ma';   // từ popup "Nhập mã phòng" ở trang ôn tập
  nav(location.pathname+location.search,{replace:true,state:{s:'gate'}});
  gateRender();
  if(ma)i.focus();
}
