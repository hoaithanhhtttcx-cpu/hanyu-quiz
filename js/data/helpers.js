"use strict";
/* Hàm tạo câu hỏi: mc (trắc nghiệm), cz (điền từ), fx (sửa câu sai), od (sắp xếp câu), mix (xen kẽ các dạng). */
const mc=(q,o,a,e,k,s,lim)=>({t:'mc',q,o,a,e,k,s,lim});
const cz=(q,o,a,e)=>mc('Chọn từ điền vào chỗ trống: '+q,o,a,e,'Điền từ',null,15);
const fx=(s,o,a,e)=>mc('Câu này có lỗi. Chọn cách sửa đúng:',o,a,e,'Sửa câu sai',s,25);
const od=(q,w,e,alts)=>({t:'order',q:'Sắp xếp thành câu: “'+q+'”',w,e,alts:alts||[]});
/* F('khoá', câu): gắn khung "Ghi nhớ" (công thức ngữ pháp trong forms của bài) cho câu, hiện ở phần phản hồi. */
const F=(f,q)=>(q.f=f,q);
const mix=g=>{g=g.map(a=>a.slice());const out=[];let more=true;while(more){more=false;for(const a of g){if(a.length){out.push(a.shift());more=true;}}}return out;};
