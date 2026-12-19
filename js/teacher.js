"use strict";
/* Trang giáo viên: mã QR, bảng xếp hạng, nhập mã kết quả của học sinh, xoá bảng. */
const studentUrl=()=>{try{return new URL('../',location.href).href;}catch(e){return '';}};   // trang học sinh (thư mục cha của giao-vien/)
function drawQR(){
  const box=$('#qr');box.replaceChildren();const url=$('#qrlink').value.trim();
  if(!url)return;
  if(window.QRCode){try{new QRCode(box,{text:url,width:220,height:220,correctLevel:QRCode.CorrectLevel.M});return;}catch(e){}}
  box.append(el('div','note','Không tạo được mã QR. Hãy chia sẻ đường dẫn bên trên cho học sinh.'));
}
/* Nút chọn bài cho bảng xếp hạng: lấy từ mọi bài đã nạp. */
function boardButtons(){
  const box=$('#tLessons');
  box.replaceChildren(...Object.keys(LESSONS).map(Number).sort((a,b)=>a-b).map(L=>{
    const b=el('button','lesson');b.style.margin='0';b.dataset.tl=L;b.setAttribute('aria-pressed',String(L===tLesson));
    b.append(el('b','','Bài '+L));
    b.onclick=()=>{tLesson=L;$$('[data-tl]').forEach(x=>x.setAttribute('aria-pressed',String(+x.dataset.tl===L)));refreshBoards();if(boardMode==='api')pollAPI(L).catch(()=>{});};
    return b;
  }));
}
function addCode(){
  const msg=$('#codeMsg');const p=$('#codein').value.trim().split('|');
  const L=parseInt(p[0],10),score=parseFloat(p[2]),secs=parseFloat(p[3]),ok=parseInt(p[4],10);
  const name=cleanName(p[1]);
  if(p.length<5||!LESSONS[L]||!name||!isFinite(score)||!isFinite(secs)){msg.textContent='Mã chưa đúng định dạng: bài|tên|điểm|giây|số câu đúng';return;}
  const loc=loadLocal();const id='m'+L+'|'+name+'|'+score+'|'+secs;
  if(loc.some(r=>r.id===id)){msg.textContent='Mã này đã được thêm.';return;}
  loc.push({id,lesson:L,name,score:Math.round(score),time:secs*1000,correct:ok||0});saveLocal(loc);
  $('#codein').value='';msg.textContent='Đã thêm '+name+' vào bảng bài '+L+'.';
  tLesson=L;$$('[data-tl]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.tl===tLesson)));refreshBoards();
}
/* Xoá bảng chung của bài đang xem (bấm hai lần). */
async function clearBoard(){
  const msg=$('#boardMsg'),b=$('#clearboard');
  if(!b.dataset.sure){b.dataset.sure='1';b.textContent='Bấm lần nữa để xoá bảng bài '+tLesson;setTimeout(()=>{b.removeAttribute('data-sure');b.textContent='Xoá bảng bài này';},4000);return;}
  b.removeAttribute('data-sure');b.textContent='Xoá bảng bài này';
  const r=await adminApi('POST',null,{action:'clearBoard',lesson:tLesson});
  if(r.ok){
    saveLocal(loadLocal().filter(x=>x.lesson!==tLesson));
    try{await pollAPI(tLesson);}catch(e){}
    msg.textContent='Đã xoá bảng bài '+tLesson+'.';refreshBoards();
  }else if(r.status!==401)msg.textContent=r.status===0?'Không kết nối được máy chủ.':'Không xoá được (mã '+r.status+').';
}
