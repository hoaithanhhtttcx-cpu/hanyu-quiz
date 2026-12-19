"use strict";
/* Gắn sự kiện cho giao diện và khởi động. */
$$('[data-l]').forEach(b=>b.onclick=()=>{S.lesson=+b.dataset.l;$$('[data-l]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));});
$$('[data-tl]').forEach(b=>b.onclick=()=>{tLesson=+b.dataset.tl;$$('[data-tl]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));refreshBoards();if(boardMode==='api')pollAPI(tLesson).catch(()=>{});});
$('#start').onclick=startQuiz;
$('#name').addEventListener('keydown',e=>{if(e.key==='Enter')startQuiz();});
$('#next').onclick=nextQ;
$('#clr').onclick=()=>{if(S.locked)return;S.picked=[];renderOrder();};
$('#chk').onclick=checkOrder;
$('#again').onclick=()=>{startQuiz();};
$('#home2').onclick=()=>{liveStop();show('home');};
$('#toTeacher').onclick=()=>{try{$('#qrlink').value=location.href.split(/[?#]/)[0];}catch(e){}show('teacher');roomCardInit();refreshBoards();drawQR();if(boardMode==='api')pollAPI(tLesson).catch(()=>{});};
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
$('#jHome').onclick=()=>{liveStop();lsSet(LIVE_KEY,null);show('home');};
$('#mkroom').onclick=hostCreate;
$('#resumeroom').onclick=()=>{const s=lsGet(HOST_KEY);if(s)hostOpen(s.code,s.key);};
$('#hStart').onclick=()=>hostAct('start');
$('#hReveal').onclick=()=>hostAct('reveal');
$('#hNext').onclick=()=>hostAct('next');
$('#hEndBtn').onclick=()=>{const b=$('#hEndBtn');if(b.dataset.sure){delete b.dataset.sure;b.textContent='Kết thúc phòng';hostAct('end');}else{b.dataset.sure='1';b.textContent='Bấm lần nữa để kết thúc';setTimeout(()=>{delete b.dataset.sure;b.textContent='Kết thúc phòng';},4000);}};
$('#hBack').onclick=()=>{hostStop();show('teacher');roomCardInit();refreshBoards();};
initDB().then(()=>{if(!$('#teacher').classList.contains('hide'))roomCardInit();});
try{const rc=new URLSearchParams(location.search).get('room');if(rc)liveOpen(rc);}catch(e){}
