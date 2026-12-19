"use strict";
/* Chế độ giáo viên: mã QR, bảng xếp hạng, nhập mã kết quả của học sinh. */
function drawQR(){
  const box=$('#qr');box.replaceChildren();const url=$('#qrlink').value.trim();
  if(!url)return;
  if(window.QRCode){try{new QRCode(box,{text:url,width:220,height:220,correctLevel:QRCode.CorrectLevel.M});return;}catch(e){}}
  box.append(el('div','note','Không tạo được mã QR. Hãy chia sẻ đường dẫn bên trên cho học sinh.'));
}
function addCode(){
  const msg=$('#codeMsg');const p=$('#codein').value.trim().split('|');
  const L=parseInt(p[0],10),score=parseFloat(p[2]),secs=parseFloat(p[3]),ok=parseInt(p[4],10);
  const name=cleanName(p[1]);
  if(p.length<5||![16,17].includes(L)||!name||!isFinite(score)||!isFinite(secs)){msg.textContent='Mã chưa đúng định dạng: bài|tên|điểm|giây|số câu đúng';return;}
  const loc=loadLocal();const id='m'+L+'|'+name+'|'+score+'|'+secs;
  if(loc.some(r=>r.id===id)){msg.textContent='Mã này đã được thêm.';return;}
  loc.push({id,lesson:L,name,score:Math.round(score),time:secs*1000,correct:ok||0});saveLocal(loc);
  $('#codein').value='';msg.textContent='Đã thêm '+name+' vào bảng bài '+L+'.';
  tLesson=L;$$('[data-tl]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.tl===tLesson)));refreshBoards();
}
async function clearBoard(){
  const msg=$('#boardMsg'),token=$('#admintoken').value.trim();
  if(!token){msg.textContent='Nhập mật khẩu giáo viên trước.';return;}
  try{
    const r=await fetch('api/leaderboard?lesson='+tLesson,{method:'DELETE',headers:{'x-admin-token':token}});
    if(r.ok){
      saveLocal(loadLocal().filter(x=>x.lesson!==tLesson));
      try{await pollAPI(tLesson);}catch(e){}
      msg.textContent='Đã xoá bảng bài '+tLesson+'.';refreshBoards();
    }else msg.textContent=r.status===401?'Mật khẩu chưa đúng.':(r.status===403?'Máy chủ chưa đặt ADMIN_TOKEN.':'Không xoá được (mã '+r.status+').');
  }catch(e){msg.textContent='Không kết nối được máy chủ.';}
}
