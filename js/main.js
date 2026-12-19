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
$('#home2').onclick=()=>show('home');
$('#toTeacher').onclick=()=>{try{$('#qrlink').value=location.href;}catch(e){}show('teacher');refreshBoards();drawQR();if(boardMode==='api')pollAPI(tLesson).catch(()=>{});};
$('#back').onclick=()=>show('home');
$('#mkqr').onclick=drawQR;
$('#addcode').onclick=addCode;
$('#clearboard').onclick=clearBoard;
$('#clearlocal').onclick=()=>{saveLocal([]);$('#codeMsg').textContent='Đã xoá kết quả lưu trên máy này.';refreshBoards();};
$('#orderBtns').classList.add('hide');
initDB();
