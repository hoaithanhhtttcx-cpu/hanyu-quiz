"use strict";
/* Gắn sự kiện cho giao diện và khởi động. */
$$('[data-l]').forEach(b=>b.onclick=()=>{S.lesson=+b.dataset.l;$$('[data-l]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));gateRender();});
$$('[data-tl]').forEach(b=>b.onclick=()=>{tLesson=+b.dataset.tl;$$('[data-tl]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));refreshBoards();if(boardMode==='api')pollAPI(tLesson).catch(()=>{});});
$('#start').onclick=startQuiz;
$('#name').addEventListener('keydown',e=>{if(e.key==='Enter')startQuiz();});
$('#next').onclick=nextQ;
$('#clr').onclick=()=>{if(S.locked)return;S.picked=[];renderOrder();};
$('#chk').onclick=checkOrder;
$('#again').onclick=()=>{startQuiz();};
$('#home2').onclick=()=>{liveStop();show('home');};
$('#toTeacher').onclick=()=>{try{$('#qrlink').value=location.href.split(/[?#]/)[0];}catch(e){}show('teacher');roomCardInit();gateTeacherRender();gateLoad();refreshBoards();drawQR();if(boardMode==='api')pollAPI(tLesson).catch(()=>{});};
$('#back').onclick=()=>show('home');
$('#mkqr').onclick=drawQR;
$('#addcode').onclick=addCode;
$('#clearboard').onclick=clearBoard;
$('#clearlocal').onclick=()=>{saveLocal([]);$('#codeMsg').textContent='Đã xoá kết quả lưu trên máy này.';refreshBoards();};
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
$('#mkroom').onclick=hostCreate;
$('#listrooms').onclick=roomList;
$('#gateDlgX').onclick=()=>gateDialogClose(false);
$('#gateDlgGo').onclick=()=>gateDialogClose(true);
$('#gateDlg').addEventListener('click',e=>{if(e.target.id==='gateDlg')gateDialogClose(false);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#gateDlg').classList.contains('hide'))gateDialogClose(false);});
$('#resumeroom').onclick=()=>{const s=lsGet(HOST_KEY);if(s)hostOpen(s.code,s.key);};
$('#hStart').onclick=()=>hostAct('start');
$('#hReveal').onclick=()=>hostAct('reveal');
$('#hNext').onclick=()=>hostAct('next');
$('#hEndBtn').onclick=()=>{const b=$('#hEndBtn');if(b.dataset.sure){delete b.dataset.sure;b.textContent='Kết thúc phòng';hostAct('end');}else{b.dataset.sure='1';b.textContent='Bấm lần nữa để kết thúc';setTimeout(()=>{delete b.dataset.sure;b.textContent='Kết thúc phòng';},4000);}};
$('#hBack').onclick=()=>{hostStop();show('teacher');roomCardInit();gateTeacherRender();gateLoad();refreshBoards();};
/* Ba ô mật khẩu giáo viên dùng chung một giá trị: nhập ở một ô là các ô kia cũng có. */
const PW=['#rtoken','#admintoken','#ptoken'];
PW.forEach(s=>$(s).addEventListener('input',e=>PW.forEach(o=>{if(o!==s)$(o).value=e.target.value;})));
/* Khoá tự ôn: tải khi mở trang, rồi hỏi lại mỗi 15 giây khi đang ở trang đầu hoặc chế độ giáo viên. */
gateRender();gateLoad();
setInterval(()=>{if(GATE.mode==='api'&&!document.hidden&&(!$('#home').classList.contains('hide')||!$('#teacher').classList.contains('hide')))gateLoad();},15000);
initDB().then(()=>{if(!$('#teacher').classList.contains('hide'))roomCardInit();});
try{const rc=new URLSearchParams(location.search).get('room');if(rc)liveOpen(rc);}catch(e){}
