"use strict";
/* Trang học sinh: gắn sự kiện cho giao diện và khởi động. Trang giáo viên dùng js/giaovien.js. */
$$('[data-l]').forEach(b=>b.onclick=()=>{S.lesson=+b.dataset.l;$$('[data-l]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));gateRender();});
$('#start').onclick=startQuiz;
$('#name').addEventListener('keydown',e=>{if(e.key==='Enter')startQuiz();});
$('#next').onclick=nextQ;
$('#clr').onclick=()=>{if(S.locked)return;S.picked=[];renderOrder();};
$('#chk').onclick=checkOrder;
$('#again').onclick=()=>{startQuiz();};
$('#home2').onclick=()=>{liveStop();show('home');};
$('#orderBtns').classList.add('hide');
/* Phòng thi trực tiếp */
$('#roomgo').onclick=()=>liveOpen($('#roomin').value);
$('#roomin').addEventListener('keydown',e=>{if(e.key==='Enter')liveOpen($('#roomin').value);});
$('#jGo').onclick=liveJoin;
$('#jName').addEventListener('keydown',e=>{if(e.key==='Enter')liveJoin();});
$('#jHome').onclick=()=>{
  const b=$('#jHome');
  /* Đã vào phòng: bấm hai lần mới rời, tránh chạm nhầm. Vào lại đúng phòng với cùng tên vẫn giữ điểm. */
  if(LV.on&&!b.dataset.sure){b.dataset.sure='1';b.textContent='Bấm lần nữa để rời phòng';setTimeout(()=>{if(b.dataset.sure){delete b.dataset.sure;b.textContent=LV.on?'Rời phòng':'Về trang đầu';}},4000);return;}
  delete b.dataset.sure;liveLeave();
};
$('#gateDlgX').onclick=()=>gateDialogClose(false);
$('#gateDlgGo').onclick=()=>gateDialogClose(true);
$('#gateDlg').addEventListener('click',e=>{if(e.target.id==='gateDlg')gateDialogClose(false);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#gateDlg').classList.contains('hide'))gateDialogClose(false);});
/* Khoá tự ôn: tải khi mở trang, rồi hỏi lại mỗi 15 giây khi đang ở trang đầu. */
gateRender();gateLoad();
setInterval(()=>{if(GATE.mode==='api'&&!document.hidden&&!$('#home').classList.contains('hide'))gateLoad();},15000);
initDB();
try{const rc=new URLSearchParams(location.search).get('room');if(rc)liveOpen(rc);}catch(e){}
